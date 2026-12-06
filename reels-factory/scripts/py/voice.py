"""Voice lines for one reel: Supertonic TTS + faster-whisper alignment.

    python scripts/py/voice.py <reel-id> [--takes N] [--force]

Reads   public/reels/<id>/requests.json   [{id, who, voice, speed, text}, ...]
        (written by `factory voice`, one entry per unique spoken line)
Writes  public/reels/<id>/voice/<line-id>.wav
        public/reels/<id>/voice.json      {line-id: {file, dur, words, heard, sim, take}}

Every line is synthesized as a whole sentence several times. faster-whisper
transcribes each take; the take that is heard most accurately (then most
confidently, then with the livelier pitch contour) wins, and its word timings
drive the karaoke captions and the lip sync. Line ids are hashes of
voice|speed|text, so finished lines are cached in .cache/voice and shared by
every reel.
"""

from __future__ import annotations

import argparse
import difflib
import json
import re
import shutil
import sys
import time
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy.signal import butter, lfilter, resample_poly, sosfilt

ROOT = Path(__file__).resolve().parents[2]
CACHE = ROOT / ".cache" / "voice"
SR_OUT = 48000
STEPS = 24
LINE_LUFS = -19.0
HANGUL = re.compile(r"[가-힣A-Za-z0-9]")


# ------------------------------------------------------------------ text
def tts_text(text: str) -> str:
    """What the TTS reads: drop symbols it would mispronounce, keep prosody marks."""
    t = text.replace("…", "... ").replace("~", "").replace("ㅋ", "").replace("ㅠ", "").replace("ㅎ", "")
    t = re.sub(r"[\"'“”‘’()\[\]{}<>*#_^|\\/]", " ", t)
    t = re.sub(r"\s+", " ", t).strip()
    if not re.search(r"[.!?]$", t):
        t += "."
    return t


# ------------------------------------------------------------------ analysis
def trim_silence(w: np.ndarray, sr: int, thresh: float = 0.012, pad: float = 0.04) -> np.ndarray:
    hop = int(sr * 0.01)
    if np.abs(w).max() <= 0:
        return w
    env = np.array([np.abs(w[i : i + hop]).max() for i in range(0, len(w), hop)])
    idx = np.where(env > thresh * np.abs(w).max() / 0.5)[0]
    if len(idx) == 0:
        return w
    a = max(0, idx[0] * hop - int(pad * sr))
    b = min(len(w), (idx[-1] + 1) * hop + int(pad * sr * 1.5))
    return w[a:b]


def to16k(w: np.ndarray, sr: int) -> np.ndarray:
    n = int(len(w) * 16000 / sr)
    return np.interp(np.linspace(0, len(w) - 1, n), np.arange(len(w)), w).astype(np.float32)


def pitch_spread(x16: np.ndarray) -> float:
    """Std of F0 in semitones over voiced frames (YIN). Higher = less monotone."""
    fs, n, h = 16000, 640, 320
    tmin, tmax = fs // 320, fs // 60
    f0 = []
    for s in range(0, len(x16) - n - tmax, h):
        fr = x16[s : s + n + tmax]
        if np.sqrt(np.mean(fr[:n] ** 2)) < 0.02:
            continue
        d = np.array([np.sum((fr[:n] - fr[tau : tau + n]) ** 2) for tau in range(tmax + 1)])
        cm = np.concatenate([[1.0], d[1:] * np.arange(1, tmax + 1) / np.maximum(np.cumsum(d[1:]), 1e-9)])
        idx = np.where(cm[tmin:] < 0.15)[0]
        if len(idx):
            tau = tmin + idx[0]
            while tau + 1 <= tmax and cm[tau + 1] < cm[tau]:
                tau += 1
            f0.append(fs / tau)
    if len(f0) < 5:
        return 0.0
    f0 = np.array(f0)
    return float(np.std(12 * np.log2(f0 / np.median(f0))))


