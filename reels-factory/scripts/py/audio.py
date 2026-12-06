"""Soundtrack for one reel: voices + music + effects + room tone, mastered.

    python scripts/py/audio.py <reel-id>

Reads   public/reels/<id>/timeline.json   (lines, sfx cues, music plan; from `factory plan`)
        public/reels/<id>/voice/*.wav     (from voice.py)
Writes  public/reels/<id>/mix.wav         48 kHz / 24-bit stereo, -14 LUFS, <= -1.5 dBTP
        out/<id>/stems/{voice,music,sfx}.wav   for checking

Music ducks under every line; a freeze frame stops it (a record-scratch or
tape-stop cue near the stop is made from the music itself); `hit` cues add a
stab and the end cue a stinger. Everything is synthesized: no samples.
"""

from __future__ import annotations

import json
import re
import subprocess
import sys
from pathlib import Path

import numpy as np
import soundfile as sf

sys.path.insert(0, str(Path(__file__).resolve().parent))
import dsp  # noqa: E402
import music  # noqa: E402
import sfx  # noqa: E402
from dsp import SR, db, pan, place  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
TARGET_LUFS = -14.0
TRUE_PEAK = -1.5
MUSIC_LUFS = -23.5  # music bed before ducking (voice lines sit at about -19)
DUCK_DB = 8.0
ROOM_LUFS = -46.0


def duck_curve(lines: list[dict], n: int, depth_db: float, attack: float = 0.1, release: float = 0.45) -> np.ndarray:
    cr = 1000
    m = np.zeros(int(n / SR * cr) + 2)
    for ln in lines:
        m[max(0, int((ln["t0"] - 0.08) * cr)) : int((ln["t1"] + 0.05) * cr)] = 1
    e = np.zeros_like(m)
    a, r = np.exp(-1 / (attack * cr)), np.exp(-1 / (release * cr))
    for i in range(1, len(m)):
        k = a if m[i] > e[i - 1] else r
        e[i] = k * e[i - 1] + (1 - k) * m[i]
    g = db(-depth_db) ** e
    return np.interp(np.arange(n) / SR, np.arange(len(m)) / cr, g)


def room_tone(preset: str, time_: str, d: float) -> np.ndarray:
    """A quiet bed so silence never sounds like a dropout."""
    n = int(d * SR)
    t = np.arange(n) / SR
    brown = np.cumsum(dsp.rng.standard_normal(n))
    brown = dsp.lp(dsp.hp(brown, 30), 400)
    brown /= np.abs(brown).max() + 1e-9
    air = dsp.lp(dsp.rng.standard_normal(n), 2500) * 0.08
    x = brown * 0.6 + air
    if preset in ("office",):
        x += (np.sin(2 * np.pi * 120 * t) * 0.02 + dsp.bp(dsp.rng.standard_normal(n), 200, 900) * 0.05)  # HVAC
    if preset in ("kitchen",):
        x += np.sin(2 * np.pi * 60 * t) * 0.03 + np.sin(2 * np.pi * 120 * t) * 0.015  # fridge hum
    st = np.stack([x, np.roll(x, int(0.013 * SR))])
    if time_ == "night":
        dsp.seed(99)
        for _ in range(int(d * 1.2)):  # faint crickets outside
            f = dsp.rng.uniform(4200, 5200)
            at = dsp.rng.random() * d
            for p in range(3):
                tt = dsp.ta(0.018)
                place(st, pan(np.sin(2 * np.pi * f * tt) * np.hanning(len(tt)) * 0.2, dsp.rng.uniform(-0.8, 0.8)), at + p * 0.026)
    return st


def loudness(path: Path) -> tuple[float, float]:
    out = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", str(path), "-af", "ebur128=peak=true", "-f", "null", "-"], capture_output=True, text=True).stderr
    i = float(re.findall(r"I:\s+(-?[\d.]+) LUFS", out)[-1])
    tp = float(re.findall(r"Peak:\s+(-?[\d.]+) dBFS", out)[-1])
    return i, tp


