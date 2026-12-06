"""Sound effects for reels, synthesized (no samples): one function per name.

The names match SFX in src/engine/catalog.ts (`factory check` verifies both
sides agree) plus the floor-specific footsteps the compiler adds on its own.

`get(name, variant)` returns a stereo (2, n) clip levelled so that its loudest
0.3 s sits at a common reference loudness, then shifted by LEVEL[name]; the
mixer multiplies by the cue's gain. Variants re-seed the noise so repeated
sounds (footsteps, typing) never sound copy-pasted.
"""

from __future__ import annotations

import zlib
from typing import Callable

import numpy as np

import dsp
from dsp import SR, bp, cat, hp, hz, lp, mixa, noise, pan, perc, place, reson, sweep, ta

REF_DB = -19.0  # short-term loudness every clip is levelled to before LEVEL / gain


# =============================================================================
# building blocks
# =============================================================================
def grains(d: float, count: int, lo: float, hi: float, skew: float = 0.0) -> np.ndarray:
    out = np.zeros(int(d * SR))
    for _ in range(count):
        at = dsp.rng.random() ** (1 + skew) * (d - 0.015)
        g = bp(noise(0.012), lo, hi) * perc(int(0.012 * SR), 0.0004, 0.002)
        place(out, g, at, 0.3 + dsp.rng.random())
    return out


def rustle(d: float, lo: float = 1200, hi: float = 7000) -> np.ndarray:
    n = int(d * SR)
    t = np.arange(n) / SR
    am = np.abs(lp(dsp.rng.standard_normal(n), 35)) * 4
    return bp(dsp.rng.standard_normal(n), lo, hi) * am * np.sin(np.pi * t / d)


def creak(d: float, f0: float, f1: float, rough: float = 1.0, body: tuple = ((620, 1.0, 9), (1350, 0.7, 12), (2400, 0.4, 14), (3900, 0.2, 16))) -> np.ndarray:
    """Stick-slip friction: an irregular click train exciting wooden resonances."""
    n = int(d * SR)
    t = np.arange(n) / SR
    f = f0 + (f1 - f0) * (0.5 - 0.5 * np.cos(np.pi * t / d)) + 0.25 * f0 * np.sin(2 * np.pi * 1.3 * t) * rough
    f *= 1 + 0.08 * rough * lp(dsp.rng.standard_normal(n), 25) * 20
    ph = np.cumsum(np.maximum(f, 1) / SR)
    clicks = np.diff(np.floor(ph), prepend=0) * (0.6 + 0.4 * dsp.rng.random(n))
    x = sum(g * reson(clicks, ff, q) for ff, g, q in body)
    return x * np.sin(np.pi * np.clip(t / d, 0, 1)) ** 0.6


def thump(d: float = 0.35, f: float = 200, decay: float = 0.05) -> np.ndarray:
    n = int(d * SR)
    return lp(noise(d), f) * perc(n, 0.002, decay) * 2.5


def knock_one(f: float = 190, vel: float = 1.0) -> np.ndarray:
    d = 0.25
    n = int(d * SR)
    ex = noise(d) * perc(n, 0.0005, 0.004)
    body = reson(ex, f, 6) * 1.6 + reson(ex, f * 2.3, 9) * 0.8 + reson(ex, f * 4.1, 12) * 0.3
    return (body + bp(ex, 1500, 5000) * 0.25) * vel


def shoe(kind: str) -> np.ndarray:
    d = 0.24
    n = int(d * SR)
    heel = lp(noise(d), 260) * perc(n, 0.003, 0.03)
    if kind == "wood":
        ex = noise(d) * perc(n, 0.0005, 0.006)
        knock = reson(ex, 160 + 30 * dsp.rng.random(), 7) * 0.9 + reson(ex, 420, 9) * 0.35
        return heel * 0.9 + knock + bp(noise(d), 1500, 5000) * perc(n, 0.0005, 0.004) * 0.15
    if kind == "tile":
        click = bp(noise(d), 1800, 7000) * perc(n, 0.0003, 0.006) * 0.7
        ring = reson(noise(d) * perc(n, 0.0004, 0.003), 2300 + 400 * dsp.rng.random(), 25) * 0.25
        return heel * 0.7 + click + ring
    if kind == "carpet":
        return lp(noise(d), 180) * perc(n, 0.006, 0.04) * 1.2 + bp(noise(d), 600, 2000) * perc(n, 0.004, 0.02) * 0.06
    # studio: a dry stage floor
    ex = noise(d) * perc(n, 0.0005, 0.005)
    return heel + reson(ex, 120, 5) * 0.6 + bp(noise(d), 1200, 4000) * perc(n, 0.0005, 0.003) * 0.12