def similarity(a: str, b: str) -> float:
    return difflib.SequenceMatcher(a=HANGUL.findall(a), b=HANGUL.findall(b), autojunk=False).ratio()


def heard_as(r: dict, heard: str) -> float:
    """How well the take matches the line. Whisper writes numbers as digits
    ("오후 5시"), so a caption form (`show`) counts as a correct reading too."""
    return max(similarity(r["text"], heard), similarity(r["show"], heard) if r.get("show") else 0.0)


def transcribe(asr, w: np.ndarray, sr: int):
    segs, _ = asr.transcribe(to16k(w, sr), language="ko", word_timestamps=True, beam_size=5)
    segs = list(segs)
    words = [x for s in segs for x in s.words]
    heard = "".join(s.text for s in segs).strip()
    logprob = float(np.mean([s.avg_logprob for s in segs])) if segs else -9.0
    return heard, logprob, words


def align(asr_words, script_words: list[str], dur: float) -> list[tuple[float, float]]:
    """Script words onto Whisper word timings via syllable-level matching."""
    a_chars, a_times = [], []
    for x in asr_words:
        cs = HANGUL.findall(x.word)
        for k, c in enumerate(cs):
            a_chars.append(c)
            a_times.append((x.start + (x.end - x.start) * k / len(cs), x.start + (x.end - x.start) * (k + 1) / len(cs)))
    s_chars, owner = [], []
    for wi, word in enumerate(script_words):
        cs = HANGUL.findall(word) or ["·"]
        for c in cs:
            s_chars.append(c)
            owner.append(wi)
    char_time: list[tuple[float, float] | None] = [None] * len(s_chars)
    for blk in difflib.SequenceMatcher(a=s_chars, b=a_chars, autojunk=False).get_matching_blocks():
        for k in range(blk.size):
            char_time[blk.a + k] = a_times[blk.b + k]
    known = [i for i, v in enumerate(char_time) if v is not None]
    if len(known) < max(1, len(s_chars) // 4):
        total = len(s_chars)
        lead = 0.05
        char_time = [(lead + (dur - lead) * i / total, lead + (dur - lead) * (i + 1) / total) for i in range(total)]
    else:
        for i in range(len(char_time)):
            if char_time[i] is None:
                prev = max([k for k in known if k < i], default=None)
                nxt = min([k for k in known if k > i], default=None)
                t0 = char_time[prev][1] if prev is not None else 0.0
                t1 = char_time[nxt][0] if nxt is not None else dur
                p = prev if prev is not None else -1
                q = nxt if nxt is not None else len(char_time)
                char_time[i] = (t0 + (t1 - t0) * (i - p - 1) / max(1, q - p - 1), t0 + (t1 - t0) * (i - p) / max(1, q - p - 1))
    out, last = [], 0.0
    for wi in range(len(script_words)):
        idx = [i for i, o in enumerate(owner) if o == wi]
        a, b = (char_time[idx[0]][0], char_time[idx[-1]][1]) if idx else (last, last + 0.1)
        a = max(a, last)
        b = min(max(b, a + 0.08), dur)
        out.append((a, b))
        last = b
    return out


# ------------------------------------------------------------- voice-over chain
def biquad(kind: str, f0: float, sr: int, gain_db: float = 0.0, q: float = 0.707):
    """RBJ audio-EQ-cookbook coefficients."""
    a_ = 10 ** (gain_db / 40)
    w0 = 2 * np.pi * f0 / sr
    alpha = np.sin(w0) / (2 * q)
    cw = np.cos(w0)
    if kind == "peak":
        b = [1 + alpha * a_, -2 * cw, 1 - alpha * a_]
        a = [1 + alpha / a_, -2 * cw, 1 - alpha / a_]
    elif kind == "lowshelf":
        sq = 2 * np.sqrt(a_) * alpha
        b = [a_ * ((a_ + 1) - (a_ - 1) * cw + sq), 2 * a_ * ((a_ - 1) - (a_ + 1) * cw), a_ * ((a_ + 1) - (a_ - 1) * cw - sq)]
        a = [(a_ + 1) + (a_ - 1) * cw + sq, -2 * ((a_ - 1) + (a_ + 1) * cw), (a_ + 1) + (a_ - 1) * cw - sq]
    else:  # highshelf
        sq = 2 * np.sqrt(a_) * alpha
        b = [a_ * ((a_ + 1) + (a_ - 1) * cw + sq), -2 * a_ * ((a_ - 1) + (a_ + 1) * cw), a_ * ((a_ + 1) + (a_ - 1) * cw - sq)]
        a = [(a_ + 1) - (a_ - 1) * cw + sq, 2 * ((a_ - 1) - (a_ + 1) * cw), (a_ + 1) - (a_ - 1) * cw - sq]
    return np.array(b) / a[0], np.array(a) / a[0]


def compress(w: np.ndarray, sr: int, thresh_db=-24.0, ratio=2.5, attack=0.008, release=0.15) -> np.ndarray:
    # envelope follower at 1 kHz control rate (fast enough for speech, cheap in Python)
    hop = sr // 1000
    lv = np.array([np.abs(w[i : i + hop]).max() for i in range(0, len(w), hop)])
    ga, gr = np.exp(-1 / (attack * 1000)), np.exp(-1 / (release * 1000))
    env = np.zeros_like(lv)
    e = 0.0
    for i, x in enumerate(lv):
        e = ga * e + (1 - ga) * x if x > e else gr * e + (1 - gr) * x
        env[i] = e
    over = np.maximum(0, 20 * np.log10(env + 1e-9) - thresh_db)
    g = 10 ** (-over * (1 - 1 / ratio) / 20)
    g = np.interp(np.arange(len(w)) / hop, np.arange(len(g)), g)
    return (w * g).astype(np.float32)


def voice_over(w: np.ndarray, sr: int, meter) -> np.ndarray:
    import pyloudnorm

    w = sosfilt(butter(2, 75, btype="high", fs=sr, output="sos"), w)
    for kind, f, g, q in [("lowshelf", 160, 1.5, 0.7), ("peak", 3200, 1.8, 0.9), ("highshelf", 9000, -1.5, 0.7)]:
        b, a = biquad(kind, f, sr, g, q)
        w = lfilter(b, a, w)
    w = compress(w.astype(np.float32), sr)
    try:
        w = pyloudnorm.normalize.loudness(w, meter.integrated_loudness(w), LINE_LUFS)
    except ValueError:  # clip shorter than the 400 ms gating block
        w = w / (np.sqrt(np.mean(w**2)) + 1e-9) * 10 ** ((LINE_LUFS + 1) / 20)
    peak = np.abs(w).max()
    if peak > 0.89:
        w = np.tanh(w / 0.89) * 0.89
    n_in, n_out = int(0.006 * sr), int(0.04 * sr)
    w[:n_in] *= np.linspace(0, 1, n_in)
    w[-n_out:] *= np.linspace(1, 0, n_out)
    return w.astype(np.float32)


# ------------------------------------------------------------------------ main
def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("reel")
    ap.add_argument("--takes", type=int, default=3)
    ap.add_argument("--force", action="store_true", help="re-synthesize even if cached")
    args = ap.parse_args()

    reel_dir = ROOT / "public" / "reels" / args.reel
    req_file = reel_dir / "requests.json"
    if not req_file.exists():
        sys.exit(f"{req_file} 이 없습니다 — 먼저 `npm run factory -- voice {args.reel}`")
    requests = json.loads(req_file.read_text(encoding="utf-8"))
    out_dir = reel_dir / "voice"
    out_dir.mkdir(parents=True, exist_ok=True)
    CACHE.mkdir(parents=True, exist_ok=True)

    todo = [r for r in requests if args.force or not (CACHE / f"{r['id']}.json").exists()]
    tts = asr = meter = None
    styles: dict[str, object] = {}
    if todo:
        import pyloudnorm
        from faster_whisper import WhisperModel
        from supertonic import TTS

        print(f"  음성 합성 {len(todo)}줄 × {args.takes}테이크 (캐시 {len(requests) - len(todo)}줄)", flush=True)
        tts = TTS(auto_download=True)
        asr = WhisperModel("small", device="cpu", compute_type="int8")
        meter = pyloudnorm.Meter(SR_OUT)

    t_start = time.time()
    for n, r in enumerate(todo):
        lid, text, voice, speed = r["id"], r["text"], r["voice"], float(r["speed"])
        if voice not in styles:
            styles[voice] = tts.get_voice_style(voice)
        sr = tts.sample_rate
        takes = []
        for k in range(max(1, args.takes)):
            wav, _ = tts.synthesize(tts_text(text), voice_style=styles[voice], lang="ko", speed=speed, total_steps=STEPS)
            w = trim_silence(np.asarray(wav, dtype=np.float32).ravel(), sr)
            heard, logprob, words = transcribe(asr, w, sr)
            sim = heard_as(r, heard)
            expr = pitch_spread(to16k(w / (np.abs(w).max() + 1e-9) * 0.9, sr))
            takes.append({"k": k, "w": w, "heard": heard, "logprob": logprob, "sim": sim, "expr": expr, "dur": len(w) / sr, "words": words})
            if sim >= 0.999 and k >= 1 and logprob > -0.25:
                break  # already perfect twice over; save time
        med = float(np.median([t["dur"] for t in takes]))
        for t in takes:
            t["score"] = 10 * t["sim"] + t["logprob"] + 0.25 * t["expr"] - 2.0 * abs(t["dur"] / med - 1)
        best = max(takes, key=lambda t: t["score"])
        w = best["w"]
        if sr != SR_OUT:
            from math import gcd

            g = gcd(SR_OUT, sr)
            w = resample_poly(w, SR_OUT // g, sr // g).astype(np.float32)
        w = voice_over(w, SR_OUT, meter)
        dur = len(w) / SR_OUT
        script_words = text.split()
        # word timings were measured on the original rate; same seconds after resampling
        times = align(best["words"], script_words, dur)
        info = {
            "dur": round(dur, 3),
            "words": [{"text": sw, "t0": round(a, 3), "t1": round(b, 3)} for sw, (a, b) in zip(script_words, times)],
            "heard": best["heard"],
            "sim": round(best["sim"], 3),
            "take": best["k"],
            "voice": voice,
            "text": text,
        }
        sf.write(CACHE / f"{lid}.wav", w, SR_OUT, subtype="PCM_16")
        (CACHE / f"{lid}.json").write_text(json.dumps(info, ensure_ascii=False), encoding="utf-8")
        flag = "" if best["sim"] >= 0.85 else "  ⚠ 발음 확인 필요"
        summary = " ".join(f"#{t['k']}:{t['sim']:.2f}" for t in takes)
        print(f"  [{n + 1}/{len(todo)}] {voice} \"{text}\" → {dur:.2f}s, 들린 말 \"{best['heard']}\" ({summary}){flag}", flush=True)

    result = {}
    for r in requests:
        lid = r["id"]
        info = json.loads((CACHE / f"{lid}.json").read_text(encoding="utf-8"))
        info["sim"] = round(heard_as(r, info["heard"]), 3)  # re-score cached takes (e.g. a caption form added later)
        shutil.copyfile(CACHE / f"{lid}.wav", out_dir / f"{lid}.wav")
        result[lid] = {"file": f"voice/{lid}.wav", **info}
    (reel_dir / "voice.json").write_text(json.dumps(result, ensure_ascii=False, indent=1), encoding="utf-8")
    low = [v for v in result.values() if v["sim"] < 0.85]
    print(f"  voice.json: {len(result)}줄" + (f", 발음 확인 필요 {len(low)}줄" if low else "") + (f" ({time.time() - t_start:.0f}초)" if todo else ""))


if __name__ == "__main__":
    main()
