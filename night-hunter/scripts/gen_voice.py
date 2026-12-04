"""Generate the narrator's voice-over with Supertonic (open-source, on-device TTS).

Reads scripts/narration.json and writes:
  public/audio/voice/<id>.wav   one WAV per line (voice-over processed, loudness matched)
  src/data/voice.json           duration, chosen take and Whisper-aligned word timings

For a natural read every line is synthesized as a whole sentence several
times. faster-whisper (open-source ASR) transcribes each take; the take that is
heard most accurately and confidently, with the liveliest pitch contour, wins.

Usage:  python scripts/gen_voice.py            all lines
        python scripts/gen_voice.py n04 n09    only these lines (others are kept)
"""

from __future__ import annotations

import difflib
import json
import re
import sys
from pathlib import Path

import numpy as np
import pyloudnorm
import soundfile as sf
from faster_whisper import WhisperModel
from scipy.signal import butter, lfilter, sosfilt
from supertonic import TTS

ROOT = Path(__file__).resolve().parent.parent
SCRIPT = ROOT / "scripts" / "narration.json"
OUT_DIR = ROOT / "public" / "audio" / "voice"
DATA_OUT = ROOT / "src" / "data" / "voice.json"

HANGUL = re.compile(r"[가-힣A-Za-z0-9]")
TAKES = 5
STEPS = 32
LINE_LUFS = -19.0


# ------------------------------------------------------------------ analysis
def trim_silence(w: np.ndarray, sr: int, thresh: float = 0.01, pad: float = 0.05) -> np.ndarray:
    hop = int(sr * 0.01)
    env = np.array([np.abs(w[i : i + hop]).max() for i in range(0, len(w), hop)])
    idx = np.where(env > thresh * np.abs(w).max() / 0.5)[0] if np.abs(w).max() > 0 else []
    if len(idx) == 0:
        return w
    a = max(0, idx[0] * hop - int(pad * sr))
    b = min(len(w), (idx[-1] + 1) * hop + int(pad * sr))
    return w[a:b]


def to16k(w: np.ndarray, sr: int) -> np.ndarray:
    n = int(len(w) * 16000 / sr)
    return np.interp(np.linspace(0, len(w) - 1, n), np.arange(len(w)), w).astype(np.float32)


def pitch_semitone_spread(x16: np.ndarray) -> float:
    """Std of F0 in semitones over voiced frames (YIN). Higher = less monotone."""
    fs, n, h = 16000, 640, 160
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


def transcribe(asr: WhisperModel, w: np.ndarray, sr: int):
    segs, _ = asr.transcribe(to16k(w, sr), language="ko", word_timestamps=True, beam_size=5)
    segs = list(segs)
    words = [x for s in segs for x in s.words]
    heard = "".join(s.text for s in segs).strip()
    logprob = float(np.mean([s.avg_logprob for s in segs])) if segs else -9.0
    return heard, logprob, words


def align(asr_words, script_words: list[str], dur: float) -> list[tuple[float, float]]:
    """Map script words onto Whisper word timings via syllable-level matching."""
    a_chars, a_times = [], []
    for x in asr_words:
        cs = HANGUL.findall(x.word)
        for k, c in enumerate(cs):
            a_chars.append(c)
            a_times.append((x.start + (x.end - x.start) * k / len(cs), x.start + (x.end - x.start) * (k + 1) / len(cs)))
    s_chars, owner = [], []
    for wi, word in enumerate(script_words):
        for c in HANGUL.findall(word):
            s_chars.append(c)
            owner.append(wi)
    char_time: list[tuple[float, float] | None] = [None] * len(s_chars)
    for blk in difflib.SequenceMatcher(a=s_chars, b=a_chars, autojunk=False).get_matching_blocks():
        for k in range(blk.size):
            char_time[blk.a + k] = a_times[blk.b + k]
    known = [i for i, v in enumerate(char_time) if v is not None]
    if not known:  # fall back: spread by syllables
        total = len(s_chars)
        char_time = [(dur * i / total, dur * (i + 1) / total) for i in range(total)]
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
    elif kind == "highshelf":
        sq = 2 * np.sqrt(a_) * alpha
        b = [a_ * ((a_ + 1) + (a_ - 1) * cw + sq), -2 * a_ * ((a_ - 1) + (a_ + 1) * cw), a_ * ((a_ + 1) + (a_ - 1) * cw - sq)]
        a = [(a_ + 1) - (a_ - 1) * cw + sq, 2 * ((a_ - 1) - (a_ + 1) * cw), (a_ + 1) - (a_ - 1) * cw - sq]
    else:
        raise ValueError(kind)
    return np.array(b) / a[0], np.array(a) / a[0]


