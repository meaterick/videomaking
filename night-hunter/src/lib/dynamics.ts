// Second-order dynamics: a value that chases its target like a body part with
// mass — it eases in, can overshoot a little and settles. Driving every joint
// with its own frequency gives overlapping action for free (hips lead, the
// head and hands follow a beat later), which is what makes motion read as
// natural instead of keyframe-to-keyframe.
//
//   f     natural frequency in Hz (how quickly it responds)
//   zeta  damping (1 = no overshoot, < 1 overshoots and wobbles)
//   r     initial response (0 = sluggish start, 1 = immediate, < 0 anticipates)

export type DynParams = { f: number; zeta: number; r: number };

export class SecondOrder {
  private k1: number;
  private k2: number;
  private k3: number;
  private xp: number;
  y: number;
  yd = 0;

  constructor({ f, zeta, r }: DynParams, x0: number) {
    this.k1 = zeta / (Math.PI * f);
    this.k2 = 1 / ((2 * Math.PI * f) * (2 * Math.PI * f));
    this.k3 = (r * zeta) / (2 * Math.PI * f);
    this.xp = x0;
    this.y = x0;
  }

  step(dt: number, x: number): number {
    const xd = (x - this.xp) / dt;
    this.xp = x;
    // clamp k2 so the integration stays stable for any f / dt
    const k2s = Math.max(this.k2, (dt * dt) / 2 + (dt * this.k1) / 2, dt * this.k1);
    this.y += dt * this.yd;
    this.yd += (dt * (x + this.k3 * xd - this.y - this.k1 * this.yd)) / k2s;
    return this.y;
  }
}

/**
 * Bake a vector-valued target function through per-channel dynamics.
 * Returns one sample per frame. `substeps` keeps stiff channels stable.
 */
export function bake(
  frames: number,
  fps: number,
  target: (t: number) => number[],
  params: DynParams[],
  substeps = 4,
): Float32Array[] {
  const x0 = target(0);
  const sys = x0.map((v, i) => new SecondOrder(params[i], v));
  const out: Float32Array[] = [];
  const dt = 1 / (fps * substeps);
  for (let f = 0; f < frames; f++) {
    if (f > 0) {
      for (let s = 1; s <= substeps; s++) {
        const t = (f - 1) / fps + s * dt;
        const x = target(t);
        for (let i = 0; i < sys.length; i++) sys[i].step(dt, x[i]);
      }
    }
    out.push(Float32Array.from(sys.map((s) => s.y)));
  }
  return out;
}