def crowd(d: float, voices: int, make: Callable[[int], np.ndarray], spread: float = 0.9) -> np.ndarray:
    out = np.zeros((2, int(d * SR) + SR))
    for v in range(voices):
        x = make(v)
        place(out, pan(x, dsp.rng.uniform(-spread, spread)), dsp.rng.uniform(0, 0.12), dsp.rng.uniform(0.5, 1.0))
    return dsp.reverb(out[:, : int(d * SR)], "hall", 0.35)


# =============================================================================
# the effects
# =============================================================================
def s_pop() -> np.ndarray:
    d = 0.14
    x = sweep(300, 1250, d) * perc(int(d * SR), 0.002, 0.045)
    return x + bp(noise(d), 2000, 7000) * perc(int(d * SR), 0.0003, 0.002) * 0.3


def s_pop_soft() -> np.ndarray:
    d = 0.12
    return lp(sweep(260, 700, d), 2500) * perc(int(d * SR), 0.003, 0.035)


def s_ding() -> np.ndarray:
    x = dsp.bell(1568.0, 1.6) + 0.5 * dsp.bell(2349.3, 1.6)
    return dsp.reverb(x, "room", 0.2)


def s_ding_dong() -> np.ndarray:
    def chime(f: float) -> np.ndarray:
        t = ta(1.8)
        n = len(t)
        return (np.sin(2 * np.pi * f * t) * perc(n, 0.002, 0.9) + 0.3 * np.sin(2 * np.pi * f * 2 * t) * perc(n, 0.002, 0.4)
                + 0.12 * np.sin(2 * np.pi * f * 3.98 * t) * perc(n, 0.001, 0.12))
    out = np.zeros(int(2.6 * SR))
    place(out, chime(hz("E5")), 0.0)
    place(out, chime(hz("C5")), 0.62)
    return dsp.reverb(out, "room", 0.3)


def s_notify() -> np.ndarray:
    out = np.zeros(int(0.9 * SR))
    place(out, dsp.marimba(hz("A5"), 0.4) + 0.3 * dsp.glock(hz("A6"), 0.6, 0.4), 0.0)
    place(out, dsp.marimba(hz("E6"), 0.5) + 0.3 * dsp.glock(hz("E7"), 0.6, 0.5), 0.11)
    return dsp.reverb(out, "small", 0.25)


def s_msg() -> np.ndarray:
    d = 0.18
    n = int(d * SR)
    t = ta(d)
    body = np.sin(2 * np.pi * np.cumsum(1250 * np.exp(-t / 0.03) + 600) / SR) * perc(n, 0.001, 0.03)
    return body + 0.4 * np.sin(2 * np.pi * 2600 * t) * perc(n, 0.0005, 0.01)


def s_vibrate() -> np.ndarray:
    d = 1.3
    t = ta(d)
    gate = lp(((t % 0.65) < 0.4).astype(float), 40)
    buzz = np.sign(np.sin(2 * np.pi * 168 * t)) * 0.5 + np.sin(2 * np.pi * 336 * t) * 0.3
    rattle = bp(noise(d), 900, 3000) * (0.5 + 0.5 * np.sin(2 * np.pi * 168 * t)) * 0.4
    return lp(buzz + rattle, 2500) * gate


def whoosh(d: float = 0.6, lo: float = 350, bands: int = 5) -> np.ndarray:
    t = ta(d)
    centre = 0.45 * d
    out = np.zeros(len(t))
    f = lo
    for k in range(bands):
        band = bp(noise(d), f * 0.7, f * 1.4)
        peak = centre + (k - 2) * 0.03
        out += band * np.exp(-(((t - peak) / (0.16 * d + k * 0.01)) ** 2)) * (1 - k * 0.12)
        f *= 2
    return out


def s_whoosh() -> np.ndarray:
    x = whoosh(0.6)
    k = np.linspace(-1, 1, len(x))
    return np.stack([x * (1 - 0.35 * k), x * (1 + 0.35 * k)])


def s_swoosh() -> np.ndarray:
    return whoosh(0.34, 700, 4)


def s_hit() -> np.ndarray:
    d = 0.7
    n = int(d * SR)
    x = dsp.kick(1.0, 130, 38, d) * 1.2 + thump(d, 260, 0.06) * 0.6 + bp(noise(d), 1200, 6000) * perc(n, 0.001, 0.03) * 0.5
    return dsp.reverb(np.tanh(x * 1.3), "room", 0.25)


