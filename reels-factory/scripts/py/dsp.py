"""DSP building blocks shared by the factory's sound scripts.

Everything is synthesized from scratch with numpy/scipy (no samples), so every
soundtrack the factory makes is original and royalty-free. The instruments
are ported and tidied from the earlier projects in this repo (hiker-tumble,
reels-snooze, night-hunter).

Conventions: mono signals are 1-D float arrays, stereo is (2, n); SR = 48 kHz.
Randomness goes through `rng`, which the callers re-seed per reel.
"""

from __future__ import annotations

import re

import numpy as np
from scipy.signal import butter, fftconvolve, iirpeak, lfilter, sosfilt

SR = 48000
rng = np.random.default_rng(1)


def seed(s: int) -> None:
    global rng
    rng = np.random.default_rng(s)


# =============================================================================
# basics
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
    b, a = iirpeak(min(f, SR * 0.45), q, fs=SR)
    return lfilter(b, a, x)


def db(v: float) -> float:
    return 10 ** (v / 20)


def perc(n: int, a: float, decay: float) -> np.ndarray:
    """Attack then exponential decay."""
    t = np.arange(n) / SR
    return np.minimum(1, t / max(a, 1e-4)) * np.exp(-np.maximum(0, t - a) / max(decay, 1e-4))


def ar(n: int, a: float, r: float) -> np.ndarray:
    """Attack, hold, release over n samples."""
    t = np.arange(n) / SR
    d = n / SR
    return np.minimum(1, t / max(a, 1e-4)) * np.clip((d - t) / max(r, 1e-4), 0, 1)


def sweep(f0: float, f1: float, d: float, curve: str = "exp") -> np.ndarray:
    t = ta(d)
    f = f0 * (f1 / f0) ** (t / d) if curve == "exp" else f0 + (f1 - f0) * t / d
    return np.sin(2 * np.pi * np.cumsum(f) / SR)


def tone(f: float | np.ndarray, d: float, harmonics: tuple[float, ...] = (1.0,)) -> np.ndarray:
    n = int(d * SR)
    ff = np.full(n, f) if np.isscalar(f) else f[:n]
    ph = 2 * np.pi * np.cumsum(ff) / SR
    return sum(g * np.sin((k + 1) * ph) for k, g in enumerate(harmonics))


def place(buf: np.ndarray, x: np.ndarray, at: float, gain: float = 1.0) -> None:
    """Add x into buf (mono or stereo) at time `at` (may be negative)."""
    i = int(round(at * SR))
    j = max(0, -i)
    i = max(0, i)
    if buf.ndim == 2:
        if x.ndim == 1:
            x = np.stack([x, x])
        n = min(x.shape[1] - j, buf.shape[1] - i)
        if n > 0:
            buf[:, i : i + n] += x[:, j : j + n] * gain
    else:
        if x.ndim == 2:
            x = x.mean(axis=0)
        n = min(len(x) - j, len(buf) - i)
        if n > 0:
            buf[i : i + n] += x[j : j + n] * gain


def pan(x: np.ndarray, p: float) -> np.ndarray:
    a = (np.clip(p, -1, 1) + 1) * np.pi / 4
    return np.stack([x * np.cos(a), x * np.sin(a)]) * np.sqrt(2)


def fade(x: np.ndarray, fin: float = 0.003, fout: float = 0.02) -> np.ndarray:
    x = x.copy()
    a, b = int(fin * SR), int(fout * SR)
    if a:
        x[..., :a] *= np.linspace(0, 1, a)
    if b and b < x.shape[-1]:
        x[..., -b:] *= np.linspace(1, 0, b)
    return x


def mixa(*xs: np.ndarray) -> np.ndarray:
    out = np.zeros(max(len(x) for x in xs))
    for x in xs:
        out[: len(x)] += x
    return out


def cat(*xs: np.ndarray, gap: float = 0.0) -> np.ndarray:
    parts = []
    for x in xs:
        parts += [x, np.zeros(int(gap * SR))]
    return np.concatenate(parts[:-1] if gap else parts)


def saw(freq: np.ndarray) -> np.ndarray:
    """Band-limited (PolyBLEP) sawtooth following an instantaneous-frequency curve."""
    dt = np.clip(freq / SR, 1e-6, 0.49)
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


