"""Soundtrack for 「한밤의 사냥꾼」: ambience, Foley, a documentary score and the final mix.

Everything is synthesized here with numpy/scipy (no samples, no loops from
elsewhere), so the result is original and royalty-free. Every cue is placed
from scripts/timing.json (`npx tsx scripts/export_timing.ts`): footsteps land
on the animation's foot plants, the score stops dead on the Lego, the door
alarm cuts the fridge choir, and the music ducks under each narration line.

Output
  public/audio/soundtrack.mp3   narration + score + effects, -14 LUFS / -1.5 dBTP
  out/audio/{music,fx,voice}.wav   stems, for checking (git-ignored)

Usage:  python scripts/gen_audio.py      (from the night-hunter folder; needs ffmpeg)
"""

from __future__ import annotations

import json
import re
import subprocess
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy.signal import butter, fftconvolve, iirpeak, lfilter, resample_poly, sosfilt

ROOT = Path(__file__).resolve().parent.parent
SR = 44100
TIMING = json.loads((ROOT / "scripts" / "timing.json").read_text(encoding="utf-8"))
EV: dict[str, float] = TIMING["ev"]
DUR: float = TIMING["duration"]
N = int(DUR * SR)
rng = np.random.default_rng(207)  # 02:07


# =============================================================================
# DSP helpers
# =============================================================================
def ta(d: float) -> np.ndarray:
    return np.arange(int(d * SR)) / SR


def noise(d: float) -> np.ndarray:
    return rng.standard_normal(int(d * SR))


def lp(x: np.ndarray, f: float, o: int = 2) -> np.ndarray:
    return sosfilt(butter(o, min(f, SR * 0.45), "low", fs=SR, output="sos"), x)


def hp(x: np.ndarray, f: float, o: int = 2) -> np.ndarray:
    return sosfilt(butter(o, f, "high", fs=SR, output="sos"), x)


def bp(x: np.ndarray, lo: float, hi: float, o: int = 2) -> np.ndarray:
    return sosfilt(butter(o, [lo, min(hi, SR * 0.45)], "band", fs=SR, output="sos"), x)


def reson(x: np.ndarray, f: float, q: float) -> np.ndarray:
    b, a = iirpeak(f, q, fs=SR)
    return lfilter(b, a, x)


def db(v: float) -> float:
    return 10 ** (v / 20)


def ar(n: int, a: float, r: float) -> np.ndarray:
    """Attack, hold, release over n samples."""
    t = np.arange(n) / SR
    d = n / SR
    return np.minimum(1, t / max(a, 1e-4)) * np.clip((d - t) / max(r, 1e-4), 0, 1)


def perc(n: int, a: float, decay: float) -> np.ndarray:
    t = np.arange(n) / SR
    return np.minimum(1, t / max(a, 1e-4)) * np.exp(-np.maximum(0, t - a) / decay)


def pan(x: np.ndarray, p: float) -> np.ndarray:
    a = (np.clip(p, -1, 1) + 1) * np.pi / 4
    return np.stack([x * np.cos(a), x * np.sin(a)])


def saw(freq: np.ndarray) -> np.ndarray:
    """Band-limited (PolyBLEP) sawtooth following an instantaneous-frequency curve."""
    dt = freq / SR
    t = (np.cumsum(dt) + rng.random()) % 1.0
    y = 2 * t - 1
    m = t < dt
    x = t[m] / dt[m]
    y[m] -= x + x - x * x - 1
    m = t > 1 - dt
    x = (t[m] - 1) / dt[m]
    y[m] -= x * x + x + x + 1
    return y


def vibrato(f: float, n: int, depth: float, rate: float, delay: float = 0.3) -> np.ndarray:
    t = np.arange(n) / SR
    return f * (1 + depth * np.sin(2 * np.pi * rate * t + rng.random() * 6.28) * np.clip(t / max(delay, 1e-3), 0, 1))


NOTE = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}


def hz(name: str) -> float:
    m = re.fullmatch(r"([A-G])([#b]?)(-?\d)", name)
    assert m, name
    k = NOTE[m[1]] + {"#": 1, "b": -1, "": 0}[m[2]] + 12 * (int(m[3]) + 1)
    return 440.0 * 2 ** ((k - 69) / 12)


class Bus:
    def __init__(self) -> None:
        self.x = np.zeros((2, N))

    def add(self, sig: np.ndarray, at: float, gain: float = 1.0, p: float = 0.0) -> None:
        if sig.ndim == 1:
            sig = pan(sig, p)
        i = int(round(at * SR))
        j = max(0, -i)
        i = max(0, i)
        n = min(sig.shape[1] - j, N - i)
        if n > 0:
            self.x[:, i : i + n] += sig[:, j : j + n] * gain


def curve(points: list[tuple[float, float]], ramp: float = 0.08) -> np.ndarray:
    """Piecewise gain over the whole timeline: [(time, gain), ...], each change ramped."""
    xs, ys = [], []
    for k, (tt, g) in enumerate(points):
        if k:
            xs.append(tt)
            ys.append(points[k - 1][1])
        xs.append(tt + (ramp if k else 0))
        ys.append(g)
    return np.interp(np.arange(N) / SR, xs, ys)


def through(points: list[tuple[float, float]]) -> np.ndarray:
    """Gain over the whole timeline, linearly interpolated through [(time, gain), ...]."""
    return np.interp(np.arange(N) / SR, [p[0] for p in points], [p[1] for p in points])


def mixa(*xs: np.ndarray) -> np.ndarray:
    out = np.zeros(max(len(x) for x in xs))
    for x in xs:
        out[: len(x)] += x
    return out


# =============================================================================
# Reverbs (synthetic impulse responses, frequency-dependent decay)
# =============================================================================
def make_ir(rt60: float, length: float, predelay: float, damp: float = 0.55, early: int = 8) -> np.ndarray:
    n = int(length * SR)
    t = np.arange(n) / SR
    ir = np.zeros((2, n))
    for ch in range(2):
        x = rng.standard_normal(n)
        lo = lp(x, 500) * np.exp(-6.91 * t / (rt60 * 1.15))
        mid = bp(x, 500, 4000) * np.exp(-6.91 * t / rt60)
        hi = hp(x, 4000) * np.exp(-6.91 * t / (rt60 * damp))
        y = lo + mid + 0.6 * hi
        for _ in range(early):
            k = int(rng.uniform(0.004, 0.06) * SR)
            y[k] += rng.uniform(-1, 1) * 2.5
        ir[ch] = y * np.minimum(1, t / 0.004)
    ir = np.concatenate([np.zeros((2, int(predelay * SR))), ir], axis=1)
    return ir / np.sqrt((ir**2).sum(axis=1, keepdims=True))