def s_boom() -> np.ndarray:
    d = 1.8
    t = ta(d)
    n = len(t)
    f = 32 + 70 * np.exp(-t / 0.09)
    sub = np.sin(2 * np.pi * np.cumsum(f) / SR) * perc(n, 0.002, 0.55)
    knock = lp(noise(d), 400) * perc(n, 0.001, 0.02) * 0.8
    x = np.tanh((sub + knock) * 2.2) * 0.8
    return dsp.reverb(x, "hall", 0.15)


def scratch_from(src: np.ndarray) -> np.ndarray:
    """DJ scratch: scrub the source back and forth under the 'needle', then stop."""
    d = 0.62
    t = ta(d)
    mono = src.mean(axis=0) if src.ndim == 2 else src
    if len(mono) < int(0.7 * SR):
        mono = np.concatenate([np.zeros(int(0.7 * SR) - len(mono)), mono])
    mono = mono[-int(0.7 * SR) :]
    pos = 0.6 + 0.085 * np.sin(2 * np.pi * 6.5 * t) * (1 - t / d) - 0.25 * (t / d) ** 2
    idx = np.clip(pos * SR, 0, len(mono) - 2)
    i0 = idx.astype(int)
    fr = idx - i0
    y = mono[i0] * (1 - fr) + mono[i0 + 1] * fr
    speed = np.abs(np.gradient(pos) * SR)
    friction = bp(noise(d), 800, 5000) * np.clip(speed / 4, 0, 1) * 0.25
    return (y * 1.4 + friction + grains(d, 25, 1500, 6000) * 0.3) * perc(len(t), 0.004, 0.35)


def s_record_scratch() -> np.ndarray:
    # no music under it: scratch a made-up chord
    src = sum(dsp.epiano(hz(nm), 0.8, 0.8) for nm in ("C4", "E4", "G4")) + dsp.kick(1.0, 140, 45, 0.8) * 0.5
    return scratch_from(src)


def s_sad_trombone() -> np.ndarray:
    notes = [(293.66, 0.42), (277.18, 0.42), (261.63, 0.42), (246.94, 1.5)]
    out = np.zeros(int(2.9 * SR))
    at = 0.0
    for i, (f, d) in enumerate(notes):
        t = ta(d)
        ff = f * (1 + (0.025 if i == 3 else 0.0) * np.sin(2 * np.pi * 5.2 * t) * np.clip((t - 0.25) / 0.3, 0, 1))
        ph = 2 * np.pi * np.cumsum(ff) / SR
        bright = 0.35 + 0.5 * np.clip(t / 0.12, 0, 1)
        x = sum((bright ** (k - 1)) / k * np.sin(k * ph) for k in range(1, 14))
        place(out, x * perc(len(t), 0.03, d * 0.9), at)
        at += d - 0.02
    return dsp.reverb(lp(out, 2600), "room", 0.2)


def s_boing() -> np.ndarray:
    d = 0.75
    t = ta(d)
    f = 190 * (1 + 0.55 * np.exp(-5 * t) * np.sin(2 * np.pi * 11 * t)) * (1 + 0.6 * t)
    ph = 2 * np.pi * np.cumsum(f) / SR
    return (np.sin(ph) + 0.35 * np.sin(2 * ph)) * perc(len(t), 0.004, 0.35)


def s_slip() -> np.ndarray:
    d = 0.42
    t = ta(d)
    f = 380 * (2100 / 380) ** ((t / d) ** 0.7)
    ph = 2 * np.pi * np.cumsum(f) / SR
    whistle = (np.sin(ph) + 0.06 * np.sin(2 * ph)) * np.clip(t / 0.02, 0, 1) * np.clip((d - t) / 0.08, 0, 1)
    squeak = creak(0.18, 900, 1300, 0.3, ((1900, 1.0, 20), (3800, 0.4, 25)))
    return mixa(whistle * 0.6, squeak * 0.5, whoosh(0.4, 500, 4) * 0.4)


def s_thud() -> np.ndarray:
    d = 0.6
    n = int(d * SR)
    body = sweep(140, 45, d) * perc(n, 0.002, 0.14)
    x = mixa(body + thump(d, 220, 0.09) * 0.7, rustle(0.3, 400, 3000) * 0.15)
    return dsp.reverb(x, "room", 0.2)