def midi(name: str) -> int:
    m = re.fullmatch(r"([A-G])([#b]?)(-?\d)", name)
    assert m, name
    return NOTE[m[1]] + {"#": 1, "b": -1, "": 0}[m[2]] + 12 * (int(m[3]) + 1)


def mhz(m: float) -> float:
    return 440.0 * 2 ** ((m - 69) / 12)


def hz(name: str) -> float:
    return mhz(midi(name))


# =============================================================================
# reverb (synthetic impulse responses with frequency-dependent decay)
# =============================================================================
def make_ir(rt60: float, length: float, predelay: float, damp: float = 0.55, early: int = 8, seed_: int = 5) -> np.ndarray:
    g = np.random.default_rng(seed_)
    n = int(length * SR)
    t = np.arange(n) / SR
    ir = np.zeros((2, n))
    for ch in range(2):
        x = g.standard_normal(n)
        lo = lp(x, 500) * np.exp(-6.91 * t / (rt60 * 1.15))
        mid = bp(x, 500, 4000) * np.exp(-6.91 * t / rt60)
        hi = hp(x, 4000) * np.exp(-6.91 * t / (rt60 * damp))
        y = lo + mid + 0.6 * hi
        for _ in range(early):
            k = int(g.uniform(0.004, 0.06) * SR)
            y[k] += g.uniform(-1, 1) * 2.5
        ir[ch] = y * np.minimum(1, t / 0.004)
    ir = np.concatenate([np.zeros((2, int(predelay * SR))), ir], axis=1)
    return ir / np.sqrt((ir**2).sum(axis=1, keepdims=True))


_IRS: dict[str, np.ndarray] = {}


def ir(kind: str) -> np.ndarray:
    if kind not in _IRS:
        _IRS[kind] = {
            "hall": lambda: make_ir(2.2, 3.0, 0.025),
            "room": lambda: make_ir(0.45, 0.7, 0.006, damp=0.4),
            "plate": lambda: make_ir(1.3, 1.8, 0.012, damp=0.7),
            "small": lambda: make_ir(0.25, 0.4, 0.003, damp=0.35),
        }[kind]()
    return _IRS[kind]


def reverb(x: np.ndarray, kind: str = "room", wet: float = 0.25) -> np.ndarray:
    """Stereo (or mono) in, stereo out, same length plus nothing (tail is cut)."""
    if x.ndim == 1:
        x = np.stack([x, x])
    r = ir(kind)
    mid = 0.5 * (x[0] + x[1])
    side = 0.5 * (x[0] - x[1])
    wl = fftconvolve(mid + 0.3 * side, r[0])[: x.shape[1]]
    wr = fftconvolve(mid - 0.3 * side, r[1])[: x.shape[1]]
    return x + wet * np.stack([wl, wr])


def tail(x: np.ndarray, d: float) -> np.ndarray:
    """Pad with silence so a reverb has room to ring."""
    pad = np.zeros(x.shape[:-1] + (int(d * SR),))
    return np.concatenate([x, pad], axis=-1)


# =============================================================================
# instruments (all return mono unless noted)
# =============================================================================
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


def harp(f: float, vel: float = 1.0, d: float = 2.2) -> np.ndarray:
    x = pluck(f, d, bright=0.55, decay=0.9985)
    return (lp(x, 5000) + 0.2 * reson(x, 900, 2)) * vel


def strings(f: float, d: float, vel: float = 1.0, a: float = 0.35, r: float = 0.6, bright: float = 0.45, trem: float = 0.0, voices: int = 3) -> np.ndarray:
    """Section strings, stereo."""
    n = int(d * SR)
    t = np.arange(n) / SR
    out = np.zeros((2, n))
    for v in range(voices):
        det = 1 + (v - (voices - 1) / 2) * 0.0032
        s = saw(vibrato(f * det, n, 0.0045, 5.0 + rng.random() * 1.3, 0.5))
        out += pan(s, -0.7 + 1.4 * v / max(1, voices - 1))
    cut = min(14000, f * (2.5 + 9 * bright) + 700)
    out = np.stack([hp(lp(c, cut, 2) + 0.35 * reson(c, 480, 2.5) + 0.2 * reson(c, 2600, 3), 70, 1) for c in out])
    e = ar(n, a, r)
    if trem:
        e = e * (1 - trem * 0.5 * (1 + np.sin(2 * np.pi * 12.5 * t)))
    return out * e * vel / voices