def reverb(x: np.ndarray, ir: np.ndarray, wet: float) -> np.ndarray:
    mid = 0.5 * (x[0] + x[1])
    side = 0.5 * (x[0] - x[1])
    wl = fftconvolve(mid + 0.3 * side, ir[0])[: x.shape[1]]
    wr = fftconvolve(mid - 0.3 * side, ir[1])[: x.shape[1]]
    return x + wet * np.stack([wl, wr])


HALL = make_ir(2.4, 3.2, 0.025)
ROOM = make_ir(0.45, 0.7, 0.006, damp=0.4)


# =============================================================================
# Orchestra
# =============================================================================
def strings(f: float, d: float, vel: float = 1.0, a: float = 0.35, r: float = 0.6, bright: float = 0.45, trem: float = 0.0, voices: int = 4) -> np.ndarray:
    n = int(d * SR)
    t = np.arange(n) / SR
    out = np.zeros((2, n))
    for v in range(voices):
        det = 1 + (v - (voices - 1) / 2) * 0.0032
        s = saw(vibrato(f * det, n, 0.0045, 5.0 + rng.random() * 1.3, 0.5))
        out += pan(s, -0.7 + 1.4 * v / max(1, voices - 1))
    cut = min(14000, f * (2.5 + 9 * bright) + 700)
    body = lambda c: lp(c, cut, 2) + 0.35 * reson(c, 480, 2.5) + 0.2 * reson(c, 2600, 3)  # noqa: E731
    out = np.stack([hp(body(c), 70, 1) for c in out])
    e = ar(n, a, r)
    if trem:
        e = e * (1 - trem * 0.5 * (1 + np.sin(2 * np.pi * 12.5 * t)))
    return out * e * vel / voices


def choir(f: float, d: float, vel: float = 1.0, a: float = 0.7, r: float = 1.0, voices: int = 3) -> np.ndarray:
    """'Aah' choir by formant filtering detuned sawtooth voices."""
    n = int(d * SR)
    src = np.zeros((2, n))
    for v in range(voices):
        det = 1 + (v - (voices - 1) / 2) * 0.0045
        s = lp(saw(vibrato(f * det, n, 0.007, 5.0 + rng.random() * 0.8, 0.4)), 1800, 1) + 0.04 * rng.standard_normal(n)
        src += pan(s, -0.6 + 1.2 * v / max(1, voices - 1))
    formants = [(780, 1.0, 7), (1180, 0.55, 8), (2850, 0.28, 12), (3600, 0.12, 14)]
    out = np.stack([sum(g * reson(c, ff, q) for ff, g, q in formants) for c in src])
    return out * ar(n, a, r) * vel * 1.6 / voices


def pluck(f: float, d: float, bright: float = 0.5, decay: float = 0.996) -> np.ndarray:
    """Karplus-Strong string (vectorised per period)."""
    n = int(d * SR)
    period = max(2, int(round(SR / f)))
    y = np.zeros(n + period + 2)
    ex = rng.uniform(-1, 1, period)
    y[:period] = lp(ex, 1500 + 7000 * bright, 1) if period > 16 else ex
    i = period
    while i < n:
        j = min(i + period - 1, n)
        y[i:j] = decay * 0.5 * (y[i - period : j - period] + y[i - period + 1 : j - period + 1])
        i = j
    return y[:n] * perc(n, 0.0008, d * 0.5)


def pizz(f: float, vel: float = 1.0) -> np.ndarray:
    x = pluck(f, 0.55 if f > 200 else 0.8, bright=0.3, decay=0.993)
    return (lp(x, 2400) + 0.4 * reson(x, 420, 3)) * vel


def harp(f: float, vel: float = 1.0) -> np.ndarray:
    x = pluck(f, 2.4, bright=0.55, decay=0.9985)
    return (lp(x, 5000) + 0.2 * reson(x, 900, 2)) * vel


def celesta(f: float, vel: float = 1.0, d: float = 1.8) -> np.ndarray:
    t = ta(d)
    x = (
        np.sin(2 * np.pi * f * t) * np.exp(-t / 0.9)
        + 0.3 * np.sin(2 * np.pi * 2 * f * t) * np.exp(-t / 0.3)
        + 0.1 * np.sin(2 * np.pi * 3.01 * f * t) * np.exp(-t / 0.12)
        + 0.07 * np.sin(2 * np.pi * 4.16 * f * t) * np.exp(-t / 0.04)
    )
    return x * np.minimum(1, t / 0.0015) * vel


def bassoon(f: float, d: float, vel: float = 1.0, stacc: bool = False, bend: float = 1.0) -> np.ndarray:
    n = int(d * SR)
    s = lp(saw(vibrato(f, n, 0.0035, 4.8, 0.35) * bend ** (np.arange(n) / n)), 3000, 2)
    x = reson(s, 470, 4) + 0.55 * reson(s, 1150, 5) + 0.12 * reson(s, 2700, 8) + 0.12 * s
    x += 0.015 * bp(rng.standard_normal(n), 900, 3200)
    return x * ar(n, 0.012 if stacc else 0.035, 0.05 if stacc else 0.12) * vel


def flute(f: float, d: float, vel: float = 1.0) -> np.ndarray:
    n = int(d * SR)
    ph = 2 * np.pi * np.cumsum(vibrato(f, n, 0.006, 5.2, 0.25)) / SR
    x = np.sin(ph) + 0.16 * np.sin(2 * ph) + 0.05 * np.sin(3 * ph)
    x += 0.05 * bp(rng.standard_normal(n), f, min(f * 3.5, 15000))
    return x * ar(n, 0.06, 0.12) * vel


def brass(f: float, d: float, vel: float = 1.0, bite: float = 0.6) -> np.ndarray:
    """Valve brass: harmonics open up during the attack ('blat'), then settle."""
    n = int(d * SR)
    t = np.arange(n) / SR
    ph = 2 * np.pi * np.cumsum(vibrato(f, n, 0.004, 5.0, 0.4)) / SR
    bright = 0.3 + bite * np.exp(-t / 0.12) + 0.25 * np.minimum(1, t / 0.05)
    x = sum((bright ** (k - 1)) / k * np.sin(k * ph) for k in range(1, 16) if k * f < 12000)
    return lp(x, 5000) * ar(n, 0.025, 0.12) * vel