def s_door_open() -> np.ndarray:
    latch = knock_one(1300, 0.4)[: int(0.08 * SR)]
    c = creak(0.9, 45, 110, 1.0)
    return dsp.reverb(mixa(latch, np.concatenate([np.zeros(int(0.06 * SR)), c * 0.6])), "room", 0.2)


def s_door_close() -> np.ndarray:
    d = 0.6
    n = int(d * SR)
    slam = thump(d, 160, 0.07) * 1.2
    latch = np.concatenate([np.zeros(int(0.012 * SR)), knock_one(1500, 0.5)[: int(0.06 * SR)]])
    rattle = bp(noise(d), 700, 2500) * perc(n, 0.004, 0.06) * 0.35
    return dsp.reverb(mixa(slam + rattle, latch), "room", 0.3)


def s_door_knock() -> np.ndarray:
    out = np.zeros(int(0.9 * SR))
    for k, at in enumerate([0.0, 0.17, 0.34]):
        place(out, knock_one(185 + 10 * k, 1.0 if k != 1 else 0.85), at)
    return dsp.reverb(out, "small", 0.3)


def s_box_open() -> np.ndarray:
    d = 0.65
    n = int(d * SR)
    t = np.arange(n) / SR
    am = (np.abs(lp(dsp.rng.standard_normal(n), 120)) * 6) * np.clip(t / 0.03, 0, 1) * np.clip((d - 0.1 - t) / 0.05, 0, 1)
    rip = mixa(bp(dsp.rng.standard_normal(n), 900, 6000) * am, grains(d - 0.1, 60, 1500, 7000) * 0.4)
    flap = np.concatenate([np.zeros(int(0.55 * SR)), thump(0.3, 500, 0.03) * 0.5 + bp(noise(0.3), 400, 1800) * perc(int(0.3 * SR), 0.002, 0.03) * 0.4])
    return mixa(rip * 0.7, flap)


def s_jar_pop() -> np.ndarray:
    d = 0.3
    n = int(d * SR)
    t = ta(d)
    pop = np.sin(2 * np.pi * np.cumsum(1100 * np.exp(-t / 0.02) + 260) / SR) * perc(n, 0.001, 0.04)
    air = bp(noise(d), 1500, 6000) * perc(n, 0.001, 0.05) * 0.3
    return pop + air + bp(noise(d), 3000, 9000) * perc(n, 0.0002, 0.002) * 0.4


def s_zip() -> np.ndarray:
    d = 0.55
    n = int(d * SR)
    t = np.arange(n) / SR
    rate = 70 + 160 * (t / d)
    ph = np.cumsum(rate / SR)
    clicks = np.diff(np.floor(ph), prepend=0) * (0.5 + 0.5 * dsp.rng.random(n))
    x = reson(clicks, 3200, 6) + 0.5 * reson(clicks, 5500, 8) + bp(dsp.rng.standard_normal(n), 2500, 8000) * 0.04
    return x * np.sin(np.pi * t / d) ** 0.4


def s_seal_pop() -> np.ndarray:
    d = 0.35
    n = int(d * SR)
    t = np.arange(n) / SR
    suck = np.sin(2 * np.pi * np.cumsum(260 * np.exp(-t / 0.05) + 70) / SR) * perc(n, 0.002, 0.05)
    air = bp(dsp.rng.standard_normal(n), 300, 2500) * perc(n, 0.01, 0.08) * 0.4
    return suck + air


def s_door_thump() -> np.ndarray:
    d = 0.4
    n = int(d * SR)
    return lp(noise(d), 180) * perc(n, 0.003, 0.06) * 1.6 + bp(noise(d), 400, 1200) * perc(n, 0.002, 0.02) * 0.3


def tick(hi: bool = True) -> np.ndarray:
    d = 0.09
    n = int(d * SR)
    ex = noise(d) * perc(n, 0.0002, 0.0015)
    f = 2600 if hi else 2100
    return reson(ex, f, 18) * 0.8 + reson(ex, f * 1.9, 22) * 0.3 + bp(ex, 3000, 9000) * 0.3


def s_clock_tick() -> np.ndarray:
    return dsp.reverb(tick(True), "small", 0.2)


def s_clock_ticking() -> np.ndarray:
    out = np.zeros(int(1.6 * SR))
    for k in range(3):
        place(out, tick(k % 2 == 0), k * 0.5)
    return dsp.reverb(out, "small", 0.2)