def celesta(f: float, vel: float = 1.0, d: float = 1.6) -> np.ndarray:
    t = ta(d)
    x = (
        np.sin(2 * np.pi * f * t) * np.exp(-t / 0.9)
        + 0.3 * np.sin(2 * np.pi * 2 * f * t) * np.exp(-t / 0.3)
        + 0.1 * np.sin(2 * np.pi * 3.01 * f * t) * np.exp(-t / 0.12)
        + 0.07 * np.sin(2 * np.pi * 4.16 * f * t) * np.exp(-t / 0.04)
    )
    return x * np.minimum(1, t / 0.0015) * vel


def bassoon(f: float, d: float, vel: float = 1.0, stacc: bool = False) -> np.ndarray:
    n = int(d * SR)
    s = lp(saw(vibrato(f, n, 0.0035, 4.8, 0.35)), 3000, 2)
    x = reson(s, 470, 4) + 0.55 * reson(s, 1150, 5) + 0.12 * reson(s, 2700, 8) + 0.12 * s
    x += 0.015 * bp(rng.standard_normal(n), 900, 3200)
    return x * ar(n, 0.012 if stacc else 0.035, 0.05 if stacc else 0.12) * vel


def clarinet(f: float, d: float, vel: float = 1.0) -> np.ndarray:
    """Odd harmonics (closed pipe) with a reedy formant."""
    n = int(d * SR)
    ph = 2 * np.pi * np.cumsum(vibrato(f, n, 0.004, 5.4, 0.25)) / SR
    x = sum(np.sin(k * ph) / k**1.1 for k in (1, 3, 5, 7, 9, 11) if k * f < 12000)
    x = x + 0.25 * reson(x, 1500, 3)
    return lp(x, 4500) * ar(n, 0.02, 0.06) * vel


def flute(f: float, d: float, vel: float = 1.0) -> np.ndarray:
    n = int(d * SR)
    ph = 2 * np.pi * np.cumsum(vibrato(f, n, 0.006, 5.2, 0.25)) / SR
    x = np.sin(ph) + 0.16 * np.sin(2 * ph) + 0.05 * np.sin(3 * ph)
    x += 0.05 * bp(rng.standard_normal(n), f, min(f * 3.5, 15000))
    return x * ar(n, 0.05, 0.1) * vel


def whistle(f: float, d: float, vel: float = 1.0) -> np.ndarray:
    t = ta(d)
    ff = f * (1 + 0.006 * np.sin(2 * np.pi * 5.6 * t) * np.clip(t / 0.15, 0, 1))
    ph = 2 * np.pi * np.cumsum(ff) / SR
    x = np.sin(ph) + 0.08 * np.sin(2 * ph) + bp(noise(d), f * 0.9, min(f * 1.6, 16000)) * 0.12
    return x * np.clip(t / 0.025, 0, 1) * np.clip((d - t) / 0.06, 0, 1) * vel


def brass(f: float, d: float, vel: float = 1.0, bite: float = 0.6) -> np.ndarray:
    """Valve brass: harmonics open up during the attack, then settle."""
    n = int(d * SR)
    t = np.arange(n) / SR
    ph = 2 * np.pi * np.cumsum(vibrato(f, n, 0.004, 5.0, 0.4)) / SR
    bright = 0.3 + bite * np.exp(-t / 0.12) + 0.25 * np.minimum(1, t / 0.05)
    x = sum((bright ** (k - 1)) / k * np.sin(k * ph) for k in range(1, 16) if k * f < 12000)
    return lp(x, 5000) * ar(n, 0.025, 0.12) * vel


def tuba(f: float, d: float, vel: float = 1.0) -> np.ndarray:
    return lp(brass(f, d, 1.0, 0.3), 900) * perc(int(d * SR), 0.012, d * 0.6) * vel


