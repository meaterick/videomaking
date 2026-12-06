"""Quality checks for a rendered reel.

    python scripts/py/qa.py <reel-id> <video.mp4>

Checks the things a Reels upload cares about and writes out/<id>/qa.json plus
a contact sheet (out/<id>/contact.jpg):

  format     1080x1920, 30 fps, H.264 yuv420p, AAC 48 kHz stereo, duration
  loudness   integrated -14 LUFS (+-1), true peak <= -1 dBTP
  speech     every voice line was understood by Whisper (similarity from voice.json)
  sync       the voice stem has speech where each caption is shown
  black      no unintended black frames (the planned fade-out is allowed)

Exit code 1 if anything fails.
"""

from __future__ import annotations

import json
import re
import subprocess
import sys
from pathlib import Path

import numpy as np
import soundfile as sf

ROOT = Path(__file__).resolve().parents[2]


def ffprobe(path: Path) -> dict:
    out = subprocess.run(["ffprobe", "-v", "error", "-print_format", "json", "-show_streams", "-show_format", str(path)], capture_output=True, text=True, check=True).stdout
    return json.loads(out)


def ebur128(path: Path) -> tuple[float, float]:
    out = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", str(path), "-af", "ebur128=peak=true", "-f", "null", "-"], capture_output=True, text=True).stderr
    return float(re.findall(r"I:\s+(-?[\d.]+) LUFS", out)[-1]), float(re.findall(r"Peak:\s+(-?[\d.]+) dBFS", out)[-1])


def blackdetect(path: Path) -> list[tuple[float, float]]:
    out = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", str(path), "-vf", "blackdetect=d=0.25:pic_th=0.97", "-an", "-f", "null", "-"], capture_output=True, text=True).stderr
    return [(float(a), float(b)) for a, b in re.findall(r"black_start:([\d.]+) black_end:([\d.]+)", out)]


def contact(path: Path, dur: float, out: Path, n: int = 12) -> None:
    times = [dur * (k + 0.5) / n for k in range(n)]
    tmp = out.parent / "contact_frames"
    tmp.mkdir(parents=True, exist_ok=True)
    for k, t in enumerate(times):
        subprocess.run(["ffmpeg", "-y", "-hide_banner", "-loglevel", "error", "-ss", f"{t:.2f}", "-i", str(path), "-frames:v", "1", "-vf", "scale=270:-1", str(tmp / f"c{k:02d}.jpg")], check=True)
    subprocess.run(["ffmpeg", "-y", "-hide_banner", "-loglevel", "error", "-pattern_type", "glob", "-i", str(tmp / "c*.jpg"), "-filter_complex", "tile=6x2:padding=6:color=white", "-frames:v", "1", str(out)], check=True)