def s_clock_ding() -> np.ndarray:
    d = 2.6
    t = ta(d)
    n = len(t)
    f = 523.25
    x = sum(g * np.sin(2 * np.pi * f * r * t) * perc(n, 0.001, dd) for r, g, dd in [(1, 1.0, 1.4), (2.0, 0.5, 0.9), (2.76, 0.45, 0.5), (5.4, 0.2, 0.2), (0.5, 0.3, 1.8)])
    x += bp(noise(d), 2000, 8000) * perc(n, 0.0003, 0.003) * 0.5
    return dsp.reverb(x, "hall", 0.25)


def s_heartbeat() -> np.ndarray:
    def beat(v: float) -> np.ndarray:
        d = 0.25
        t = ta(d)
        return np.sin(2 * np.pi * np.cumsum(58 + 30 * np.exp(-t / 0.02)) / SR) * perc(len(t), 0.004, 0.06) * v + lp(noise(d), 120) * perc(len(t), 0.003, 0.03) * 0.5 * v
    out = np.zeros(int(1.6 * SR))
    for k in range(2):
        place(out, beat(1.0), k * 0.8)
        place(out, beat(0.7), k * 0.8 + 0.2)
    return out


def s_gulp() -> np.ndarray:
    d = 0.32
    n = int(d * SR)
    t = np.arange(n) / SR
    tone_ = np.sin(2 * np.pi * np.cumsum(420 * np.exp(-t / 0.07) + 130) / SR) * perc(n, 0.004, 0.05)
    click = bp(noise(d), 1500, 4000) * perc(n, 0.0005, 0.004) * 0.4
    return tone_ * 0.7 + click


def s_sparkle() -> np.ndarray:
    d = 1.1
    out = np.zeros(int(d * SR))
    for k, nm in enumerate(["C6", "E6", "G6", "C7", "E7"]):
        place(out, dsp.glock(hz(nm), 0.6, 0.7), k * 0.045)
    for _ in range(22):
        f = 5000 + dsp.rng.random() * 4500
        place(out, np.sin(2 * np.pi * f * ta(0.06)) * perc(int(0.06 * SR), 0.001, 0.015), dsp.rng.random() * (d - 0.2), 0.35)
    return dsp.reverb(out, "plate", 0.3)


def s_crash_zoom() -> np.ndarray:
    d = 0.42
    t = ta(d)
    rise = bp(noise(d), 800, 7000) * (t / d) ** 2.5 + 0.3 * sweep(250, 1800, d) * (t / d) ** 2
    out = np.zeros(int(0.8 * SR))
    place(out, rise, 0.0)
    place(out, dsp.kick(0.8, 160, 60, 0.3) + bp(noise(0.3), 2000, 8000) * perc(int(0.3 * SR), 0.001, 0.02) * 0.5, d - 0.01)
    return out


def s_tape_stop() -> np.ndarray:
    src = np.zeros((2, int(1.0 * SR)))
    for nm in ("C3", "G3", "C4", "E4"):
        place(src, dsp.epiano(hz(nm), 1.0, 0.8), 0.0, 0.5)
    import music  # local import: music depends on dsp only

    return music.tape_stop(src, 0.7)


def s_rumble() -> np.ndarray:
    d = 1.6
    n = int(d * SR)
    brown = np.cumsum(dsp.rng.standard_normal(n))
    brown = lp(hp(brown, 20), 300)
    brown /= np.abs(brown).max() + 1e-9
    t = ta(d)
    bumps = np.abs(np.sin(np.pi * np.cumsum(8.5 + 1.5 * np.sin(2 * np.pi * 0.23 * t)) / SR)) ** 3
    x = brown * (0.35 + 0.65 * bumps) + grains(d, int(d * 60), 1800, 7000) * 0.25
    return dsp.fade(x, 0.2, 0.3)


def s_typing() -> np.ndarray:
    d = 1.5
    out = np.zeros(int(d * SR))
    at = 0.02
    while at < d - 0.1:
        n = int(0.05 * SR)
        ex = noise(0.05) * perc(n, 0.0003, 0.003)
        key = reson(ex, 1800 + 900 * dsp.rng.random(), 10) * 0.6 + bp(ex, 3000, 9000) * 0.4 + lp(noise(0.05), 300) * perc(n, 0.001, 0.008) * 0.6
        place(out, key, at, 0.6 + 0.4 * dsp.rng.random())
        at += dsp.rng.choice([0.07, 0.09, 0.11, 0.13, 0.25]) * (0.8 + 0.4 * dsp.rng.random())
    return out


def s_chair_squeak() -> np.ndarray:
    return creak(0.38, 260, 420, 0.6, ((900, 1.0, 14), (1900, 0.6, 18), (3100, 0.3, 20)))