def main() -> None:
    rid = sys.argv[1]
    reel = ROOT / "public" / "reels" / rid
    tl = json.loads((reel / "timeline.json").read_text(encoding="utf-8"))
    dur = float(tl["duration"])
    N = int(round(dur * SR))
    stems = ROOT / "out" / rid / "stems"
    stems.mkdir(parents=True, exist_ok=True)

    # ---- voices
    voice = np.zeros((2, N))
    missing = 0
    for ln in tl["lines"]:
        f = reel / ln["file"]
        if not f.exists():
            missing += 1
            continue
        w, sr = sf.read(f, dtype="float32")
        if w.ndim == 2:
            w = w.mean(axis=1)
        assert sr == SR, f"{f}: {sr} Hz"
        place(voice, pan(w, 0.0) / np.sqrt(2), ln["t0"])
    if missing:
        print(f"  ⚠ 음성 파일 {missing}개 없음 — voice 단계를 먼저 실행하세요")

    # ---- music
    mus = np.zeros((2, N))
    m = tl.get("music")
    stop_kind: dict[float, str] = {}
    if m:
        for c in m["cues"]:
            if c["kind"] != "stop":
                continue
            near = [x for x in tl["sfx"] if abs(x["t"] - c["t"]) < 0.35 and x["name"] in ("record-scratch", "tape-stop")]
            if near:
                stop_kind[round(c["t"], 3)] = "scratch" if near[0]["name"] == "record-scratch" else "tape"
        raw = music.render(m["style"], m["bpm"], int(m["seed"]), dur, m["cues"], stop_kind, loop=tl.get("end") == "loop")
        mus[:, : raw.shape[1]] = raw[:, :N]
        lv = dsp.lufs(mus)
        if lv > -60:
            mus *= db(MUSIC_LUFS - lv) * float(m.get("gain", 1.0))
    duck = duck_curve(tl["lines"], N, DUCK_DB)

    # ---- effects
    fx = np.zeros((2, N))
    count: dict[str, int] = {}
    for c in tl["sfx"]:
        name = c["name"]
        if name not in sfx.EFFECTS:
            print(f"  ⚠ 알 수 없는 효과음 {name} — 건너뜀")
            continue
        k = count.get(name, 0)
        count[name] = k + 1
        custom = None
        if name == "record-scratch" and m:
            before = music.music_before(mus, c["t"], 0.75)
            if np.abs(before).max() > 1e-4:
                custom = sfx.scratch_from(before / (np.abs(before).max() + 1e-9))
        if name == "tape-stop" and m and any(abs(c["t"] - t) < 0.35 for t, kd in stop_kind.items() if kd == "tape"):
            continue  # the music itself already winds down there
        clip = sfx.get(name, k % 4, custom)
        place(fx, clip, c["t"], float(c.get("gain", 1.0)))

    # ---- room tone
    first = tl["sets"][0] if tl.get("sets") else {"preset": "studio", "time": "day"}
    dsp.seed(5)
    room = room_tone(first["preset"], first.get("time", "day"), dur)
    room *= db(ROOM_LUFS - dsp.lufs(room))

    mix = voice + mus * duck + fx + room
    # endings: loops cut clean, everything else rings out briefly
    fo = int((0.01 if tl.get("end") == "loop" else 0.25) * SR)
    mix[:, -fo:] *= np.linspace(1, 0, fo)

    for name, x in (("voice", voice), ("music", mus * duck), ("sfx", fx)):
        sf.write(stems / f"{name}.wav", x.T.astype(np.float32), SR, subtype="FLOAT")
    raw_path = stems / "mix_raw.wav"
    sf.write(raw_path, mix.T.astype(np.float32), SR, subtype="FLOAT")
    i_raw, _ = loudness(raw_path)
    target = reel / "mix.wav"
    gain = TARGET_LUFS - i_raw + 0.2
    for _ in range(3):  # the limiter shaves a little loudness off: correct and redo
        subprocess.run(
            ["ffmpeg", "-y", "-hide_banner", "-loglevel", "error", "-i", str(raw_path), "-af",
             f"volume={gain:.2f}dB,alimiter=limit={db(TRUE_PEAK - 0.8):.4f}:attack=3:release=60:level=disabled",
             "-ar", str(SR), "-c:a", "pcm_s24le", str(target)],
            check=True,
        )
        i2, tp2 = loudness(target)
        if abs(i2 - TARGET_LUFS) <= 0.25:
            break
        gain += TARGET_LUFS - i2
    print(f"  믹스: {i2:.1f} LUFS, 피크 {tp2:.1f} dBFS, {dur:.1f}초 → {target.relative_to(ROOT)}")
    if m:
        print(f"  음악: {m['style']} {m['bpm']}bpm (seed {m['seed']}), 큐 {', '.join(c['kind'] + '@' + format(c['t'], '.1f') for c in m['cues'])}")
    print(f"  효과음 {sum(count.values())}개: " + ", ".join(f"{k}×{v}" for k, v in sorted(count.items())))


if __name__ == "__main__":
    main()