def timpani(f: float, vel: float = 1.0, d: float = 2.2) -> np.ndarray:
    t = ta(d)
    ph = 2 * np.pi * np.cumsum(f * (1 + 0.05 * np.exp(-t / 0.04))) / SR
    x = (
        np.sin(ph) * np.exp(-t / 0.9)
        + 0.5 * np.sin(1.504 * ph) * np.exp(-t / 0.5)
        + 0.3 * np.sin(1.742 * ph) * np.exp(-t / 0.35)
        + 0.18 * np.sin(2.0 * ph) * np.exp(-t / 0.3)
    )
    x += lp(noise(d), 350) * np.exp(-t / 0.025) * 0.8
    return x * np.minimum(1, t / 0.0015) * vel


def cymbal(d: float = 2.5, vel: float = 1.0, swell: bool = False) -> np.ndarray:
    n = int(d * SR)
    x = hp(noise(d), 3500) + 0.4 * bp(noise(d), 600, 3500)
    e = (np.minimum(1, (np.arange(n) / SR) / d) ** 2) if swell else perc(n, 0.002, d * 0.35)
    return x * e * vel * 0.3


def piano(f: float, d: float = 3.0, vel: float = 0.7) -> np.ndarray:
    t = ta(d)
    out = np.zeros(len(t))
    for k in range(1, 15):
        fk = k * f * np.sqrt(1 + 0.00035 * k * k)
        if fk > 14000:
            break
        amp = (1 / k**1.15) * vel ** (0.4 + 0.12 * k)
        dec = 0.55 * np.exp(-t / (0.35 / (1 + 0.3 * (k - 1)))) + 0.45 * np.exp(-t / (3.2 / (1 + 0.4 * (k - 1))))
        for det in (-0.00045, 0.00045):
            out += 0.5 * amp * np.sin(2 * np.pi * fk * (1 + det) * t + rng.random() * 6.28) * dec
    out += lp(noise(d), 2500) * np.exp(-t / 0.006) * 0.12 * vel
    return out * np.minimum(1, t / 0.0015) * np.clip((d - t) / 0.25, 0, 1) * vel


def chord_pad(bus: Bus, names: list[str], at: float, d: float, vel: float, **kw) -> None:
    for k, nm in enumerate(names):
        bus.add(strings(hz(nm), d, vel, **kw), at + 0.012 * k)


