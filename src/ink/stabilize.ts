/**
 * Stroke stabilization ("streamline"): turns the slightly noisy samples a Pencil produces into a smooth line.
 *
 * Uses the One Euro filter (Casiez et al.): it smooths hard when you move slowly (where hand jitter is most
 * visible) and relaxes when you move fast (so the line keeps up with the pen). Pure and clock-injected.
 */

export interface Sample { x: number; y: number; p: number; t: number /* ms */ }
export interface Point3 { x: number; y: number; p: number }

const TWO_PI = 2 * Math.PI;
const alphaFor = (cutoffHz: number, dt: number): number => {
  const tau = 1 / (TWO_PI * cutoffHz);
  return 1 / (1 + tau / dt);
};

class LowPass {
  private last: number | null = null;
  filter(v: number, alpha: number): number {
    this.last = this.last === null ? v : this.last + alpha * (v - this.last);
    return this.last;
  }
  get value(): number | null { return this.last; }
}

export class OneEuro {
  private xf = new LowPass();
  private dxf = new LowPass();
  private prev: number | null = null;
  constructor(private readonly minCutoff: number, private readonly beta: number, private readonly dCutoff = 1) {}

  filter(x: number, dt: number): number {
    const dx = this.prev === null ? 0 : (x - this.prev) / dt;
    this.prev = x;
    const edx = this.dxf.filter(dx, alphaFor(this.dCutoff, dt));
    const cutoff = this.minCutoff + this.beta * Math.abs(edx);
    return this.xf.filter(x, alphaFor(cutoff, dt));
  }
}

/** strength 0..1  ->  filter parameters. 0 = off (handled by the caller). */
export function stabilizerParams(strength: number): { minCutoff: number; beta: number; pressureTau: number } {
  const s = Math.min(1, Math.max(0, strength));
  return {
    minCutoff: 1.2 + 6 * (1 - s) * (1 - s), // Hz at rest: more smoothing as strength grows
    beta: 0.06, // how quickly smoothing relaxes with speed (keeps fast strokes from lagging)
    pressureTau: 0.02 + 0.14 * s // seconds
  };
}

const MIN_DT = 0.004; // seconds; protects against identical/odd timestamps
const FALLBACK_DT = 0.008;

export class StrokeStabilizer {
  private fx: OneEuro;
  private fy: OneEuro;
  private params: ReturnType<typeof stabilizerParams>;
  private lastT: number | null = null;
  private pSmooth: number | null = null;
  private lastOut: Point3 | null = null;

  constructor(readonly strength: number) {
    this.params = stabilizerParams(strength);
    this.fx = new OneEuro(this.params.minCutoff, this.params.beta);
    this.fy = new OneEuro(this.params.minCutoff, this.params.beta);
  }

  get enabled(): boolean { return this.strength > 0; }

  /** Feeds one raw sample (in order) and returns the stabilized point. */
  add(s: Sample): Point3 {
    if (!this.enabled) { this.lastOut = { x: s.x, y: s.y, p: s.p }; return this.lastOut; }
    let dt = this.lastT === null ? FALLBACK_DT : (s.t - this.lastT) / 1000;
    if (!(dt > 0)) dt = FALLBACK_DT;
    dt = Math.max(MIN_DT, Math.min(0.1, dt));
    this.lastT = s.t;
    const alphaP = 1 - Math.exp(-dt / this.params.pressureTau);
    this.pSmooth = this.pSmooth === null ? s.p : this.pSmooth + alphaP * (s.p - this.pSmooth);
    this.lastOut = { x: this.fx.filter(s.x, dt), y: this.fy.filter(s.y, dt), p: this.pSmooth };
    return this.lastOut;
  }

  /**
   * Points to append when the pen lifts: a short glide from the (slightly lagging) smoothed position to where the
   * pen really lifted, ending EXACTLY on the raw lift-off point, so the line finishes where you finished.
   */
  finish(raw: Sample): Point3[] {
    const from = this.lastOut;
    const end: Point3 = { x: raw.x, y: raw.y, p: this.pSmooth ?? raw.p };
    if (!this.enabled || !from) return [end];
    const gap = Math.hypot(end.x - from.x, end.y - from.y);
    if (gap < 0.3) return [end];
    const n = Math.min(4, Math.max(1, Math.ceil(gap / 2)));
    return Array.from({ length: n }, (_, i) => {
      const k = (i + 1) / n;
      return { x: from.x + (end.x - from.x) * k, y: from.y + (end.y - from.y) * k, p: end.p };
    });
  }
}