def main() -> None:
    rid, video = sys.argv[1], Path(sys.argv[2])
    reel = ROOT / "public" / "reels" / rid
    tl = json.loads((reel / "timeline.json").read_text(encoding="utf-8"))
    out_dir = ROOT / "out" / rid
    out_dir.mkdir(parents=True, exist_ok=True)
    checks: list[dict] = []

    def check(name: str, ok: bool, detail: str, warn_only: bool = False) -> None:
        checks.append({"check": name, "ok": ok, "level": "ok" if ok else ("warn" if warn_only else "fail"), "detail": detail})

    # ---- format
    info = ffprobe(video)
    v = next(s for s in info["streams"] if s["codec_type"] == "video")
    a = next((s for s in info["streams"] if s["codec_type"] == "audio"), None)
    fps = eval(v["r_frame_rate"])  # e.g. "30/1"
    dur = float(info["format"]["duration"])
    check("해상도", (v["width"], v["height"]) == (1080, 1920), f"{v['width']}x{v['height']}")
    check("프레임", abs(fps - tl["fps"]) < 0.01, f"{fps:g} fps")
    check("코덱", v["codec_name"] == "h264" and v.get("pix_fmt") == "yuv420p", f"{v['codec_name']} {v.get('pix_fmt')}")
    check("오디오", a is not None and a["codec_name"] == "aac" and int(a["sample_rate"]) == 48000 and a["channels"] == 2,
          f"{a['codec_name']} {a['sample_rate']} Hz {a['channels']}ch" if a else "없음")
    check("길이", abs(dur - tl["duration"]) < 0.1, f"{dur:.2f}초 (계획 {tl['duration']:.2f}초)")
    check("릴스 길이", 5 <= dur <= 90, f"{dur:.1f}초", warn_only=True)

    # ---- loudness
    if a is not None:
        i, tp = ebur128(video)
        check("라우드니스", abs(i - (-14)) <= 1.0, f"{i:.1f} LUFS (목표 -14)")
        check("트루피크", tp <= -1.0, f"{tp:.1f} dBFS (한계 -1.0)")

    # ---- speech intelligibility (Whisper ran on every take in voice.py)
    vj = reel / "voice.json"
    if vj.exists():
        voice = json.loads(vj.read_text(encoding="utf-8"))
        used = {ln["id"] for ln in tl["lines"]}
        sims = {k: v["sim"] for k, v in voice.items() if k in used}
        bad = [f"\"{voice[k]['text']}\"→\"{voice[k]['heard']}\"" for k, s in sims.items() if s < 0.85]
        check("발음 인식", not bad, f"{len(sims)}줄, 최저 유사도 {min(sims.values()) if sims else 1:.2f}" + (" / " + "; ".join(bad) if bad else ""), warn_only=True)
        est = [ln for ln in tl["lines"] if ln.get("estimated")]
        check("음성 타이밍", not est, "모든 대사가 실제 음성 길이로 배치됨" if not est else f"{len(est)}줄이 추정 길이 (plan을 voice 뒤에 다시 실행)")

    # ---- sync: speech energy where each line is shown
    vs = ROOT / "out" / rid / "stems" / "voice.wav"
    if vs.exists():
        w, sr = sf.read(vs, dtype="float32")
        w = w.mean(axis=1) if w.ndim == 2 else w
        off = []
        for ln in tl["lines"]:
            seg = w[int(ln["t0"] * sr) : int(ln["t1"] * sr)]
            if len(seg) == 0 or np.sqrt(np.mean(seg**2)) < 0.005:
                off.append(ln["text"][:12])
        check("자막-음성 싱크", not off, "모든 대사 구간에 음성 있음" if not off else "음성 없음: " + ", ".join(off))

    # ---- black frames
    blacks = blackdetect(video)
    end_fade = tl.get("end") == "black"
    cards = [(b["card"]["t0"], b["card"]["t1"]) for b in tl["beats"] if b.get("card") and b["card"]["style"] == "black"]
    unexpected = [(s, e) for s, e in blacks if not (end_fade and e >= dur - 0.05 and s >= dur - 1.2) and not any(s >= c0 - 0.2 and e <= c1 + 0.2 for c0, c1 in cards)]
    check("검은 화면", not unexpected, "없음" if not unexpected else ", ".join(f"{s:.1f}~{e:.1f}초" for s, e in unexpected), warn_only=True)

    contact(video, dur, out_dir / "contact.jpg")
    fails = [c for c in checks if c["level"] == "fail"]
    warns = [c for c in checks if c["level"] == "warn"]
    (out_dir / "qa.json").write_text(json.dumps({"video": str(video), "checks": checks}, ensure_ascii=False, indent=1), encoding="utf-8")
    for c in checks:
        mark = {"ok": "✓", "warn": "△", "fail": "✗"}[c["level"]]
        print(f"  {mark} {c['check']}: {c['detail']}")
    print(f"  QA: 실패 {len(fails)}, 경고 {len(warns)} — 컨택트 시트 out/{rid}/contact.jpg")
    sys.exit(1 if fails else 0)


if __name__ == "__main__":
    main()