# =============================================================================
# Score (cue by cue; times in seconds)
# =============================================================================
def score() -> np.ndarray:
    m = Bus()
    lego, beep, freeze, zoom = EV["lego"], EV["beep"], EV["freeze"], EV["zoom"]

    # A. Nocturne over the sleeping city (0 - 9.3) ------------------------------
    for at, d, ch in [
        (0.0, 2.6, ["D3", "A3", "E4", "F4"]),
        (2.4, 2.6, ["Bb2", "F3", "A3", "D4"]),
        (4.8, 2.6, ["G2", "D3", "Bb3", "A4"]),
        (7.2, 2.3, ["A2", "E3", "A3", "C#4"]),
    ]:
        chord_pad(m, ch, at, d + 0.6, 0.16, a=0.9 if at == 0 else 0.6, r=1.0, bright=0.3)
    m.add(strings(hz("D2"), 9.4, 0.2, a=2.0, r=1.2, bright=0.2), 0.0)
    for at, nm in [(0.7, "A5"), (1.3, "D6"), (1.9, "F6"), (2.8, "E6"), (3.4, "C6"), (4.1, "A5"),
                   (5.2, "D6"), (5.8, "F6"), (6.5, "G6"), (7.3, "E6"), (7.9, "C#6"), (8.5, "A5")]:
        m.add(celesta(hz(nm), 0.22), at, p=0.5 * np.sin(at * 1.7))

    # B. Something stirs: low drone, the creature walks (9.1 - 17.9) -----------
    m.add(strings(hz("D2"), 8.9, 0.22, a=1.5, r=1.5, bright=0.15, trem=0.25), 9.0)
    m.add(strings(hz("A2"), 8.9, 0.14, a=2.5, r=1.5, bright=0.15, trem=0.25), 9.4)
    m.add(strings(hz("A5"), 5.5, 0.035, a=2.5, r=2.0, bright=0.1, voices=2), 9.6)
    walk = [s["t"] for s in TIMING["steps"] if 13.0 < s["t"] < 16.5]
    for k, at in enumerate(walk):
        m.add(pizz(hz(["D2", "A1"][k % 2]), 0.55), at - 0.01)
        m.add(bassoon(hz(["D3", "A2"][k % 2]), 0.22, 0.12, stacc=True), at)
    m.add(celesta(hz("F6"), 0.18), 15.45, p=0.3)
    m.add(celesta(hz("A6"), 0.16), 15.62, p=-0.3)
    chord_pad(m, ["D3", "F3", "A3"], 16.0, 2.3, 0.08, a=0.6, r=0.9, bright=0.25)

    # C. Sneak: tiptoe pizzicato on the footfalls, cut dead by the Lego --------
    mel = [(18.1, "A3"), (18.5, "D4"), (18.9, "F4"), (19.3, "A4"), (19.7, "F4"), (20.1, "E4"), (20.5, "G4"),
           (20.9, "Bb4"), (21.3, "G4"), (21.7, "D4"), (22.1, "F4"), (22.5, "A4"), (22.9, "C#5"),
           (23.3, "A4"), (23.5, "Bb4"), (23.7, "B4"), (23.9, "C5")]
    for at, nm in mel:
        m.add(pizz(hz(nm), 0.5 if at < 23.3 else 0.6), at, p=0.25)
    bass = [(18.5, "D2"), (19.3, "A1"), (20.1, "G1"), (20.9, "D2"), (21.7, "D2"), (22.5, "A1"), (23.3, "A1")]
    for at, nm in bass:
        m.add(pizz(hz(nm), 0.75), at, p=-0.2)
        m.add(bassoon(hz(nm) * 2, 0.26, 0.1, stacc=True), at)

    # D. The silent scream: tension, then relief when the snoring resumes ------
    m.add(strings(hz("A5"), 5.8, 0.05, a=1.6, r=0.25, bright=0.2, trem=0.6, voices=3), 24.5)
    m.add(strings(hz("Bb5"), 3.0, 0.025, a=1.5, r=0.25, bright=0.2, trem=0.6, voices=2), 27.3)
    m.add(strings(hz("D2"), 5.8, 0.2, a=1.0, r=0.25, bright=0.15, trem=0.5), 24.5)
    relief = EV["relief"]
    chord_pad(m, ["D3", "F#3", "A3", "D4", "F#4"], relief - 0.05, 2.6, 0.13, a=0.25, r=1.3, bright=0.35)
    for k, nm in enumerate(["D4", "F#4", "A4", "D5", "F#5"]):
        m.add(harp(hz(nm), 0.3), relief + k * 0.07, p=-0.3 + 0.15 * k)

    # E. Onward to the kitchen: lighter pizzicato on each step, a little arrival
    steps = [s["t"] for s in TIMING["steps"] if 31.0 < s["t"] < 35.6]
    upper = ["F4", "A4", "G4", "Bb4", "A4", "C#5", "D5", "E5"]
    for k, at in enumerate(steps):
        m.add(pizz(hz(["D2", "A1"][k % 2]), 0.45), at)
        if k + 1 < len(steps):
            m.add(pizz(hz(upper[k % len(upper)]), 0.32), (at + steps[k + 1]) / 2, p=0.3)
    arrive = steps[-1] + 0.05
    for nm in ["D3", "A3", "D4", "F#4"]:
        m.add(pizz(hz(nm), 0.35), arrive)
    m.add(celesta(hz("A6"), 0.2), arrive + 0.02)

    # the note is turned face down, the hand reaches for the handle
    m.add(strings(hz("A4"), 2.2, 0.03, a=0.8, r=0.4, bright=0.2, voices=2), 35.7)
    m.add(pizz(hz("A5"), 0.35), EV["noteFlip"] + 0.05, p=0.4)
    m.add(pizz(hz("D2"), 0.45), EV["noteFlip"] + 0.45)
    m.add(strings(hz("A3"), 0.9, 0.07, a=0.8, r=0.05, bright=0.4), EV["open1"] - 0.85)
    m.add(cymbal(0.9, 0.35, swell=True), EV["open1"] - 0.9)

    # F. The holy fridge: choir and strings in D major, a harp glissando ------
    o1 = EV["open1"]
    for k, nm in enumerate(["D3", "E3", "F#3", "G3", "A3", "B3", "C#4", "D4", "E4", "F#4", "A4", "D5"]):
        m.add(harp(hz(nm), 0.28), o1 - 0.02 + k * 0.035, p=-0.5 + k * 0.08)
    for nm in ["D4", "F#4", "A4", "D5"]:
        m.add(choir(hz(nm), 6.0, 0.22, a=0.35, r=2.2), o1)
    for at, d, ch in [(o1, 2.5, ["D3", "A3", "D4", "F#4", "A4"]), (o1 + 2.3, 2.2, ["G2", "D3", "B3", "D4", "G4"]),
                      (o1 + 4.3, 2.0, ["A2", "E3", "C#4", "E4", "A4"]), (o1 + 6.1, 3.8, ["D3", "A3", "D4", "F#4"])]:
        chord_pad(m, ch, at, d + 0.5, 0.11, a=0.3, r=1.2, bright=0.4)
    m.add(timpani(hz("D2"), 0.25), o1)

    # G. Contemplation: a plodding bassoon (scientists remain baffled) --------
    t0 = 43.9
    for at, nm, d in [(0.1, "F2", 0.9), (1.1, "A2", 0.45), (1.6, "G2", 0.45), (2.1, "F2", 0.9), (3.1, "E2", 0.45),
                      (3.6, "D2", 0.45), (4.1, "C#2", 0.75)]:
        m.add(bassoon(hz(nm), d, 0.2), t0 + at)
    for at, ch in [(0.1, ["D3", "F3", "A3"]), (2.1, ["Bb2", "D3", "G3"]), (4.1, ["A2", "E3", "G3"])]:
        for nm in ch:
            m.add(pizz(hz(nm), 0.18), t0 + at, p=0.2)
    chord_pad(m, ["D3", "A3"], t0, beep - t0, 0.05, a=1.0, r=0.05, bright=0.2)
    m.add(celesta(hz("E6"), 0.1), EV["slowBlink"] + 0.15, p=0.4)
    # (the door alarm at `beep` cuts everything: nothing sounds until the door is shut)

    # H. Shut, ponder, open again: a single low 'hmm', then a smaller choir ---
    m.add(bassoon(hz("D2"), 1.1, 0.16), 50.35)
    m.add(bassoon(hz("E2"), 0.7, 0.12), 51.3)
    o2 = EV["open2"]
    for nm in ["D4", "F#4", "A4"]:
        m.add(choir(hz(nm), 2.6, 0.14, a=0.25, r=1.4), o2)
    for k, nm in enumerate(["A3", "D4", "F#4", "A4", "D5"]):
        m.add(harp(hz(nm), 0.2), o2 + k * 0.04)

    # I. Maybe something new appeared: hopeful celesta & pizzicato in F ------
    t0 = 53.0
    for at, nm in [(0.0, "F5"), (0.45, "A5"), (0.9, "C6"), (1.35, "A5"), (1.8, "Bb5"), (2.25, "G5"), (2.7, "E5"), (3.15, "C5"),
                   (3.6, "F5")]:
        m.add(celesta(hz(nm), 0.13), t0 + at, p=0.35 * np.sin(at * 2))
    for at, nm in [(0.0, "F2"), (0.9, "C2"), (1.8, "G2"), (2.7, "C2"), (3.6, "F2")]:
        m.add(pizz(hz(nm), 0.3), t0 + at)
    chord_pad(m, ["F3", "A3", "C4"], t0, 4.3, 0.05, a=0.8, r=0.8, bright=0.25)

    # J. The salad is rejected (womp womp) ... the first bite: fanfare --------
    m.add(bassoon(hz("Bb2"), 0.2, 0.28), 60.1)
    m.add(bassoon(hz("A2"), 0.4, 0.28, bend=0.94), 60.3)
    bite = EV["bite"]
    for k, (nm, d) in enumerate([("D4", 0.12), ("F#4", 0.12), ("A4", 0.12), ("D5", 0.85)]):
        for o, g in ((1, 1.0), (0.5, 0.6)):
            m.add(brass(hz(nm) * o, d, 0.17 * g), bite + 0.02 + k * 0.12, p=0.2 * (o - 0.75))
    m.add(timpani(hz("D2"), 0.3), bite + 0.38)
    m.add(timpani(hz("A1"), 0.2), bite + 0.02)
    m.add(cymbal(2.0, 0.3), bite + 0.38)

    # K. The feast: a pastoral little tune until he freezes ------------------
    t0 = 61.9
    tune = [(0.0, "A5", 0.3), (0.3, "F#5", 0.3), (0.6, "D5", 0.3), (0.9, "E5", 0.3), (1.2, "F#5", 0.6), (1.8, "A5", 0.3),
            (2.1, "B5", 0.3), (2.4, "A5", 0.6)]
    for at, nm, d in tune:
        if t0 + at < freeze:
            m.add(flute(hz(nm), min(d, freeze - t0 - at), 0.1), t0 + at, p=0.15)
    for k in range(10):
        at = t0 + k * 0.3
        if at < freeze - 0.05:
            m.add(pizz(hz(["D2", "A2", "F#3", "A2"][k % 4]), 0.32), at)
    chord_pad(m, ["D3", "F#3", "A3"], t0, freeze - t0, 0.06, a=0.4, r=0.02, bright=0.3)

    # L. Freeze: silence.  M. The crash zoom: dun-dun-DUN, a tense tremolo ---
    for nm in ["D2", "A2", "D3", "F3"]:
        m.add(brass(hz(nm), 1.3, 0.085, bite=0.9), zoom)
    m.add(timpani(hz("D2"), 0.42), zoom)
    m.add(cymbal(1.8, 0.22), zoom)
    m.add(strings(hz("D3"), 2.6, 0.08, a=0.05, r=0.6, bright=0.3, trem=0.9), zoom + 0.05)
    m.add(strings(hz("Eb4"), 2.6, 0.05, a=0.05, r=0.6, bright=0.3, trem=0.9), zoom + 0.05)
    m.add(strings(hz("D2"), 2.7, 0.1, a=0.3, r=0.6, bright=0.2), zoom + 0.05)

    # N. The offering: tender strings and harp ------------------------------
    off = EV["offer"]
    for at, d, ch in [(off, 1.6, ["D3", "A3", "D4", "F#4"]), (off + 1.5, 1.6, ["B2", "F#3", "B3", "D4"]),
                      (off + 3.0, 1.5, ["G2", "D3", "B3", "D4"]), (off + 4.4, 1.6, ["A2", "E3", "C#4", "E4"])]:
        chord_pad(m, ch, at, d + 0.4, 0.1, a=0.5, r=0.8, bright=0.3)
        for k, nm in enumerate(ch[1:] + [ch[1][:-1] + str(int(ch[1][-1]) + 2)]):
            m.add(harp(hz(nm), 0.14), at + 0.05 + k * 0.18, p=-0.3 + 0.2 * k)

    # O. Epilogue on the piano (after the fade to black) ---------------------
    main, m = m, Bus()
    t0 = 74.5
    rh = [(0.0, "F#4", 0.5), (0.5, "A4", 0.5), (1.0, "D5", 1.0), (2.0, "C#5", 0.5), (2.5, "B4", 0.5), (3.0, "A4", 1.0),
          (4.0, "B4", 0.5), (4.5, "G4", 0.5), (5.0, "F#4", 0.75), (5.75, "E4", 0.25), (6.0, "D4", 2.6)]
    lh = [(0.0, ["D3", "A3"]), (2.0, ["B2", "F#3"]), (4.0, ["G2", "D3"]), (5.0, ["A2", "E3"]), (6.0, ["D2", "A2", "D3"])]
    for at, nm, d in rh:
        m.add(piano(hz(nm), d + 1.2, 0.32), t0 + at, p=0.1)
    for at, ch in lh:
        for nm in ch:
            m.add(piano(hz(nm), 2.6 if at < 6 else 5.0, 0.22), t0 + at + 0.02, p=-0.15)
    m.add(celesta(hz("A6"), 0.08), EV["noteFall"] + 0.3, p=0.3)
    m.add(piano(hz("F#5"), 4.0, 0.16), t0 + 6.0 + 0.4, p=0.2)

    # hard cuts where the story cuts the music; the hall tail dies quickly too
    dry, wet = np.ones(N), np.ones(N)
    for t_cut, back in [(lego, 24.45), (beep, 50.2), (freeze, zoom - 0.02), (74.2, DUR)]:
        dry *= curve([(0, 1), (t_cut - 0.01, 0), (back, 1)], ramp=0.012)
        wet *= curve([(0, 1), (t_cut, 0), (back, 1)], ramp=0.35)
    fade = through([(0, 1), (EV["fadeOut"], 1), (74.2, 0), (DUR, 0)])
    x = reverb(main.x * dry * fade + m.x, HALL, 0.35) * np.maximum(wet, (np.arange(N) / SR > 74.3))
    return hp(x, 35, 2)