def s_cloth() -> np.ndarray:
    return lp(rustle(0.5, 400, 4000), 3000) * 0.8


def s_grab() -> np.ndarray:
    x = lp(rustle(0.16, 500, 5000), 4000) * 0.6
    tk = knock_one(900, 0.25)[: int(0.06 * SR)]
    return mixa(x, np.concatenate([np.zeros(int(0.07 * SR)), tk]))


def s_land() -> np.ndarray:
    d = 0.4
    return mixa(thump(d, 220, 0.06), shoe("wood") * 0.5, rustle(0.25, 600, 4000) * 0.2)


def step(kind: str) -> Callable[[], np.ndarray]:
    return lambda: shoe(kind)


def s_cheer() -> np.ndarray:
    d = 2.6

    def voice(_: int) -> np.ndarray:
        dd = dsp.rng.uniform(1.4, 2.3)
        n = int(dd * SR)
        t = np.arange(n) / SR
        f = dsp.rng.uniform(150, 330) * (1 + 0.25 * np.sin(np.pi * t / dd)) * (1 + 0.01 * np.sin(2 * np.pi * 5.5 * t))
        x = dsp.vocal_glide(f, "u", "o", 0.25)
        return x * np.clip(t / 0.15, 0, 1) * np.clip((dd - t) / 0.5, 0, 1) * 0.5

    out = crowd(d, 16, voice)
    claps = np.zeros(int(d * SR))
    for _ in range(90):
        place(claps, dsp.clap(1.0), dsp.rng.random() ** 0.8 * (d - 0.3), dsp.rng.uniform(0.2, 0.6))
    place(out, dsp.reverb(claps, "hall", 0.3), 0.0, 0.6)
    for _ in range(2):
        f = dsp.rng.uniform(1800, 2600)
        w = dsp.whistle(f, 0.7) * np.linspace(1, 0.7, int(0.7 * SR))
        place(out, pan(w, dsp.rng.uniform(-0.6, 0.6)), dsp.rng.uniform(0.2, 1.0), 0.12)
    return out


def s_aww() -> np.ndarray:
    d = 1.8

    def voice(_: int) -> np.ndarray:
        dd = dsp.rng.uniform(1.1, 1.6)
        n = int(dd * SR)
        t = np.arange(n) / SR
        f = dsp.rng.uniform(150, 300) * (1.15 - 0.35 * (t / dd) ** 1.2)
        x = dsp.vocal_glide(f, "a", "o", 0.3)
        return x * np.clip(t / 0.12, 0, 1) * np.clip((dd - t) / 0.4, 0, 1) * 0.5

    return crowd(d, 14, voice)


def s_laugh() -> np.ndarray:
    d = 2.3

    def voice(_: int) -> np.ndarray:
        dd = dsp.rng.uniform(1.4, 2.1)
        n = int(dd * SR)
        t = np.arange(n) / SR
        rate = dsp.rng.uniform(4.2, 6.0)
        f = dsp.rng.uniform(140, 320) * (1.1 - 0.2 * t / dd)
        gate = np.maximum(0, np.sin(2 * np.pi * rate * t)) ** 1.5
        vowel = dsp.vocal(f, dsp.rng.choice(["a", "e"]), 0.45)
        h = bp(dsp.rng.standard_normal(n), 800, 4000) * np.maximum(0, np.sin(2 * np.pi * rate * t + 0.6)) ** 6 * 0.15
        return (vowel * gate + h) * np.clip((dd - t) / 0.6, 0, 1) * np.exp(-t / (dd * 1.2)) * 0.6

    return crowd(d, 12, voice)


def s_bell() -> np.ndarray:
    out = np.zeros(int(3.4 * SR))
    for k, nm in enumerate(["E5", "C5", "D5", "G4"]):
        place(out, mixa(dsp.bell(hz(nm), 1.4), 0.2 * dsp.glock(hz(nm) * 2, 0.6, 0.8)), k * 0.55)
    return dsp.reverb(out, "hall", 0.3)


def s_cash() -> np.ndarray:
    out = np.zeros(int(1.4 * SR))
    drawer = bp(noise(0.25), 500, 3000) * perc(int(0.25 * SR), 0.03, 0.08) * 0.4 + thump(0.25, 300, 0.03) * 0.3
    place(out, drawer, 0.0)
    place(out, mixa(dsp.bell(2637, 1.0), 0.6 * dsp.bell(3520, 0.8)), 0.18)
    for _ in range(9):
        f = dsp.rng.uniform(2600, 4800)
        tt = ta(0.3)
        c = sum(np.sin(2 * np.pi * f * r * tt) * np.exp(-tt / (0.07 / r)) for r in (1, 2.32, 4.1))
        place(out, c, 0.22 + dsp.rng.random() * 0.4, dsp.rng.uniform(0.1, 0.3))
    return dsp.reverb(out, "small", 0.2)