def accordion(f: float, d: float, vel: float = 1.0) -> np.ndarray:
    """Two detuned reeds (musette) through a reedy body."""
    n = int(d * SR)
    s = saw(np.full(n, f)) + saw(np.full(n, f * 1.006)) + 0.5 * saw(np.full(n, f * 0.5))
    x = lp(s, 3500) + 0.3 * reson(s, 1200, 3)
    return x * ar(n, 0.02, 0.05) * vel * 0.4


def piano(f: float, d: float = 2.5, vel: float = 0.7) -> np.ndarray:
    t = ta(d)
    out = np.zeros(len(t))
    for k in range(1, 13):
        fk = k * f * np.sqrt(1 + 0.00035 * k * k)
        if fk > 12000:
            break
        amp = (1 / k**1.15) * vel ** (0.4 + 0.12 * k)
        dec = 0.55 * np.exp(-t / (0.35 / (1 + 0.3 * (k - 1)))) + 0.45 * np.exp(-t / (3.2 / (1 + 0.4 * (k - 1))))
        out += amp * np.sin(2 * np.pi * fk * t + rng.random() * 6.28) * dec
    out += lp(noise(d), 2500) * np.exp(-t / 0.006) * 0.12 * vel
    return out * np.minimum(1, t / 0.0015) * np.clip((d - t) / 0.25, 0, 1) * vel


def epiano(f: float, d: float, vel: float = 1.0) -> np.ndarray:
    """Rhodes-like: soft fundamental + bell tine + tremolo."""
    t = ta(d)
    n = len(t)
    x = np.sin(2 * np.pi * f * t) + 0.18 * np.sin(2 * np.pi * f * 2 * t)
    tine = 0.25 * np.sin(2 * np.pi * f * 7.1 * t) * perc(n, 0.001, 0.05)
    trem = 1 + 0.12 * np.sin(2 * np.pi * 4.8 * t)
    return (x * perc(n, 0.004, d * 0.55) * np.clip((d - t) / 0.08, 0, 1) + tine) * trem * vel


def pad(f: float, d: float, vel: float = 1.0) -> np.ndarray:
    t = ta(d)
    x = np.sin(2 * np.pi * f * t) + 0.35 * np.sin(2 * np.pi * f * 2.003 * t) + 0.12 * np.sin(2 * np.pi * f * 3.01 * t)
    return x * np.clip(t / 0.25, 0, 1) * np.clip((d - t) / 0.3, 0, 1) * vel


def synth_bass(f: float, d: float, vel: float = 1.0, cutoff: float = 900) -> np.ndarray:
    n = int(d * SR)
    s = saw(np.full(n, f)) * 0.6 + np.sin(2 * np.pi * f * np.arange(n) / SR)
    t = np.arange(n) / SR
    out = lp(s, cutoff, 2) * 0.6 + lp(s, cutoff * 3, 2) * 0.4 * np.exp(-t / 0.06)
    return out * ar(n, 0.004, 0.03) * vel


def round_bass(f: float, d: float, vel: float = 1.0) -> np.ndarray:
    t = ta(d)
    ph = 2 * np.pi * f * t
    x = np.sin(ph) + 0.3 * np.sin(2 * ph) + 0.12 * np.sin(3 * ph)
    return lp(x, 900) * perc(len(t), 0.006, d * 0.7) * np.clip((d - t) / 0.03, 0, 1) * vel


def synth_pluck(f: float, d: float, vel: float = 1.0) -> np.ndarray:
    n = int(d * SR)
    t = np.arange(n) / SR
    s = saw(np.full(n, f)) + saw(np.full(n, f * 1.004))
    out = lp(s, 1200) * 0.5 + hp(s, 1200) * np.exp(-t / 0.05) * 0.6
    return out * perc(n, 0.002, d * 0.45) * vel * 0.5


def square_lead(f: float, d: float, vel: float = 1.0) -> np.ndarray:
    t = ta(d)
    ff = f * (1 + 0.005 * np.sin(2 * np.pi * 5.5 * t) * np.clip(t / 0.2, 0, 1))
    ph = 2 * np.pi * np.cumsum(ff) / SR
    x = sum(np.sin(k * ph) / k for k in range(1, 12, 2) if k * f < 14000)
    return lp(x, 3500) * perc(len(t), 0.004, d * 0.7) * np.clip((d - t) / 0.02, 0, 1) * vel