# =============================================================================
# Foley & ambience
# =============================================================================
def footstep(vel: float) -> np.ndarray:
    d = 0.22
    n = int(d * SR)
    thump = lp(noise(d), 260) * perc(n, 0.004, 0.035)
    pat = bp(noise(d), 900, 3200) * perc(n, 0.001, 0.008) * 0.25
    return (thump + pat) * vel


def creak(d: float, f0: float, f1: float, rough: float = 1.0) -> np.ndarray:
    """Stick-slip friction: an irregular click train exciting wooden resonances."""
    n = int(d * SR)
    t = np.arange(n) / SR
    f = f0 + (f1 - f0) * (0.5 - 0.5 * np.cos(np.pi * t / d)) + 40 * np.sin(2 * np.pi * 1.3 * t) * rough
    f *= 1 + 0.08 * rough * lp(rng.standard_normal(n), 25) * 20
    ph = np.cumsum(f / SR)
    clicks = np.diff(np.floor(ph), prepend=0) * (0.6 + 0.4 * rng.random(n))
    x = sum(g * reson(clicks, ff, q) for ff, g, q in [(620, 1.0, 9), (1350, 0.7, 12), (2400, 0.4, 14), (3900, 0.2, 16)])
    return x * np.sin(np.pi * np.clip(t / d, 0, 1)) ** 0.6


def snore_cycle(k: int) -> np.ndarray:
    v = 1 + 0.12 * np.sin(k * 2.1)
    din, dout = 1.25 * v, 1.0 * v
    n = int(din * SR)
    t = np.arange(n) / SR
    flutter = 0.5 + 0.5 * np.sin(2 * np.pi * np.cumsum(np.full(n, 31 + 6 * np.sin(k))) / SR) ** 2
    inhale = lp(rng.standard_normal(n), 700) * flutter * np.sin(np.pi * t / din) ** 1.5
    inhale = inhale + 0.6 * reson(inhale, 160, 3)
    m = int(dout * SR)
    tt = np.arange(m) / SR
    exhale = bp(rng.standard_normal(m), 250, 1300) * np.sin(np.pi * tt / dout) ** 2 * 0.35
    return np.concatenate([inhale, np.zeros(int(0.25 * SR)), exhale, np.zeros(int(0.7 * SR))])


def snore_track(t0: float, t1: float) -> np.ndarray:
    out = np.zeros(int((t1 - t0 + 4) * SR))
    at, k = 0.0, 0
    while at < t1 - t0:
        c = snore_cycle(k)
        i = int(at * SR)
        out[i : i + len(c)] += c[: len(out) - i]
        at += len(c) / SR
        k += 1
    return out[: int((t1 - t0) * SR)]