def s_camera() -> np.ndarray:
    d = 0.35
    out = np.zeros(int(d * SR))
    for at, f in [(0.0, 2400), (0.085, 1900)]:
        n = int(0.06 * SR)
        ex = noise(0.06) * perc(n, 0.0002, 0.002)
        place(out, reson(ex, f, 12) * 0.8 + bp(ex, 3000, 9000) * 0.5 + lp(noise(0.06), 400) * perc(n, 0.001, 0.008), at)
    whirr = bp(noise(0.12), 1500, 4000) * np.sin(np.pi * np.arange(int(0.12 * SR)) / int(0.12 * SR)) * 0.08
    place(out, whirr, 0.15)
    return out


def s_wind() -> np.ndarray:
    d = 2.4
    n = int(d * SR)
    t = np.arange(n) / SR
    x = lp(noise(d), 900) * 0.6
    fc = 500 + 380 * np.sin(np.pi * t / d) + 60 * np.sin(2 * np.pi * 0.7 * t)
    howl = np.zeros(n)
    blk = int(0.05 * SR)
    src = dsp.rng.standard_normal(n)
    for i in range(0, n, blk):
        seg = src[max(0, i - 2000) : i + blk]
        y = reson(seg, fc[i], 14)
        howl[i : i + blk] = y[-blk:][: len(howl[i : i + blk])]
    env = np.sin(np.pi * t / d) ** 1.4
    return (x + howl * 0.5) * env


def s_crow() -> np.ndarray:
    out = np.zeros(int(1.4 * SR))
    for k, at in enumerate([0.0, 0.55]):
        dd = 0.34 if k == 0 else 0.3
        n = int(dd * SR)
        t = np.arange(n) / SR
        f = (620 + 120 * np.sin(np.pi * t / dd)) * (1 + 0.04 * dsp.rng.standard_normal(n).cumsum() / np.sqrt(n))
        src = lp(dsp.saw(f), 5000) * (1 + 0.6 * np.sign(np.sin(2 * np.pi * f / 2 * t))) + 0.4 * dsp.rng.standard_normal(n)
        x = reson(src, 1400, 4) + 0.6 * reson(src, 2300, 5)
        place(out, np.tanh(x * 0.8) * perc(n, 0.02, dd * 0.6), at)
    return dsp.reverb(out, "hall", 0.35)


def s_spotlight() -> np.ndarray:
    d = 1.0
    n = int(d * SR)
    t = np.arange(n) / SR
    clunk = thump(d, 300, 0.05)
    ex = noise(d) * perc(n, 0.0004, 0.004)
    ring = reson(ex, 1250, 30) * 0.4 + reson(ex, 2300, 35) * 0.2
    hum = (np.sin(2 * np.pi * 120 * t) + 0.3 * np.sin(2 * np.pi * 240 * t)) * 0.05 * np.clip(t / 0.05, 0, 1) * np.exp(-t / 0.6)
    return dsp.reverb(clunk + ring + hum, "hall", 0.2)


def s_dramatic() -> np.ndarray:
    out = np.zeros((2, int(2.6 * SR)))
    place(out, pan(dsp.brass(hz("D3"), 0.18, 1.0, 0.8) + dsp.brass(hz("D2"), 0.18, 1.0, 0.8), 0), 0.0, 0.6)
    place(out, pan(dsp.timpani(hz("D2"), 0.9, 0.6), 0), 0.0, 0.8)
    chord = np.zeros((2, int(1.9 * SR)))
    for k, nm in enumerate(["D2", "D3", "F3", "G#3", "D4"]):
        place(chord, pan(dsp.brass(hz(nm), 1.8, 1.0, 0.9), -0.5 + 0.25 * k), 0.0, 0.35)
    place(out, chord, 0.36)
    place(out, pan(dsp.timpani(hz("D2"), 1.0, 2.0), 0), 0.36, 1.0)
    place(out, dsp.cymbal(2.0, 1.0), 0.36, 0.6)
    return dsp.reverb(out, "hall", 0.3)