def marimba(f: float, d: float = 0.4, vel: float = 1.0) -> np.ndarray:
    t = ta(d)
    n = len(t)
    return (
        np.sin(2 * np.pi * f * t) * perc(n, 0.001, 0.18)
        + 0.25 * np.sin(2 * np.pi * f * 3.93 * t) * perc(n, 0.001, 0.04)
        + 0.08 * np.sin(2 * np.pi * f * 9.2 * t) * perc(n, 0.001, 0.015)
    ) * vel


def bell(f: float, d: float, vel: float = 1.0) -> np.ndarray:
    t = ta(d)
    n = len(t)
    return (
        np.sin(2 * np.pi * f * t) * perc(n, 0.002, d * 0.45)
        + 0.4 * np.sin(2 * np.pi * f * 2.76 * t) * perc(n, 0.001, d * 0.18)
        + 0.2 * np.sin(2 * np.pi * f * 5.4 * t) * perc(n, 0.001, d * 0.08)
    ) * vel


def glock(f: float, vel: float = 1.0, d: float = 1.2) -> np.ndarray:
    t = ta(d)
    n = len(t)
    return (np.sin(2 * np.pi * f * t) * perc(n, 0.001, 0.5) + 0.3 * np.sin(2 * np.pi * f * 2.92 * t) * perc(n, 0.001, 0.12)) * vel


# ---- drums
def kick(vel: float = 1.0, f0: float = 140, f1: float = 45, d: float = 0.3) -> np.ndarray:
    n = int(d * SR)
    body = sweep(f0, f1, d) * perc(n, 0.001, 0.11)
    click = bp(noise(d), 1500, 6000) * perc(n, 0.0003, 0.003) * 0.3
    return (body + click) * vel


def snare(vel: float = 1.0) -> np.ndarray:
    d = 0.22
    n = int(d * SR)
    return (bp(noise(d), 1500, 8000) * perc(n, 0.001, 0.055) + 0.55 * np.sin(2 * np.pi * 190 * ta(d)) * perc(n, 0.001, 0.03)) * vel


def hat(vel: float = 1.0, open_: bool = False) -> np.ndarray:
    d = 0.2 if open_ else 0.05
    return hp(noise(d), 7000) * perc(int(d * SR), 0.0005, 0.07 if open_ else 0.012) * vel


def shaker(vel: float = 1.0) -> np.ndarray:
    d = 0.09
    return hp(noise(d), 5000) * ar(int(d * SR), 0.03, 0.05) * vel


def clap(vel: float = 1.0) -> np.ndarray:
    d = 0.22
    out = np.zeros(int(d * SR))
    for k in range(3):
        place(out, bp(noise(0.03), 900, 5000) * perc(int(0.03 * SR), 0.0005, 0.006), k * 0.009)
    place(out, bp(noise(0.16), 900, 4000) * perc(int(0.16 * SR), 0.001, 0.04), 0.027)
    return out * vel


def woodblock(f: float = 1100, vel: float = 1.0) -> np.ndarray:
    d = 0.12
    t = ta(d)
    n = len(t)
    x = np.sin(2 * np.pi * f * t) * perc(n, 0.0004, 0.025) + 0.4 * np.sin(2 * np.pi * f * 2.7 * t) * perc(n, 0.0004, 0.01)
    return (x + bp(noise(d), 2000, 7000) * perc(n, 0.0002, 0.002) * 0.4) * vel


def tom(f: float = 110, vel: float = 1.0) -> np.ndarray:
    d = 0.5
    t = ta(d)
    ph = 2 * np.pi * np.cumsum(f * (1 + 0.4 * np.exp(-t / 0.03))) / SR
    return (np.sin(ph) * perc(len(t), 0.001, 0.18) + lp(noise(d), 600) * perc(len(t), 0.001, 0.02) * 0.4) * vel


def timpani(f: float, vel: float = 1.0, d: float = 2.0) -> np.ndarray:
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