def crickets(d: float, count: int = 7) -> np.ndarray:
    out = np.zeros((2, int(d * SR)))
    for c in range(count):
        f = 4200 + 900 * rng.random()
        rate = 0.55 + 0.5 * rng.random()  # chirp groups per second
        g = (0.3 + 0.7 * rng.random()) / count
        sig = np.zeros(out.shape[1])
        at = rng.random()
        while at < d:
            for p in range(3 + int(rng.random() * 2)):
                tt = ta(0.018)
                pulse = np.sin(2 * np.pi * f * tt) * np.hanning(len(tt))
                i = int((at + p * 0.026) * SR)
                if i + len(pulse) < len(sig):
                    sig[i : i + len(pulse)] += pulse
            at += 1 / rate * (0.8 + 0.4 * rng.random())
        out += pan(sig * g, rng.uniform(-0.9, 0.9))
    return out


def crunch(vel: float = 1.0) -> np.ndarray:
    d = 0.32
    n = int(d * SR)
    out = np.zeros(n)
    for _ in range(70):
        g = bp(noise(0.01), 1500, 8000) * perc(int(0.01 * SR), 0.0004, 0.002)
        i = int(rng.random() ** 1.6 * (d - 0.02) * SR)
        out[i : i + len(g)] += g * (0.3 + rng.random())
    chomp = lp(noise(d), 380) * perc(n, 0.002, 0.04) * 1.4
    return (out + chomp) * vel


def chew(d: float) -> np.ndarray:
    n = int(d * SR)
    t = np.arange(n) / SR
    jaw = np.maximum(0, np.sin(2 * np.pi * 2.3 * t)) ** 3
    wet = bp(rng.standard_normal(n), 300, 1600) * jaw * 0.5
    bits = np.zeros(n)
    for _ in range(int(d * 18)):
        g = bp(noise(0.006), 2000, 6000) * perc(int(0.006 * SR), 0.0003, 0.0015)
        i = int(rng.random() * (n - len(g)))
        bits[i : i + len(g)] += g * jaw[i] * 0.6
    return wet + bits


def rustle(d: float, lo: float = 1200, hi: float = 7000) -> np.ndarray:
    n = int(d * SR)
    t = np.arange(n) / SR
    am = np.abs(lp(rng.standard_normal(n), 35)) * 4
    return bp(rng.standard_normal(n), lo, hi) * am * np.sin(np.pi * t / d)


def cloth(d: float) -> np.ndarray:
    return lp(rustle(d, 400, 4000), 3000) * 0.7


def seal_pop(vel: float = 1.0) -> np.ndarray:
    d = 0.35
    n = int(d * SR)
    t = np.arange(n) / SR
    suck = np.sin(2 * np.pi * np.cumsum(260 * np.exp(-t / 0.05) + 70) / SR) * perc(n, 0.002, 0.05)
    air = bp(rng.standard_normal(n), 300, 2500) * perc(n, 0.01, 0.08) * 0.4
    return (suck + air) * vel


def clinks(count: int, spread: float) -> np.ndarray:
    out = np.zeros(int((spread + 0.4) * SR))
    for _ in range(count):
        f = rng.uniform(2200, 4200)
        tone = sum(np.sin(2 * np.pi * f * r * ta(0.3)) * np.exp(-ta(0.3) / (0.08 / r)) for r in (1, 2.32, 4.1))
        i = int(rng.random() * spread * SR)
        out[i : i + len(tone)] += tone * rng.uniform(0.2, 0.6)
    return out


def door_thump() -> np.ndarray:
    d = 0.4
    n = int(d * SR)
    return lp(noise(d), 180) * perc(n, 0.003, 0.06) * 1.6 + bp(noise(d), 400, 1200) * perc(n, 0.002, 0.02) * 0.3


def beep(d: float = 0.16) -> np.ndarray:
    t = ta(d)
    sq = np.sign(np.sin(2 * np.pi * 2730 * t))
    return lp(sq, 7000) * ar(len(t), 0.003, 0.01) * 0.45


def fridge_hum(d: float, open_amt: np.ndarray) -> np.ndarray:
    n = int(d * SR)
    t = np.arange(n) / SR
    wob = 1 + 0.15 * lp(rng.standard_normal(n), 0.8, 1) * 30
    hum = (np.sin(2 * np.pi * 60 * t) + 0.5 * np.sin(2 * np.pi * 120 * t) + 0.2 * np.sin(2 * np.pi * 180 * t)) * 0.05 * wob
    fan = bp(rng.standard_normal(n), 180, 1400) * 0.05 + reson(rng.standard_normal(n), 330, 6) * 0.03
    return hum * (0.5 + 0.5 * open_amt) + fan * open_amt


def whine(d: float) -> np.ndarray:
    """The silent scream, heard only as a strained kettle-like whine."""
    n = int(d * SR)
    t = np.arange(n) / SR
    f = 1750 + 120 * np.sin(np.pi * t / d) + 25 * np.sin(2 * np.pi * 7.5 * t)
    ph = 2 * np.pi * np.cumsum(f) / SR
    x = np.sin(ph) + 0.15 * np.sin(2 * ph) + 0.03 * bp(rng.standard_normal(n), 1500, 3000)
    return x * np.sin(np.pi * np.clip(t / d, 0, 1)) ** 1.5 * 0.5


def exhale(d: float = 1.1) -> np.ndarray:
    n = int(d * SR)
    t = np.arange(n) / SR
    x = bp(rng.standard_normal(n), 350, 2200) + 0.5 * reson(rng.standard_normal(n), 900, 4) * 0.2
    return x * (np.minimum(1, t / 0.08) * np.exp(-t / (d * 0.45))) * 0.6


def paper_flap(d: float = 0.35) -> np.ndarray:
    n = int(d * SR)
    t = np.arange(n) / SR
    crinkle = bp(rng.standard_normal(n), 1500, 9000) * (np.abs(lp(rng.standard_normal(n), 60)) * 5)
    flap = lp(rng.standard_normal(n), 600) * np.exp(-((t - d * 0.6) / 0.03) ** 2) * 0.8
    return (crinkle * np.sin(np.pi * t / d) * 0.5 + flap) * 0.6


def slide_scrape(d: float = 0.55) -> np.ndarray:
    n = int(d * SR)
    t = np.arange(n) / SR
    grit = bp(rng.standard_normal(n), 600, 4000) * (0.6 + 0.4 * np.abs(lp(rng.standard_normal(n), 80)) * 3)
    squeal = reson(rng.standard_normal(n), 1900, 30) * 0.15
    return (grit + squeal) * np.sin(np.pi * t / d) ** 0.8 * 0.5


