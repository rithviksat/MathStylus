import type { InkTool, Stroke } from "./types";

const TOOLS: ReadonlySet<string> = new Set(["pen", "pencil", "highlighter"]);

interface WireStroke { i: string; t: InkTool; c: string; w: number; o: number; p: number[]; f?: 1 }
interface Wire { v: 1; s: WireStroke[] }

const r1 = (n: number) => Math.round(n * 10) / 10;
const r2 = (n: number) => Math.round(n * 100) / 100;

/** Compact JSON: coordinates to 0.1 page unit, pressure to 0.01. */
export function serializeStrokes(strokes: readonly Stroke[]): string {
  const wire: Wire = {
    v: 1,
    s: strokes.map((s) => ({
      i: s.id, t: s.tool, c: s.color, w: r2(s.width), o: r2(s.opacity),
      p: s.pts.map((n, k) => (k % 3 === 2 ? r2(n) : r1(n))),
      ...(s.fixed ? { f: 1 as const } : {})
    }))
  };
  return JSON.stringify(wire);
}

/** Tolerant loader: malformed strokes are dropped instead of failing the whole page. */
export function deserializeStrokes(raw: string | null | undefined): Stroke[] {
  if (!raw) return [];
  let wire: unknown;
  try { wire = JSON.parse(raw); } catch { return []; }
  const list = (wire as Partial<Wire> | null)?.s;
  if (!Array.isArray(list)) return [];
  const out: Stroke[] = [];
  for (const w of list as Partial<WireStroke>[]) {
    if (!w || typeof w.i !== "string" || typeof w.t !== "string" || !TOOLS.has(w.t)) continue;
    if (!Array.isArray(w.p) || w.p.length < 3 || w.p.length % 3 !== 0 || !w.p.every((n) => typeof n === "number" && Number.isFinite(n))) continue;
    out.push({
      id: w.i, tool: w.t as InkTool,
      color: typeof w.c === "string" ? w.c : "#000000",
      width: typeof w.w === "number" && w.w > 0 ? w.w : 2,
      opacity: typeof w.o === "number" ? Math.min(1, Math.max(0, w.o)) : 1,
      pts: w.p,
      ...(w.f === 1 ? { fixed: true } : {})
    });
  }
  return out;
}