def compress(w: np.ndarray, sr: int, thresh_db=-24.0, ratio=2.5, attack=0.008, release=0.15) -> np.ndarray:
    level = np.abs(w)
    ga, gr = np.exp(-1 / (attack * sr)), np.exp(-1 / (release * sr))
    env = np.zeros_like(level)
    e = 0.0
    for i, x in enumerate(level):  # one pass, short clips: fine in Python
        e = ga * e + (1 - ga) * x if x > e else gr * e + (1 - gr) * x
        env[i] = e
    db = 20 * np.log10(env + 1e-9)
    over = np.maximum(0, db - thresh_db)
    return (w * 10 ** (-over * (1 - 1 / ratio) / 20)).astype(np.float32)


def voice_over(w: np.ndarray, sr: int, meter: pyloudnorm.Meter) -> np.ndarray:
    w = sosfilt(butter(2, 70, btype="high", fs=sr, output="sos"), w)
    for kind, f, g, q in [("lowshelf", 160, 1.5, 0.7), ("peak", 3200, 1.5, 0.9), ("highshelf", 8500, -2.0, 0.7)]:
        b, a = biquad(kind, f, sr, g, q)
        w = lfilter(b, a, w)
    w = compress(w.astype(np.float32), sr)
    w = pyloudnorm.normalize.loudness(w, meter.integrated_loudness(w), LINE_LUFS)
    peak = np.abs(w).max()
    if peak > 0.89:  # soft-limit the odd plosive
        w = np.tanh(w / 0.89) * 0.89
    n_in, n_out = int(0.006 * sr), int(0.04 * sr)
    w[:n_in] *= np.linspace(0, 1, n_in)
    w[-n_out:] *= np.linspace(1, 0, n_out)
    return w.astype(np.float32)


# ------------------------------------------------------------------------ main
def main() -> None:
    cfg = json.loads(SCRIPT.read_text(encoding="utf-8"))
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    DATA_OUT.parent.mkdir(parents=True, exist_ok=True)
    only = set(sys.argv[1:])
    previous = json.loads(DATA_OUT.read_text(encoding="utf-8")).get("lines", {}) if DATA_OUT.exists() and DATA_OUT.stat().st_size else {}

    tts = TTS(auto_download=True)
    sr = tts.sample_rate
    meter = pyloudnorm.Meter(sr)
    asr = WhisperModel("small", device="cpu", compute_type="int8")
    narrator = cfg["narrator"]
    style = tts.get_voice_style(narrator["voice"])

    result = {"sampleRate": sr, "voice": narrator["voice"], "lines": {}}
    for line in cfg["lines"]:
        lid = line["id"]
        if only and lid not in only and lid in previous:
            result["lines"][lid] = previous[lid]
            continue
        text = line["text"]
        tts_text = line.get("tts", text).replace("…", "... ")
        speed = line.get("speed", narrator["speed"])
        takes = []
        for k in range(line.get("takes", TAKES)):
            wav, _ = tts.synthesize(tts_text, voice_style=style, lang="ko", speed=speed, total_steps=STEPS)
            w = trim_silence(np.asarray(wav, dtype=np.float32).ravel(), sr)
            heard, logprob, words = transcribe(asr, w, sr)
            sim = similarity(text, heard)
            expr = pitch_semitone_spread(to16k(w / (np.abs(w).max() + 1e-9) * 0.9, sr))
            takes.append({"k": k, "w": w, "heard": heard, "logprob": logprob, "sim": sim, "expr": expr, "dur": len(w) / sr, "words": words})
        med_dur = float(np.median([t["dur"] for t in takes]))
        for t in takes:
            # accuracy first, then confidence, then a livelier (less monotone) contour;
            # avoid takes that are oddly rushed or dragged compared with the others.
            t["score"] = 10 * t["sim"] + t["logprob"] + 0.25 * t["expr"] - 2.0 * abs(t["dur"] / med_dur - 1)
        best = max(takes, key=lambda t: t["score"])
        w = voice_over(best["w"], sr, meter)
        sf.write(OUT_DIR / f"{lid}.wav", w, sr, subtype="PCM_16")
        script_words = text.split()
        timings = align(best["words"], script_words, len(w) / sr)
        result["lines"][lid] = {
            "duration": round(len(w) / sr, 3),
            "take": best["k"],
            "heard": best["heard"],
            "words": [{"text": sw, "startMs": round(a * 1000), "endMs": round(b * 1000)} for sw, (a, b) in zip(script_words, timings)],
        }
        summary = "  ".join(f"#{t['k']} {t['sim']:.2f}/{t['logprob']:.2f}/{t['expr']:.1f}/{t['dur']:.2f}s" for t in takes)
        print(f"{lid} -> take {best['k']} ({best['dur']:.2f}s) heard '{best['heard']}'\n     {summary}", flush=True)

    ordered = [l for l in cfg["lines"] if l.get("start") is not None]
    for a, b in zip(ordered, ordered[1:]):
        end = a["start"] + result["lines"][a["id"]]["duration"]
        if end > b["start"] - 0.25:
            print(f"[gen_voice] WARNING: {a['id']} ends at {end:.2f}s, too close to {b['id']} at {b['start']:.2f}s")
    DATA_OUT.write_text(json.dumps(result, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"wrote {DATA_OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
