"""Background music for reels, composed on the fly (original, royalty-free).

Each style renders one *segment* (from a start or a resume cue to the next
stop/end) as three stereo layers:

  main   the full arrangement
  bed    a sparse version (pads + bass) for `drop`
  tense  a tension texture in the same key for `tense`

plus a `stab` for `hit` cues and an `ending` stinger for the `end` cue.
Melodies come from a small seeded composer (motif-based, chord tones on
strong beats, stepwise motion elsewhere), so the same seed always gives the
same tune and a different seed gives a new one in the same style.
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Callable

import numpy as np

import dsp
from dsp import SR, hz, mhz, midi, pan, place

LAYERS = ("main", "bed", "tense")


class Seg:
    """A segment being rendered: three stereo layers on a bar grid starting at 0."""

    def __init__(self, length: float, bpm: float, seed: int, need: set[str]):
        self.L = length
        self.bpm = bpm
        self.beat = 60.0 / bpm
        self.bar = self.beat * 4
        self.bars = int(math.ceil(length / self.bar)) + 1
        self.n = int((length + 4.0) * SR)
        self.need = need | {"main"}
        self.layers = {k: np.zeros((2, self.n)) for k in LAYERS if k in self.need}
        self.rng = np.random.default_rng(seed)
        dsp.seed(seed)

    def t(self, bar: float, beat: float = 0.0) -> float:
        return bar * self.bar + beat * self.beat

    def has(self, layer: str) -> bool:
        return layer in self.layers

    def add(self, layer: str, sig: np.ndarray, at: float, gain: float = 1.0, p: float = 0.0) -> None:
        if layer not in self.layers or at > self.L + 0.5:
            return
        place(self.layers[layer], pan(sig, p) if sig.ndim == 1 else sig, at, gain)

    def both(self, layers: tuple[str, ...], sig: np.ndarray, at: float, gain: float = 1.0, p: float = 0.0) -> None:
        st = pan(sig, p) if sig.ndim == 1 else sig
        for k in layers:
            self.add(k, st, at, gain)


# =============================================================================
# a tiny composer
# =============================================================================
def chord_pcs(names: list[str]) -> set[int]:
    return {midi(n) % 12 for n in names}


def compose(seg: Seg, prog: list[list[str]], scale: list[int], motifs: list[list[tuple[float, float]]], lo: str, hi: str, bars: int, chords_per_bar: int = 1) -> list[tuple[int, float, float, int]]:
    """Notes (bar, beat, dur_beats, midi) for `bars` bars, in 4-bar phrases A B A' C."""
    r = seg.rng
    mlo, mhi = midi(lo), midi(hi)
    pool = [m for m in range(mlo, mhi + 1) if m % 12 in scale]
    shape = [0, 1, 0, 2]
    pick = [int(r.integers(len(motifs))) for _ in range(3)]
    if len(motifs) > 1:
        while pick[1] == pick[0]:
            pick[1] = int(r.integers(len(motifs)))

    def chord_at(bar: int, beat: float) -> set[int]:
        k = (bar * chords_per_bar + int(beat * chords_per_bar / 4)) % len(prog)
        return chord_pcs(prog[k])

    def phrase(start_bar: int, cur: int, resolve: bool) -> tuple[list[tuple[int, float, float, int]], int]:
        notes = []
        direction = 1 if r.random() < 0.5 else -1
        for b in range(4):
            rhythm = motifs[pick[shape[b]]]
            for i, (pos, dur) in enumerate(rhythm):
                bar = start_bar + b
                ch = chord_at(bar, pos)
                strong = abs(pos - round(pos)) < 1e-6 and int(round(pos)) % 2 == 0
                last = resolve and b == 3 and i == len(rhythm) - 1
                if last:
                    tonic = scale[0]
                    cands = [m for m in pool if m % 12 == tonic] or pool
                    cur = min(cands, key=lambda m: abs(m - cur))
                elif strong:
                    cands = [m for m in pool if m % 12 in ch and abs(m - cur) <= 7] or pool
                    w = np.array([math.exp(-abs(m - cur) / 3.0) * (0.35 if m == cur else 1.0) for m in cands])
                    cur = cands[int(r.choice(len(cands), p=w / w.sum()))]
                else:
                    k = min(range(len(pool)), key=lambda j: abs(pool[j] - cur))
                    if r.random() < 0.3:
                        direction = -direction
                    k2 = k + direction
                    if k2 < 0 or k2 >= len(pool):
                        direction = -direction
                        k2 = k + direction
                    cur = pool[max(0, min(len(pool) - 1, k2))]
                notes.append((bar, pos, dur, cur))
        return notes, cur

    out: list[tuple[int, float, float, int]] = []
    cur = pool[len(pool) // 2]
    first: list[tuple[int, float, float, int]] = []
    b = 0
    while b < bars:
        if b % 8 == 0 and first:
            # repeat the first phrase (themes come back), last phrase resolves
            out += [(b + n[0] - first[0][0], n[1], n[2], n[3]) for n in first]
        else:
            notes, cur = phrase(b, cur, resolve=(b % 8 == 4))
            if b == 0:
                first = notes
            out += notes
        b += 4
    return [n for n in out if n[0] < bars]


def play(seg: Seg, layer: str, notes, inst: Callable, gain: float, p: float = 0.0, swing: float = 0.0, legato: float = 0.95, octave: int = 0) -> None:
    for bar, pos, dur, m in notes:
        sw = swing * seg.beat if abs(pos % 1 - 0.5) < 1e-6 else 0.0
        seg.add(layer, inst(mhz(m + 12 * octave), dur * seg.beat * legato), seg.t(bar, pos) + sw, gain, p)


# =============================================================================
# styles
# =============================================================================
@dataclass
class Style:
    bpm: float
    render: Callable[[Seg], None]
    stab: Callable[[], np.ndarray]
    ending: Callable[[], np.ndarray]


def stereo_chord(inst: Callable, names: list[str], d: float, vel: float, spread: float = 0.5, **kw) -> np.ndarray:
    n = int(d * SR) + int(0.05 * SR)
    out = np.zeros((2, n))
    for k, nm in enumerate(names):
        sig = inst(hz(nm), d, vel, **kw)
        place(out, sig if sig.ndim == 2 else pan(sig, -spread + 2 * spread * k / max(1, len(names) - 1)), k * 0.006)
    return out / max(1, len(names)) * 2


def hit_common(chord: list[str], low: str, brass_gain: float = 0.5) -> np.ndarray:
    out = np.zeros((2, int(2.4 * SR)))
    place(out, stereo_chord(dsp.brass, chord, 0.7, 1.0), 0.0, brass_gain)
    place(out, stereo_chord(dsp.strings, chord, 0.8, 1.0, a=0.01, r=0.5), 0.0, 0.5)
    place(out, dsp.timpani(hz(low), 1.0, 2.0), 0.0, 0.9)
    place(out, dsp.cymbal(2.0, 1.0), 0.0, 0.7)
    place(out, dsp.kick(1.0, 120, 40), 0.0, 0.8)
    return dsp.reverb(out, "hall", 0.2)


# ---------------------------------------------------------------- comedy-pizz
def comedy_pizz(s: Seg) -> None:
    prog = [["F3", "A3", "C4"], ["D3", "F3", "A3"], ["G3", "A#3", "D4"], ["E3", "G3", "A#3", "C4"]]
    roots = ["F2", "D2", "G2", "C2"]
    fifths = ["C3", "A2", "D3", "G2"]
    scale = [5, 7, 9, 10, 0, 2, 4]  # F major
    for b in range(s.bars):
        k = b % 4
        t = s.t(b)
        # pizz bass: 1 and 3, a pickup on 4-and every other bar
        s.both(("main", "bed"), dsp.pizz(hz(roots[k]), 1.0), t, 0.9, -0.1)
        s.both(("main", "bed"), dsp.pizz(hz(fifths[k]), 0.8), t + 2 * s.beat, 0.8, -0.1)
        if b % 2 == 1:
            s.add("main", dsp.pizz(hz(fifths[k]) * 2 ** (2 / 12), 0.6), t + 3.5 * s.beat, 0.6, -0.1)
        # offbeat pizz chords on 2 and 4
        for pos in (1, 3):
            for j, nm in enumerate(prog[k]):
                s.add("main", dsp.pizz(hz(nm) * 2, 0.5), t + pos * s.beat + j * 0.004, 0.32, 0.35)
        # woodblock on the off-beats, a soft shaker
        for e in range(8):
            if e % 2 == 1:
                s.add("main", dsp.woodblock(1250 if e % 4 == 1 else 980, 0.5), t + e * s.beat / 2, 0.22, 0.5)
        # bed: soft strings pad
        if s.has("bed"):
            s.add("bed", stereo_chord(dsp.strings, prog[k], s.bar + 0.3, 0.5, a=0.3, r=0.5), t, 0.35)
        # tense: tremolo strings, a low pedal ostinato
        if "tense" in s.need:
            s.add("tense", stereo_chord(dsp.strings, ["F3", "F#3", "C4"], s.bar + 0.2, 0.9, a=0.2, r=0.3, trem=0.8), t, 0.45)
            for e in range(8):
                s.add("tense", dsp.pizz(hz("F2"), 0.9), t + e * s.beat / 2, 0.55, -0.1)
    motifs = [
        [(0, 0.5), (0.5, 0.5), (1, 1), (2, 0.5), (2.5, 0.5), (3, 1)],
        [(0, 1), (1.5, 0.5), (2, 0.5), (2.5, 0.5), (3, 0.5)],
        [(0, 0.5), (1, 0.5), (1.5, 0.5), (2, 1.5)],
        [(0.5, 0.5), (1, 0.5), (1.5, 0.5), (2, 0.5), (3, 1)],
    ]
    mel = compose(s, prog, scale, motifs, "F3", "F4", s.bars)
    play(s, "main", [n for n in mel if (n[0] // 4) % 2 == 0], lambda f, d: dsp.bassoon(f, d, 1.0, stacc=True), 0.55, 0.15, legato=0.55)
    play(s, "main", [n for n in mel if (n[0] // 4) % 2 == 1], lambda f, d: dsp.clarinet(f, d), 0.42, -0.2, legato=0.6, octave=1)
    for b in range(0, s.bars, 4):
        s.add("main", dsp.glock(hz("C6"), 0.7), s.t(b), 0.12, 0.4)


def pizz_stab() -> np.ndarray:
    return hit_common(["F3", "A3", "C4", "F4"], "F2")


def pizz_end() -> np.ndarray:
    out = np.zeros((2, int(2.2 * SR)))
    place(out, pan(dsp.bassoon(hz("C4"), 0.16, 1.0, stacc=True), 0.1), 0.0, 0.7)
    place(out, pan(dsp.bassoon(hz("F3"), 0.9, 1.0), 0.1), 0.22, 0.7)
    for j, nm in enumerate(["F2", "C3", "F3", "A3", "C4"]):
        place(out, pan(dsp.pizz(hz(nm), 1.0), -0.3 + 0.15 * j), 0.22 + j * 0.01, 0.6)
    place(out, pan(dsp.glock(hz("F6"), 1.0), 0.4), 0.22, 0.25)
    place(out, dsp.cymbal(1.6, 0.6), 0.22, 0.5)
    return dsp.reverb(out, "room", 0.2)


# -------------------------------------------------------------- office-groove
def office_groove(s: Seg) -> None:
    prog = [["C4", "E4", "G4", "B4"], ["A3", "C4", "E4", "G4"], ["D4", "F4", "A4", "C5"], ["G3", "B3", "D4", "F4"]]
    roots = ["C2", "A1", "D2", "G1"]
    sw = 0.06
    for b in range(s.bars):
        k = b % 4
        t = s.t(b)
        for pos, dur, vel in [(0, 1.5, 0.9), (1.5, 0.45, 0.55), (3, 0.6, 0.6)]:
            at = t + pos * s.beat + (sw * s.beat if pos % 1 else 0)
            s.both(("main", "bed"), stereo_chord(dsp.epiano, prog[k], dur * s.beat, vel), at, 0.55)
        r = hz(roots[k])
        for pos, mul, dur in [(0, 1, 1.2), (1.5, 1, 0.4), (2, 1.5, 0.9), (3.5, 2, 0.4)]:
            s.both(("main", "bed"), dsp.round_bass(r * mul, dur * s.beat), t + pos * s.beat + (sw * s.beat if pos % 1 else 0), 0.75)
        if b >= 1 or s.bars <= 4:
            for pos in (0, 2) if b % 2 == 0 else (0, 2, 2.5):
                s.add("main", dsp.kick(0.9), t + pos * s.beat, 0.55)
            for pos in (1, 3):
                s.add("main", dsp.snare(0.7), t + pos * s.beat, 0.22, 0.1)
                s.add("main", dsp.clap(0.7), t + pos * s.beat + 0.004, 0.18, -0.1)
            for e in range(8):
                s.add("main", dsp.hat(0.9 if e % 2 == 0 else 0.6), t + e * s.beat / 2 + (sw * s.beat if e % 2 else 0), 0.14, 0.4)
        for e in range(16):
            s.add("main", dsp.shaker(0.5), t + e * s.beat / 4, 0.05, -0.45)
        if "tense" in s.need:
            for e in range(8):
                s.add("tense", dsp.synth_bass(hz("C2"), s.beat * 0.4, 1.0, 500), t + e * s.beat / 2, 0.55)
                s.add("tense", dsp.hat(1.0), t + e * s.beat / 2, 0.16, 0.3)
            s.add("tense", stereo_chord(dsp.pad, ["C4", "D4", "G4"], s.bar + 0.2, 0.6), t, 0.3)
    motifs = [[(0, 1), (1.5, 0.5), (2, 1.5)], [(0.5, 0.5), (1, 0.5), (1.5, 1.5), (3, 1)], [(0, 0.5), (0.5, 0.5), (1, 2)], [(2, 0.5), (2.5, 0.5), (3, 1)]]
    mel = compose(s, prog, [0, 2, 4, 5, 7, 9, 11], motifs, "E5", "E6", s.bars)
    # sparse: the melody plays in the second half of each 8 bars, leaving room for dialogue
    play(s, "main", [n for n in mel if n[0] % 8 >= 4], lambda f, d: dsp.glock(f, 0.8, 0.9), 0.16, 0.3, swing=sw)
    play(s, "main", [n for n in mel if n[0] % 8 >= 4], lambda f, d: dsp.epiano(f, d, 0.8), 0.22, -0.2, swing=sw)


def office_stab() -> np.ndarray:
    out = np.zeros((2, int(2.0 * SR)))
    place(out, stereo_chord(dsp.brass, ["C4", "E4", "G4", "B4"], 0.45, 1.0), 0, 0.45)
    place(out, dsp.kick(1.0), 0, 0.8)
    place(out, dsp.cymbal(1.5, 1.0), 0, 0.6)
    return dsp.reverb(out, "room", 0.2)


def office_end() -> np.ndarray:
    out = np.zeros((2, int(2.4 * SR)))
    for j, nm in enumerate(["C4", "E4", "G4", "B4", "D5", "G5"]):
        place(out, pan(dsp.epiano(hz(nm), 1.8, 0.8), -0.4 + 0.16 * j), j * 0.05, 0.35)
    place(out, dsp.round_bass(hz("C2"), 1.8), 0, 0.8)
    place(out, dsp.cymbal(2.0, 0.5, swell=False), 0, 0.3)
    return dsp.reverb(out, "plate", 0.25)


# --------------------------------------------------------------- tension-tick
def tension_tick(s: Seg) -> None:
    pedal = ["A1", "A1", "A#1", "A1"]
    for b in range(s.bars):
        t = s.t(b)
        lift = min(b // 4, 3)
        for q in range(4):
            s.both(("main", "bed", "tense"), dsp.woodblock(1350 if q % 2 == 0 else 1050, 0.8), t + q * s.beat, 0.3, 0.45 if q % 2 else -0.45)
        for e in range(8):
            s.both(("main", "tense"), dsp.synth_bass(hz(pedal[b % 4]), s.beat * 0.42, 1.0, 420 + 120 * lift), t + e * s.beat / 2, 0.5)
        s.add("main", dsp.kick(0.8, 90, 40), t, 0.45)
        s.add("main", dsp.kick(0.6, 90, 40), t + 0.6 * s.beat, 0.35)
        top = ["E4", "F4", "F#4", "G4"][lift]
        s.both(("main", "tense"), stereo_chord(dsp.strings, ["A3", "C4", top], s.bar + 0.2, 0.7, a=0.4, r=0.3, trem=0.6), t, 0.4)
        if s.has("bed"):
            s.add("bed", stereo_chord(dsp.pad, ["A2", "E3"], s.bar + 0.2, 0.5), t, 0.35)
        if b >= 4:
            for e in range(16):
                s.add("main", dsp.hat(0.7 if e % 4 else 1.0), t + e * s.beat / 4, 0.08, 0.35)
        if b % 4 == 3:
            s.both(("main", "tense"), dsp.riser(s.bar), t, 0.25)
        if "tense" in s.need:
            s.add("tense", stereo_chord(dsp.strings, ["A4", "A#4"], s.bar + 0.2, 0.6, a=0.2, r=0.2, trem=0.9), t, 0.3)


def tick_stab() -> np.ndarray:
    return hit_common(["A2", "E3", "A3", "C4"], "A1", 0.6)


def tick_end() -> np.ndarray:
    out = np.zeros((2, int(2.4 * SR)))
    place(out, dsp.timpani(hz("A1"), 1.0, 2.2), 0, 1.0)
    place(out, stereo_chord(dsp.brass, ["A2", "A3"], 0.9, 1.0), 0, 0.6)
    place(out, dsp.cymbal(2.0, 0.8), 0, 0.5)
    place(out, pan(dsp.woodblock(1350, 1.0), 0.4), 1.1, 0.35)
    return dsp.reverb(out, "hall", 0.25)


# ---------------------------------------------------------------- upbeat-pop
def upbeat_pop(s: Seg) -> None:
    prog = [["C4", "E4", "G4"], ["B3", "D4", "G4"], ["A3", "C4", "E4"], ["A3", "C4", "F4"]]
    roots = ["C2", "G1", "A1", "F1"]
    for b in range(s.bars):
        k = b % 4
        t = s.t(b)
        r = hz(roots[k])
        # sidechained pad (pumps with the kick)
        padsig = stereo_chord(dsp.pad, prog[k], s.bar + 0.1, 0.8)
        n = padsig.shape[1]
        tt = (np.arange(n) / SR) % s.beat
        pump = 0.35 + 0.65 * np.clip(tt / (s.beat * 0.6), 0, 1) ** 0.7
        s.add("main", padsig * pump, t, 0.3)
        if s.has("bed"):
            s.add("bed", dsp.reverb(padsig, "plate", 0.3), t, 0.35)
        for e in range(8):
            s.add("main", dsp.synth_bass(r * (2 if e % 2 else 1), s.beat * 0.42, 1.0, 700), t + e * s.beat / 2, 0.55)
            if e % 2 == 0:
                s.add("bed", dsp.synth_bass(r, s.beat * 0.42, 0.8, 350), t + e * s.beat / 2, 0.4)
        if b >= 1 or s.bars <= 4:
            for q in range(4):
                s.add("main", dsp.kick(1.0, 150, 45), t + q * s.beat, 0.65)
                s.add("main", dsp.hat(0.8, open_=True), t + (q + 0.5) * s.beat, 0.12, 0.35)
            for q in (1, 3):
                s.add("main", dsp.clap(1.0), t + q * s.beat, 0.3)
            for e in range(16):
                s.add("main", dsp.hat(0.5), t + e * s.beat / 4, 0.05, -0.35)
        for e in (1, 3, 4, 6):
            for j, nm in enumerate(prog[k]):
                s.add("main", dsp.synth_pluck(hz(nm) * 2, s.beat * 0.5, 0.8), t + e * s.beat / 2 + j * 0.003, 0.18, 0.25 * (j - 1))
        if "tense" in s.need:
            s.add("tense", dsp.riser(s.bar, 1.0), t, 0.35)
            for e in range(16):
                s.add("tense", dsp.snare(0.4 + 0.6 * e / 16), t + e * s.beat / 4, 0.18)
            s.add("tense", dsp.synth_bass(r, s.bar, 0.8, 300), t, 0.4)
    motifs = [[(0, 0.5), (0.5, 0.5), (1, 0.5), (1.5, 1), (3, 0.5), (3.5, 0.5)], [(0, 1), (1, 0.5), (1.5, 0.5), (2, 1.5)], [(0.5, 0.5), (1, 0.5), (2, 0.5), (2.5, 1.5)]]
    mel = compose(s, prog, [0, 2, 4, 5, 7, 9, 11], motifs, "G4", "G5", s.bars)
    play(s, "main", [n for n in mel if n[0] % 8 >= 4], lambda f, d: dsp.square_lead(f, d, 0.8), 0.14, 0.15, legato=0.85)


def pop_stab() -> np.ndarray:
    out = np.zeros((2, int(2.0 * SR)))
    place(out, stereo_chord(dsp.synth_pluck, ["C4", "E4", "G4", "C5"], 0.6, 1.0), 0, 0.8)
    place(out, dsp.kick(1.0, 150, 40), 0, 0.9)
    place(out, dsp.clap(1.0), 0, 0.5)
    place(out, dsp.cymbal(1.6, 1.0), 0, 0.6)
    return dsp.reverb(out, "plate", 0.2)


def pop_end() -> np.ndarray:
    out = pop_stab()
    place(out, stereo_chord(dsp.pad, ["C4", "E4", "G4"], 1.6, 0.8), 0, 0.35)
    return out


# ----------------------------------------------------------------- lofi-chill
def lofi_chill(s: Seg) -> None:
    prog = [["F3", "A3", "C4", "E4", "G4"], ["E3", "G3", "B3", "D4"], ["D3", "F3", "A3", "C4", "E4"], ["C3", "E3", "G3", "B3", "D4"]]
    roots = ["F2", "E2", "D2", "C2"]
    sw = 0.1
    for b in range(s.bars):
        k = b % 4
        t = s.t(b)
        c = np.stack([dsp.lp(ch, 2200) for ch in stereo_chord(dsp.epiano, prog[k], s.bar * 0.95, 0.8)])
        s.both(("main", "bed"), c, t, 0.5)
        s.add("main", dsp.round_bass(hz(roots[k]), s.beat * 1.6), t, 0.7)
        s.add("main", dsp.round_bass(hz(roots[k]), s.beat * 0.9), t + 2.5 * s.beat, 0.55)
        if b >= 1 or s.bars <= 4:
            s.add("main", dsp.kick(0.8, 110, 45), t, 0.5)
            s.add("main", dsp.kick(0.6, 110, 45), t + (2.5 + sw) * s.beat, 0.4)
            s.add("main", dsp.lp(dsp.snare(0.8), 3200), t + 2 * s.beat, 0.25)
            for q in range(4):
                s.add("main", dsp.lp(dsp.hat(0.6), 6000), t + (q + 0.5 + sw) * s.beat, 0.07, 0.3)
        if "tense" in s.need:
            s.add("tense", stereo_chord(dsp.pad, ["F2", "C3", "F#3"], s.bar + 0.2, 0.7), t, 0.4)
    motifs = [[(0, 1.5), (2, 1), (3, 1)], [(0.5, 0.5), (1, 1.5), (3, 1)], [(0, 2), (2.5, 1.5)]]
    mel = compose(s, prog, [5, 7, 9, 10, 0, 2, 4], motifs, "C5", "C6", s.bars)
    play(s, "main", [n for n in mel if n[0] % 8 >= 4], lambda f, d: dsp.epiano(f, d, 0.7), 0.25, 0.2, swing=sw)
    # vinyl crackle and tape wobble over everything
    n = s.layers["main"].shape[1]
    crackle = np.zeros(n)
    for _ in range(int(n / SR * 22)):
        i = int(s.rng.random() * (n - 600))
        crackle[i : i + 480] += dsp.bp(dsp.rng.standard_normal(480), 1500, 6000) * dsp.perc(480, 0.0002, 0.0015) * s.rng.uniform(0.2, 1)
    for k in s.layers:
        s.layers[k] += np.stack([crackle, crackle]) * 0.25
        s.layers[k] *= 1 + 0.03 * np.sin(2 * np.pi * 0.6 * np.arange(n) / SR)


def lofi_stab() -> np.ndarray:
    out = np.zeros((2, int(1.8 * SR)))
    place(out, stereo_chord(dsp.epiano, ["F3", "A3", "C4", "E4"], 1.2, 1.0), 0, 0.8)
    place(out, dsp.kick(1.0, 110, 40), 0, 0.8)
    return dsp.reverb(out, "plate", 0.3)


def lofi_end() -> np.ndarray:
    return lofi_stab()


# ---------------------------------------------------------------- chaos-polka
def chaos_polka(s: Seg) -> None:
    prog = [["C4", "E4", "G4"], ["B3", "D4", "F4", "G4"], ["B3", "D4", "F4", "G4"], ["C4", "E4", "G4"]]
    bass = [("C2", "G1"), ("G1", "D2"), ("G1", "B1"), ("C2", "G1")]
    for b in range(s.bars):
        k = b % 4
        t = s.t(b)
        for q, nm in ((0, bass[k][0]), (2, bass[k][1])):
            s.both(("main", "bed"), dsp.tuba(hz(nm), s.beat * 0.8, 1.0), t + q * s.beat, 0.7, -0.15)
            s.add("main", dsp.kick(0.8, 100, 50), t + q * s.beat, 0.45)
        for q in (1, 3):
            for j, nm in enumerate(prog[k]):
                s.both(("main", "bed"), dsp.accordion(hz(nm), s.beat * 0.45, 1.0), t + q * s.beat + j * 0.003, 0.33, 0.3)
            s.add("main", dsp.snare(0.8), t + q * s.beat, 0.25, 0.1)
        if b % 4 == 0:
            s.add("main", dsp.cymbal(1.2, 1.0), t, 0.35)
        if "tense" in s.need:
            for e in range(16):
                s.add("tense", dsp.clarinet(hz("G5") if e % 2 == 0 else hz("G#5"), s.beat / 4 * 0.9, 0.9), t + e * s.beat / 4, 0.22, 0.2)
                s.add("tense", dsp.snare(0.3 + 0.7 * e / 16), t + e * s.beat / 4, 0.16)
    motifs = [[(e * 0.5, 0.5) for e in range(8)], [(0, 0.5), (0.5, 0.5), (1, 0.5), (1.5, 0.5), (2, 1), (3, 1)], [(0, 0.25), (0.25, 0.25), (0.5, 0.5), (1, 0.5), (1.5, 0.5), (2, 0.5), (2.5, 0.5), (3, 0.5), (3.5, 0.5)]]
    mel = compose(s, prog, [0, 2, 4, 5, 7, 9, 11], motifs, "G4", "G5", s.bars)
    play(s, "main", mel, lambda f, d: dsp.clarinet(f, d, 1.0), 0.3, 0.2, legato=0.8)
    play(s, "main", [n for n in mel if n[0] % 8 >= 4], lambda f, d: dsp.whistle(f, d, 1.0), 0.1, -0.3, legato=0.8, octave=1)


def polka_stab() -> np.ndarray:
    out = np.zeros((2, int(1.8 * SR)))
    place(out, stereo_chord(dsp.accordion, ["C4", "E4", "G4", "C5"], 0.4, 1.0), 0, 0.8)
    place(out, stereo_chord(dsp.brass, ["C3", "G3", "C4"], 0.4, 1.0), 0, 0.4)
    place(out, dsp.cymbal(1.5, 1.0), 0, 0.6)
    place(out, dsp.kick(1.0), 0, 0.7)
    return dsp.reverb(out, "room", 0.2)


def polka_end() -> np.ndarray:
    out = np.zeros((2, int(2.2 * SR)))
    beat = 60 / 150
    place(out, stereo_chord(dsp.accordion, ["B3", "D4", "F4", "G4"], beat * 0.45, 1.0), 0, 0.6)
    place(out, pan(dsp.tuba(hz("G1"), beat * 0.8), -0.1), 0, 0.6)
    place(out, polka_stab(), beat, 1.0)
    return out


# ---------------------------------------------------------------- doc-nature
def doc_nature(s: Seg) -> None:
    prog = [["D3", "A3", "D4", "F#4"], ["B2", "F#3", "B3", "D4"], ["G2", "D3", "G3", "B3"], ["A2", "E3", "A3", "C#4"]]
    for b in range(s.bars):
        k = b % 4
        t = s.t(b)
        s.both(("main", "bed"), stereo_chord(dsp.strings, prog[k], s.bar + 0.5, 0.9, a=0.6, r=0.7), t, 0.45)
        s.both(("main", "bed"), stereo_chord(dsp.strings, [prog[k][0][:-1] + str(int(prog[k][0][-1]) - 1)], s.bar + 0.5, 0.9, a=0.6, r=0.7), t, 0.4)
        arp = prog[k][1:] + [prog[k][1][:-1] + str(int(prog[k][1][-1]) + 1)]
        for e in range(8):
            nm = arp[[0, 1, 2, 3, 2, 1, 2, 3][e]]
            s.add("main", dsp.harp(hz(nm), 0.8, 1.6), t + e * s.beat / 2, 0.3, -0.35 + 0.1 * (e % 4))
        if b % 4 == 3:
            for i in range(16):
                s.add("main", dsp.timpani(hz("A1"), 0.2 + 0.05 * i, 0.4), t + 2 * s.beat + i * s.beat / 8, 0.25)
        if "tense" in s.need:
            s.add("tense", stereo_chord(dsp.strings, ["D2", "A2", "D#3"], s.bar + 0.3, 1.0, a=0.3, r=0.4, trem=0.9, bright=0.3), t, 0.5)
            for i in range(8):
                s.add("tense", dsp.timpani(hz("D2"), 0.3 + 0.05 * i, 0.4), t + 2 * s.beat + i * s.beat / 4, 0.25)
    motifs = [[(0, 2), (2, 1), (3, 1)], [(0, 1.5), (1.5, 0.5), (2, 2)], [(0, 3), (3, 1)], [(0, 1), (1, 1), (2, 2)]]
    mel = compose(s, prog, [2, 4, 6, 7, 9, 11, 1], motifs, "A3", "A4", s.bars)
    play(s, "main", [n for n in mel if n[0] >= 2], lambda f, d: dsp.brass(f, d, 0.8, 0.15), 0.3, -0.15, legato=0.98)
    play(s, "main", [n for n in mel if n[0] % 8 >= 4], lambda f, d: dsp.flute(f, d, 0.8), 0.18, 0.35, legato=0.95, octave=1)


def doc_stab() -> np.ndarray:
    return hit_common(["D3", "A3", "D4", "F#4"], "D2", 0.55)


def doc_end() -> np.ndarray:
    out = hit_common(["D3", "A3", "D4", "F#4", "A4"], "D2", 0.6)
    place(out, stereo_chord(dsp.strings, ["D3", "A3", "D4", "F#4"], 2.0, 1.0, a=0.02, r=1.2), 0, 0.5)
    return out


# ----------------------------------------------------------------- sad-piano
def sad_piano(s: Seg) -> None:
    prog = [["A2", "E3", "A3", "C4"], ["F2", "C3", "F3", "A3"], ["C3", "G3", "C4", "E4"], ["G2", "D3", "G3", "B3"]]
    for b in range(s.bars):
        k = b % 4
        t = s.t(b)
        pat = [0, 1, 2, 3, 2, 1, 2, 1]
        for e in range(8):
            nm = prog[k][pat[e]]
            s.add("main", dsp.piano(hz(nm), 2.0, 0.55 if e else 0.7), t + e * s.beat / 2, 0.5, -0.2 + 0.1 * pat[e])
        if s.has("bed"):
            s.add("bed", dsp.piano(hz(prog[k][0]), 3.0, 0.6), t, 0.6)
            s.add("bed", stereo_chord(dsp.pad, prog[k][1:], s.bar + 0.3, 0.5), t, 0.25)
        if b >= 4:
            s.add("main", stereo_chord(dsp.strings, prog[k][1:], s.bar + 0.4, 0.6, a=0.8, r=0.8, bright=0.25), t, 0.3)
        if "tense" in s.need:
            s.add("tense", dsp.piano(hz("A1"), 3.0, 0.8) + dsp.piano(hz("A#1"), 3.0, 0.6), t, 0.4)
            s.add("tense", stereo_chord(dsp.strings, ["A2", "D#3"], s.bar + 0.3, 0.7, a=0.4, r=0.5, trem=0.5), t, 0.35)
    motifs = [[(0, 1), (1, 1), (2, 2)], [(0, 3), (3, 1)], [(0.5, 0.5), (1, 1), (2, 2)], [(0, 2), (2, 2)]]
    mel = compose(s, prog, [9, 11, 0, 2, 4, 5, 7], motifs, "A4", "A5", s.bars)
    play(s, "main", [n for n in mel if n[0] >= 2], lambda f, d: dsp.piano(f, max(d, 1.2), 0.65), 0.42, 0.15, legato=1.0)
    for k in s.layers:
        s.layers[k] = dsp.reverb(s.layers[k], "hall", 0.18)


def sad_stab() -> np.ndarray:
    out = np.zeros((2, int(2.6 * SR)))
    for j, nm in enumerate(["A1", "A2", "E3", "A3", "C4"]):
        place(out, pan(dsp.piano(hz(nm), 2.4, 0.9), -0.3 + 0.15 * j), j * 0.01, 0.4)
    place(out, dsp.timpani(hz("A1"), 0.6, 2.0), 0, 0.5)
    return dsp.reverb(out, "hall", 0.3)


def sad_end() -> np.ndarray:
    out = np.zeros((2, int(2.6 * SR)))
    for j, nm in enumerate(["A2", "E3", "A3", "C4", "E4", "A4"]):
        place(out, pan(dsp.piano(hz(nm), 2.4, 0.6), -0.3 + 0.12 * j), j * 0.07, 0.4)
    return dsp.reverb(out, "hall", 0.3)


STYLES: dict[str, Style] = {
    "comedy-pizz": Style(116, comedy_pizz, pizz_stab, pizz_end),
    "office-groove": Style(104, office_groove, office_stab, office_end),
    "tension-tick": Style(120, tension_tick, tick_stab, tick_end),
    "upbeat-pop": Style(124, upbeat_pop, pop_stab, pop_end),
    "lofi-chill": Style(82, lofi_chill, lofi_stab, lofi_end),
    "chaos-polka": Style(150, chaos_polka, polka_stab, polka_end),
    "doc-nature": Style(72, doc_nature, doc_stab, doc_end),
    "sad-piano": Style(70, sad_piano, sad_stab, sad_end),
}


# =============================================================================
# the whole track, following the cues
# =============================================================================
def tape_stop(x: np.ndarray, d: float = 0.55) -> np.ndarray:
    """Slow a (2, n) tail down to a halt (pitch and speed fall together)."""
    n = int(d * SR)
    speed = np.linspace(1, 0, n) ** 1.3
    pos = np.cumsum(speed)
    pos = pos[pos < x.shape[1] - 2]
    i0 = pos.astype(int)
    fr = pos - i0
    y = x[:, i0] * (1 - fr) + x[:, i0 + 1] * fr
    return dsp.fade(y, 0.0, 0.05)


def render(style: str, bpm: float, seed: int, dur: float, cues: list[dict], stop_kind: dict[float, str] | None = None, loop: bool = False) -> np.ndarray:
    """The music bus for a reel, (2, n) at 48 kHz. `stop_kind[t]` = "scratch" | "tape" | "cut"."""
    st = STYLES[style]
    N = int(dur * SR) + int(0.5 * SR)
    out = np.zeros((2, N))
    stop_kind = stop_kind or {}

    # states over time: play / bed / tense / off
    events: list[tuple[float, str]] = []
    state = "play"
    for c in sorted(cues, key=lambda c: c["t"]):
        k = c["kind"]
        if k == "end" and loop:
            continue
        events.append((float(c["t"]), k))
    # build segments
    segs: list[dict] = []
    cur = {"t0": 0.0, "states": [(0.0, "play")], "hits": [], "end": None, "stop": None}
    for t, k in events:
        if k in ("stop", "end"):
            if cur is not None:
                cur["t1"] = t
                if k == "end":
                    cur["end"] = t
                else:
                    cur["stop"] = t
                segs.append(cur)
                cur = None
            if k == "end":
                break
        elif k == "hit":
            if cur is not None:
                cur["hits"].append(t)
            else:
                place(out, st.stab(), t, 0.8)
        else:
            new = {"resume": "play", "drop": "bed", "tense": "tense"}[k]
            if cur is None:
                cur = {"t0": t, "states": [(t, new)], "hits": [], "end": None, "stop": None}
            else:
                cur["states"].append((t, new))
            state = new
    if cur is not None:
        cur["t1"] = dur
        segs.append(cur)
    del state

    for i, sg in enumerate(segs):
        t0, t1 = sg["t0"], sg["t1"]
        L = max(0.3, t1 - t0)
        need = {s for _, s in sg["states"]} | {"main"}
        need = {{"play": "main", "bed": "bed", "tense": "tense"}.get(x, x) for x in need}
        seg = Seg(L + 1.0, bpm, seed * 31 + i, need)
        st.render(seg)
        n = seg.n
        tt = t0 + np.arange(n) / SR
        mix = np.zeros((2, n))
        # layer gains with short crossfades
        for layer in seg.layers:
            g = np.zeros(n)
            for j, (ts, s) in enumerate(sg["states"]):
                te = sg["states"][j + 1][0] if j + 1 < len(sg["states"]) else 1e9
                name = {"play": "main", "bed": "bed", "tense": "tense"}[s]
                if name != layer:
                    continue
                g = np.maximum(g, np.clip((tt - ts) / 0.06 + 1, 0, 1) * np.clip((te - tt) / 0.06, 0, 1))
            mix += seg.layers[layer] * g
        # gentle fade-in when music starts, and at a resume
        fin = int((0.02 if t0 == 0 else 0.08) * SR)
        mix[:, :fin] *= np.linspace(0, 1, fin)
        cut = int(L * SR)
        if sg["stop"] is not None:
            kind = stop_kind.get(round(sg["stop"], 3), "cut")
            if kind == "tape":
                tail_ = tape_stop(mix[:, max(0, cut - int(0.02 * SR)) :])
                mix[:, cut:] = 0
                place(mix, tail_, L - 0.02)
            else:
                mix[:, cut:] = 0
                f = int(0.012 * SR) if kind == "scratch" else int(0.04 * SR)
                mix[:, max(0, cut - f) : cut] *= np.linspace(1, 0, min(f, cut))
        elif sg["end"] is not None:
            f = int(0.05 * SR)
            mix[:, cut:] = 0
            mix[:, max(0, cut - f) : cut] *= np.linspace(1, 0, min(f, cut))
        else:
            mix[:, cut:] = 0
        for h in sg["hits"]:
            place(mix, st.stab(), h - t0, 0.8)
        place(out, mix, t0)
        if sg["end"] is not None:
            place(out, st.ending(), sg["end"], 0.9)

    out = balance(balance(out[:, : int(dur * SR)], style), style, 6.0)
    if out.shape[1] > int(0.03 * SR):
        out[:, -int(0.03 * SR) :] *= np.linspace(1, 0, int(0.03 * SR))
    return out


# long-term spectral target for a music bed that reads on phone speakers and
# leaves the 1-4 kHz speech band some room (octave bands, dB re. the loudest)
BANDS = [31.5, 63, 125, 250, 500, 1000, 2000, 4000, 8000, 16000]
TARGET = [-16, -7, -3, -1.5, -2, -4.5, -7.5, -10.5, -14, -21]
TILT = {"lofi-chill": [0, 0, 0, 0, 0, -1, -2.5, -4, -6, -8], "sad-piano": [0, 0, 0, 0, 0, 0, -1, -2, -3, -4]}


def band_levels(x: np.ndarray) -> np.ndarray:
    m = x.mean(axis=0) if x.ndim == 2 else x
    F = np.abs(np.fft.rfft(m)) ** 2
    f = np.fft.rfftfreq(len(m), 1 / SR)
    lv = np.array([10 * np.log10(F[(f >= c / np.sqrt(2)) & (f < c * np.sqrt(2))].sum() + 1e-12) for c in BANDS])
    return lv - lv.max()


def balance(x: np.ndarray, style: str, limit: float = 9.0) -> np.ndarray:
    """Zero-phase EQ that nudges the track's long-term spectrum toward TARGET."""
    if np.abs(x).max() < 1e-6:
        return x
    tgt = np.array(TARGET) + np.array(TILT.get(style, [0] * len(BANDS)))
    corr = tgt - band_levels(x)
    corr -= corr[2:7].mean()
    corr = np.clip(corr, -limit * 1.4, limit)
    corr = np.convolve(np.pad(corr, 1, mode="edge"), [0.15, 0.7, 0.15], mode="valid")  # smooth neighbours
    n = x.shape[-1]
    f = np.fft.rfftfreq(n, 1 / SR)
    g_db = np.interp(np.log2(np.maximum(f, 20)), np.log2(BANDS), corr)
    g = 10 ** (g_db / 20) / np.sqrt(1 + (38.0 / np.maximum(f, 1.0)) ** 4)  # + a 2nd-order high-pass at 38 Hz
    return np.fft.irfft(np.fft.rfft(x, axis=-1) * g, n=n, axis=-1)


def music_before(x: np.ndarray, t: float, d: float = 0.8) -> np.ndarray:
    """The last `d` seconds of a (2, n) music bus before time t (for scratches)."""
    i = int(t * SR)
    return x[:, max(0, i - int(d * SR)) : i]