def gulp() -> np.ndarray:
    d = 0.3
    n = int(d * SR)
    t = np.arange(n) / SR
    tone = np.sin(2 * np.pi * np.cumsum(420 * np.exp(-t / 0.07) + 130) / SR) * perc(n, 0.004, 0.05)
    click = bp(noise(d), 1500, 4000) * perc(n, 0.0005, 0.004) * 0.4
    return tone * 0.7 + click


def servo(d: float = 0.5) -> np.ndarray:
    """Lens zoom motor: a rising, slightly gritty whirr that snaps to a stop."""
    n = int(d * SR)
    t = np.arange(n) / SR
    f = 900 + 1700 * (t / d) ** 1.5
    ph = 2 * np.pi * np.cumsum(f) / SR
    x = np.sign(np.sin(ph)) * 0.3 + 0.25 * np.sin(3 * ph)
    x = bp(x, 600, 6000) * (0.8 + 0.2 * np.sin(2 * np.pi * 47 * t))
    x *= ar(n, 0.02, 0.01)
    snap = bp(noise(0.05), 1500, 6000) * perc(int(0.05 * SR), 0.0005, 0.006)
    return np.concatenate([x, snap * 0.8])


def lego_click() -> np.ndarray:
    d = 0.25
    n = int(d * SR)
    click = bp(noise(d), 2500, 9000) * perc(n, 0.0003, 0.004) * 1.5
    plastic = sum(np.sin(2 * np.pi * f * ta(d)) * np.exp(-ta(d) / 0.025) * g for f, g in [(1850, 0.5), (3100, 0.3), (5200, 0.2)])
    return mixa(click + plastic * 0.6, footstep(0.9))


def foley() -> tuple[np.ndarray, np.ndarray]:
    """Returns (ambience, effects), both stereo."""
    amb, fx = Bus(), Bus()
    shots = {s["id"]: (s["start"], s["end"]) for s in TIMING["shots"]}
    t = np.arange(N) / SR

    # night outside: crickets, distant traffic, a breeze --------------------
    city = lp(rng.standard_normal(N), 220) * (0.6 + 0.4 * np.sin(2 * np.pi * t / 23)) * 0.08
    breeze = bp(rng.standard_normal(N), 300, 2500) * (0.5 + 0.5 * np.abs(lp(rng.standard_normal(N), 0.3, 1)) * 40) * 0.015
    crick = crickets(DUR)
    outside = curve([(0, 1.0), (8.9, 0.22), (74.2, 0.15)], ramp=0.6)
    window = lp(np.stack([city + breeze, city + breeze[::-1]]), 9000)
    amb.x += window * outside + crick * outside * 0.35
    # inside: room tone ---------------------------------------------------------
    room = lp(rng.standard_normal(N), 400) * 0.008
    amb.x += pan(room, 0) * curve([(0, 0), (9.0, 1)], ramp=0.4)

    # the wall clock ticks (louder in the silences) -------------------------
    tick_d = 0.03
    tick = bp(noise(tick_d), 2500, 7000) * perc(int(tick_d * SR), 0.0003, 0.003)
    tock = bp(noise(tick_d), 1800, 5000) * perc(int(tick_d * SR), 0.0003, 0.003)
    clock_g = curve([(0, 0), (9.1, 0.25), (32.6, 0.15), (EV["freeze"], 0.45), (EV["zoom"], 0.12), (74.4, 0.3), (79.3, 0.0)], ramp=0.3)
    for k in range(int(DUR)):
        g = clock_g[min(N - 1, int(k * SR))]
        if g > 0.001:
            amb.add(tick if k % 2 else tock, k + 0.07, 0.25 * g, p=-0.35)

    # fridge: compressor hum always, fan + brighter hum while the door is open
    openness = np.zeros(N)
    for a, b in [(EV["open1"], EV["close1"] + 0.45), (EV["open2"], 74.3)]:
        openness = np.maximum(openness, curve([(0, 0), (a, 1), (b, 0)], ramp=0.3))
    kitchen = curve([(0, 0.15), (shots["kitchenWide"][0], 0.6), (shots["noteFlip"][0], 1.0), (shots["hiddenCam"][0], 0.7),
                     (74.2, 0.0), (74.4, 0.9), (79.3, 0.0)], ramp=0.1)
    amb.x += pan(fridge_hum(DUR, openness), 0.25) * kitchen

    # the herd: snoring behind the bedroom door ------------------------------
    sn = snore_track(9.1, EV["snoreStop"])
    sn_g = curve([(9.1, 0.55), (EV["bedDoorOpen"], 1.0)], ramp=1.6)[int(9.1 * SR) : int(9.1 * SR) + len(sn)]
    sn_g = sn_g * curve([(0, 1), (shots["noteInsert"][0], 0.5), (shots["sneakSide"][0], 0.65)], ramp=0.05)[int(9.1 * SR) : int(9.1 * SR) + len(sn)]
    fx.add(lp(sn * sn_g, 1500), 9.1, 0.32, p=-0.3)
    snort = lp(rng.standard_normal(int(0.22 * SR)), 600) * perc(int(0.22 * SR), 0.01, 0.06) * 2.2
    fx.add(snort, EV["snoreStop"] - 0.02, 0.25, p=-0.3)
    sn2 = snore_track(EV["snoreResume"], 38.0)
    g2 = curve([(EV["snoreResume"], 1.0), (shots["reliefSide"][0], 0.55), (shots["kitchenWide"][0], 0.3), (shots["noteFlip"][0], 0.15),
                (EV["open1"], 0.0)], ramp=0.2)[int(EV["snoreResume"] * SR) : int(EV["snoreResume"] * SR) + len(sn2)]
    fx.add(lp(sn2 * g2, 1500), EV["snoreResume"], 0.32, p=-0.3)
    fx.add(cloth(0.8), EV["snoreResume"] + 0.05, 0.12, p=-0.4)  # the kid rolls over
    fx.add(creak(0.5, 300, 240, 0.5), EV["snoreResume"] + 0.15, 0.03, p=-0.4)

    # the bedroom door creaks open ------------------------------------------
    fx.add(creak(1.7, 190, 330), EV["bedDoorOpen"], 0.11, p=-0.2)

    # footsteps on the foot plants -------------------------------------------
    for s in TIMING["steps"]:
        if s["hover"] or abs(s["t"] - EV["lego"]) < 0.01:
            continue
        sneak = 18.0 < s["t"] < 24.0
        vel = 0.5 if sneak else 0.75
        fx.add(footstep(vel * (0.85 + 0.3 * rng.random())), s["t"], 0.5, p=0.15 * (1 if s["side"] == "R" else -1))
    # the Lego, the silent scream, the long exhale of relief ------------------
    fx.add(lego_click(), EV["lego"], 0.3)
    fx.add(whine(3.3), EV["lego"] + 0.35, 0.05)
    fx.add(exhale(1.2), EV["relief"] + 0.05, 0.22)

    # sticky note, fridge door, alarm -----------------------------------------
    fx.add(paper_flap(), EV["noteFlip"] - 0.05, 0.35, p=0.2)
    fx.add(rustle(0.12, 3000, 8000) * 0.4, EV["handle"], 0.3, p=0.3)
    for o in (EV["open1"], EV["open2"]):
        fx.add(seal_pop(), o - 0.02, 0.3, p=0.25)
        fx.add(clinks(3, 0.3), o + 0.08, 0.12, p=0.45)
    for k in range(3):
        fx.add(beep(), EV["beep"] + k * 0.26, 0.22, p=0.25)
    fx.add(cloth(0.35), EV["flinch"], 0.35)
    fx.add(door_thump(), EV["close1"] + 0.45, 0.6, p=0.25)
    fx.add(clinks(2, 0.15), EV["close1"] + 0.47, 0.1, p=0.45)

    # salad pushed away, a drumstick taken, he turns round, bites, chews ------
    fx.add(slide_scrape(), EV["salad"] + 0.4, 0.4, p=-0.2)
    fx.add(rustle(0.7, 900, 6000), EV["grab"], 0.25, p=0.2)
    fx.add(cloth(0.8), EV["turn"], 0.3)
    bites = [EV["bite"], 61.9, 62.9]
    for k, b in enumerate(bites):
        fx.add(crunch(1.0 - 0.1 * k), b, 0.22)
    for a, b in zip(bites, bites[1:] + [EV["freeze"]]):
        fx.add(chew(b - a - 0.3), a + 0.3, 0.09)
    # caught: the lens zooms, he gulps -------------------------------------------
    fx.add(servo(0.48), EV["zoom"] - 0.02, 0.12, p=0.5)
    fx.add(gulp(), 68.85, 0.35)
    fx.add(cloth(0.6), EV["offer"] + 0.1, 0.25)
    # the note slips and flips back over ------------------------------------
    fx.add(paper_flap(0.45), EV["noteFall"], 0.3)

    fade_end = through([(0, 1), (EV["fadeOut"], 1), (74.2, 0), (74.4, 0), (74.9, 1), (EV["endFade"], 1), (79.3, 0), (DUR, 0)])
    amb.x *= fade_end
    fx.x *= fade_end
    fx.x = reverb(fx.x, ROOM, 0.25)
    return amb.x, fx.x