def cymbal(d: float = 2.0, vel: float = 1.0, swell: bool = False) -> np.ndarray:
    n = int(d * SR)
    x = hp(noise(d), 3500) + 0.4 * bp(noise(d), 600, 3500)
    e = (np.minimum(1, (np.arange(n) / SR) / d) ** 2) if swell else perc(n, 0.002, d * 0.35)
    return x * e * vel * 0.35


def riser(d: float, vel: float = 1.0) -> np.ndarray:
    t = ta(d)
    x = bp(noise(d), 600, 9000) * (t / d) ** 2
    x += 0.3 * sweep(200, 1600, d) * (t / d) ** 2
    return x * vel * 0.5


# =============================================================================
# voices for crowd sounds (glottal pulses through vowel formants)
# =============================================================================
VOWELS = {
    "a": [(800, 1.0, 8), (1200, 0.5, 9), (2800, 0.2, 12)],
    "o": [(500, 1.0, 8), (850, 0.6, 9), (2700, 0.12, 12)],
    "u": [(350, 1.0, 8), (700, 0.4, 9), (2600, 0.08, 12)],
    "e": [(500, 1.0, 8), (1800, 0.5, 10), (2600, 0.2, 12)],
    "i": [(300, 1.0, 8), (2300, 0.4, 10), (3000, 0.25, 12)],
}


def vocal(f0: np.ndarray, vowel: str, breath: float = 0.15) -> np.ndarray:
    """A voice following the pitch curve f0 (Hz per sample), one vowel."""
    n = len(f0)
    src = lp(saw(f0), 4000, 1) + breath * rng.standard_normal(n)
    return sum(g * reson(src, f, q) for f, g, q in VOWELS[vowel])


def vocal_glide(f0: np.ndarray, v0: str, v1: str, breath: float = 0.15) -> np.ndarray:
    n = len(f0)
    k = np.linspace(0, 1, n) ** 1.5
    return vocal(f0, v0, breath) * (1 - k) + vocal(f0, v1, breath) * k


# =============================================================================
# loudness (ITU-R BS.1770 K-weighting, gated), good enough for stems
# =============================================================================
def _kfilter(x: np.ndarray) -> np.ndarray:
    # pre-filter (high shelf +4 dB @ ~1.5 kHz) and RLB high-pass, coefficients for 48 kHz
    b1 = [1.53512485958697, -2.69169618940638, 1.19839281085285]
    a1 = [1.0, -1.69065929318241, 0.73248077421585]
    b2 = [1.0, -2.0, 1.0]
    a2 = [1.0, -1.99004745483398, 0.99007225036621]
    return lfilter(b2, a2, lfilter(b1, a1, x))


def lufs(x: np.ndarray) -> float:
    """Integrated loudness of a mono or (2, n) signal at 48 kHz."""
    chans = [x] if x.ndim == 1 else list(x)
    ks = [_kfilter(c) for c in chans]
    blk, hop = int(0.4 * SR), int(0.1 * SR)
    if ks[0].shape[0] < blk:
        ks = [np.pad(k, (0, blk - len(k))) for k in ks]
    ms = []
    for s in range(0, len(ks[0]) - blk + 1, hop):
        ms.append(sum(float(np.mean(k[s : s + blk] ** 2)) for k in ks))
    ms = np.array(ms)
    lk = -0.691 + 10 * np.log10(ms + 1e-12)
    g = ms[lk > -70]
    if not len(g):
        return -70.0
    rel = -0.691 + 10 * np.log10(g.mean()) - 10
    g2 = g[-0.691 + 10 * np.log10(g + 1e-12) > rel]
    return float(-0.691 + 10 * np.log10((g2 if len(g2) else g).mean()))


def short_term_max(x: np.ndarray, win: float = 0.3) -> float:
    """Loudest short window (dB, K-weighted mean square) — for levelling one-shot effects."""
    k = _kfilter(x if x.ndim == 1 else x.mean(axis=0))
    w = max(1, int(win * SR))
    if len(k) <= w:
        return float(-0.691 + 10 * np.log10(np.mean(k**2) + 1e-12))
    c = np.cumsum(np.concatenate([[0], k**2]))
    ms = (c[w:] - c[:-w]) / w
    return float(-0.691 + 10 * np.log10(ms.max() + 1e-12))