EFFECTS: dict[str, Callable[[], np.ndarray]] = {
    "pop": s_pop,
    "pop-soft": s_pop_soft,
    "ding": s_ding,
    "ding-dong": s_ding_dong,
    "notify": s_notify,
    "msg": s_msg,
    "vibrate": s_vibrate,
    "whoosh": s_whoosh,
    "swoosh": s_swoosh,
    "hit": s_hit,
    "boom": s_boom,
    "record-scratch": s_record_scratch,
    "sad-trombone": s_sad_trombone,
    "boing": s_boing,
    "slip": s_slip,
    "thud": s_thud,
    "door-open": s_door_open,
    "door-close": s_door_close,
    "door-knock": s_door_knock,
    "box-open": s_box_open,
    "jar-pop": s_jar_pop,
    "zip": s_zip,
    "seal-pop": s_seal_pop,
    "door-thump": s_door_thump,
    "clock-tick": s_clock_tick,
    "clock-ticking": s_clock_ticking,
    "clock-ding": s_clock_ding,
    "heartbeat": s_heartbeat,
    "gulp": s_gulp,
    "sparkle": s_sparkle,
    "crash-zoom": s_crash_zoom,
    "tape-stop": s_tape_stop,
    "rumble": s_rumble,
    "typing": s_typing,
    "chair-squeak": s_chair_squeak,
    "cloth": s_cloth,
    "grab": s_grab,
    "land": s_land,
    "step": step("wood"),
    "step-wood": step("wood"),
    "step-tile": step("tile"),
    "step-carpet": step("carpet"),
    "step-studio": step("studio"),
    "cheer": s_cheer,
    "aww": s_aww,
    "laugh": s_laugh,
    "bell": s_bell,
    "cash": s_cash,
    "camera": s_camera,
    "wind": s_wind,
    "crow": s_crow,
    "spotlight": s_spotlight,
    "dramatic": s_dramatic,
}

# relative level (dB) after levelling: quiet Foley sits under dialogue, stingers sit level with it
LEVEL: dict[str, float] = {
    "step": -9, "step-wood": -9, "step-tile": -9, "step-carpet": -11, "step-studio": -9,
    "cloth": -9, "grab": -8, "chair-squeak": -9, "typing": -8, "land": -5, "thud": -3,
    "door-open": -5, "door-close": -3, "seal-pop": -6, "door-thump": -5, "zip": -6, "box-open": -5,
    "clock-tick": -5, "clock-ticking": -5, "heartbeat": -3, "gulp": -4, "wind": -6, "rumble": -4,
    "pop": -4, "pop-soft": -7, "msg": -4, "notify": -3, "swoosh": -7, "whoosh": -5,
    "cheer": -4, "aww": -4, "laugh": -4, "camera": -4, "cash": -3,
}

_CACHE: dict[tuple[str, int], np.ndarray] = {}


def level(x: np.ndarray, name: str) -> np.ndarray:
    st = pan(x, 0) / np.sqrt(2) if x.ndim == 1 else x
    st = dsp.fade(st, 0.001, 0.01)
    lv = dsp.short_term_max(st)
    st = st * dsp.db(REF_DB - lv + LEVEL.get(name, 0.0))
    pk = np.abs(st).max()
    if pk > dsp.db(-1.0):
        st = st / pk * dsp.db(-1.0)
    return st


def get(name: str, variant: int = 0, custom: np.ndarray | None = None) -> np.ndarray:
    """A levelled stereo clip for `name`; `custom` replaces the synthesized source (scratches)."""
    if custom is not None:
        return level(custom, name)
    key = (name, variant)
    if key not in _CACHE:
        dsp.seed(zlib.crc32(f"{name}#{variant}".encode()))
        _CACHE[key] = level(EFFECTS[name](), name)
    return _CACHE[key]


def all_names() -> list[str]:
    return sorted(EFFECTS)


if __name__ == "__main__":
    # preview: python sfx.py out_dir  -> one wav per effect
    import sys
    from pathlib import Path

    import soundfile as sf

    out = Path(sys.argv[1] if len(sys.argv) > 1 else "out/sfx")
    out.mkdir(parents=True, exist_ok=True)
    bad = 0
    for nm in all_names():
        try:
            x = get(nm)
        except Exception as e:  # report every broken effect at once
            bad += 1
            print(f"{nm:16s} ERROR {type(e).__name__}: {e}")
            continue
        sf.write(out / f"{nm}.wav", x.T.astype(np.float32), SR, subtype="PCM_16")
        print(f"{nm:16s} {x.shape[1] / SR:5.2f}s  peak {20 * np.log10(np.abs(x).max() + 1e-9):6.1f} dB")
    sys.exit(1 if bad else 0)