# =============================================================================
# Narration, ducking, master
# =============================================================================
def narration() -> np.ndarray:
    v = np.zeros(N)
    for line in TIMING["lines"]:
        x, sr = sf.read(ROOT / "public" / "audio" / "voice" / f"{line['id']}.wav", dtype="float64")
        if x.ndim > 1:
            x = x.mean(axis=1)
        if sr != SR:
            x = resample_poly(x, SR, sr)
        i = int(round(line["start"] * SR))
        n = min(len(x), N - i)
        v[i : i + n] += x[:n]
    return v


def duck(depth_db: float, attack: float = 0.18, release: float = 0.7) -> np.ndarray:
    """Gain curve that dips under each narration line (computed at 1 kHz, then upsampled)."""
    cr = 1000
    m = np.zeros(int(DUR * cr) + 1)
    for line in TIMING["lines"]:
        m[int((line["start"] - 0.12) * cr) : int((line["start"] + line["duration"] - 0.15) * cr)] = 1
    e = np.zeros_like(m)
    a, r = np.exp(-1 / (attack * cr)), np.exp(-1 / (release * cr))
    for i in range(1, len(m)):
        k = a if m[i] > e[i - 1] else r
        e[i] = k * e[i - 1] + (1 - k) * m[i]
    g = db(depth_db) ** e
    return np.interp(np.arange(N) / SR, np.arange(len(m)) / cr, g)


def loudness(path: Path) -> tuple[float, float]:
    out = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", str(path), "-af", "ebur128=peak=true", "-f", "null", "-"],
                         capture_output=True, text=True).stderr
    i = float(re.findall(r"I:\s+(-?[\d.]+) LUFS", out)[-1])
    tp = float(re.findall(r"Peak:\s+(-?[\d.]+) dBFS", out)[-1])
    return i, tp


def main() -> None:
    stems = ROOT / "out" / "audio"
    stems.mkdir(parents=True, exist_ok=True)
    print("score ...")
    music = score()
    print("foley ...")
    amb, fx = foley()
    voice = narration()

    music_g = db(-4.0) * duck(-14.0)
    amb_g = db(-2.0) * duck(-4.0)
    bed = music * music_g + amb * amb_g + fx
    mix = (bed + pan(voice, 0) * db(-1.0)) * through([(0, 0), (0.25, 1), (81.6, 1), (82.95, 0), (DUR, 0)])

    for name, x in [("music", music * music_g), ("fx", amb * amb_g + fx), ("voice", pan(voice, 0))]:
        sf.write(stems / f"{name}.wav", x.T.astype(np.float32), SR, subtype="FLOAT")

    raw = stems / "mix_raw.wav"
    sf.write(raw, mix.T.astype(np.float32), SR, subtype="FLOAT")
    i, tp = loudness(raw)
    print(f"raw mix: {i:.1f} LUFS, peak {tp:.1f} dBFS")
    # gain to -14 LUFS, then a gentle look-ahead limiter for the true peak
    target = stems / "mix.wav"
    subprocess.run(["ffmpeg", "-y", "-hide_banner", "-loglevel", "error", "-i", str(raw), "-af",
                    f"volume={-14.0 - i + 0.3:.2f}dB,alimiter=limit={db(-2.2):.4f}:attack=3:release=60:level=disabled,aresample=48000",
                    "-c:a", "pcm_s24le", str(target)], check=True)
    i2, tp2 = loudness(target)
    print(f"master:  {i2:.1f} LUFS, peak {tp2:.1f} dBFS")
    mp3 = ROOT / "public" / "audio" / "soundtrack.mp3"
    subprocess.run(["ffmpeg", "-y", "-hide_banner", "-loglevel", "error", "-i", str(target), "-c:a", "libmp3lame", "-b:a", "256k", str(mp3)],
                   check=True)
    print(f"wrote {mp3.relative_to(ROOT)} ({mp3.stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main()
