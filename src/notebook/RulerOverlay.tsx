import { useRuler } from "../ink/ruler";
import { Icon } from "../ui/Icon";

const CM = 37.795; // CSS pixels per centimetre

/**
 * On-screen ruler. The body lets the pen through (so you can draw along its edge); only the three round knobs
 * take input: the middle one moves the ruler, the end ones rotate it. Pen strokes that start near an edge are
 * straightened onto it by the viewport (see ink/ruler.ts).
 */
export function RulerOverlay() {
  const visible = useRuler((s) => s.visible);
  const r = useRuler((s) => s.state);
  const set = useRuler((s) => s.set);
  if (!visible) return null;

  const rel = (e: React.PointerEvent) => {
    const wrap = (e.currentTarget as HTMLElement).closest(".viewport-wrap")!.getBoundingClientRect();
    return { x: e.clientX - wrap.left, y: e.clientY - wrap.top };
  };
  const dragMove = (e: React.PointerEvent) => {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    e.stopPropagation();
  };
  const move = (e: React.PointerEvent) => {
    if (!(e.currentTarget as HTMLElement).hasPointerCapture(e.pointerId)) return;
    const p = rel(e);
    set({ cx: p.x, cy: p.y });
  };
  const rotate = (end: 1 | -1) => (e: React.PointerEvent) => {
    if (!(e.currentTarget as HTMLElement).hasPointerCapture(e.pointerId)) return;
    const p = rel(e);
    set({ angle: Math.atan2(p.y - r.cy, p.x - r.cx) + (end === 1 ? 0 : Math.PI) });
  };

  const deg = ((Math.round((r.angle * 180) / Math.PI) % 180) + 180) % 180;
  const ticks: React.ReactNode[] = [];
  for (let i = 0; i * (CM / 2) <= r.length; i++) {
    const x = i * (CM / 2);
    const major = i % 2 === 0;
    ticks.push(<line key={i} x1={x} x2={x} y1={0} y2={major ? 16 : 9} stroke="currentColor" strokeWidth={major ? 1.4 : 1} />);
    if (major && i > 0) ticks.push(<text key={`t${i}`} x={x + 3} y={29} fontSize={10} fill="currentColor">{i / 2}</text>);
  }

  return (
    <div
      className="ruler"
      role="img"
      aria-label={`Ruler at ${deg} degrees`}
      style={{ width: r.length, height: r.thickness, transform: `translate(${r.cx - r.length / 2}px, ${r.cy - r.thickness / 2}px) rotate(${r.angle}rad)` }}
    >
      <svg className="ruler-ticks" width={r.length} height={r.thickness} aria-hidden="true">{ticks}</svg>
      <span className="ruler-angle">{deg}°</span>
      <button className="ruler-knob ruler-move" aria-label="Move ruler" onPointerDown={dragMove} onPointerMove={move} style={{ left: r.length / 2 - 22, top: r.thickness / 2 - 22 }}><Icon name="move" size={18} /></button>
      <button className="ruler-knob ruler-rot" aria-label="Rotate ruler (right end)" onPointerDown={dragMove} onPointerMove={rotate(1)} style={{ left: r.length - 18, top: r.thickness / 2 - 16 }} />
      <button className="ruler-knob ruler-rot" aria-label="Rotate ruler (left end)" onPointerDown={dragMove} onPointerMove={rotate(-1)} style={{ left: -14, top: r.thickness / 2 - 16 }} />
    </div>
  );
}
