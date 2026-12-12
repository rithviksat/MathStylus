import { create } from "zustand";

export interface Pt { x: number; y: number }

/** On-screen ruler, in the same pixel coordinates as the writing surface. */
export interface RulerState {
  cx: number;
  cy: number;
  /** Radians. 0 = horizontal. */
  angle: number;
  length: number;
  thickness: number;
}

export interface RulerSnap {
  /** Midpoint of the edge the pen is snapping to. */
  origin: Pt;
  dir: Pt;
  half: number;
}

export const SNAP_REACH = 28;

/**
 * If a pen touches down within `reach` px of one of the ruler's long edges, returns that edge so the stroke can be
 * projected onto it. Inside the ruler body it snaps to the nearer edge.
 */
export function rulerSnapAt(r: RulerState, p: Pt, reach = SNAP_REACH): RulerSnap | null {
  const dir = { x: Math.cos(r.angle), y: Math.sin(r.angle) };
  const nrm = { x: -dir.y, y: dir.x };
  const half = r.length / 2;
  let best: { snap: RulerSnap; d: number } | null = null;
  for (const side of [-1, 1]) {
    const origin = { x: r.cx + nrm.x * side * (r.thickness / 2), y: r.cy + nrm.y * side * (r.thickness / 2) };
    const rel = { x: p.x - origin.x, y: p.y - origin.y };
    const t = rel.x * dir.x + rel.y * dir.y;
    const d = Math.abs(rel.x * nrm.x + rel.y * nrm.y);
    if (d <= reach && t >= -half - reach && t <= half + reach && (!best || d < best.d)) best = { snap: { origin, dir, half }, d };
  }
  return best?.snap ?? null;
}

/** Projects a point onto the snapped edge, clamped to the ruler's length. */
export function projectOnSnap(s: RulerSnap, p: Pt): Pt {
  const t = Math.max(-s.half, Math.min(s.half, (p.x - s.origin.x) * s.dir.x + (p.y - s.origin.y) * s.dir.y));
  return { x: s.origin.x + s.dir.x * t, y: s.origin.y + s.dir.y * t };
}

interface RulerStore {
  visible: boolean;
  state: RulerState;
  toggle: () => void;
  set: (patch: Partial<RulerState>) => void;
}

export const useRuler = create<RulerStore>((set) => ({
  visible: false,
  state: { cx: 420, cy: 360, angle: 0, length: 560, thickness: 64 },
  toggle: () => set((s) => ({ visible: !s.visible })),
  set: (patch) => set((s) => ({ state: { ...s.state, ...patch } }))
}));
