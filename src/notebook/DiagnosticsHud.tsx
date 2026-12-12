import type { DebugEvent } from "../ink/viewport";

/** Troubleshooting overlay: shows exactly what the iPad reports for each touch / Pencil event. */
export function DiagnosticsHud({ events, palm }: { events: DebugEvent[]; palm: string }) {
  const last = events[0];
  return (
    <div className="hud" role="log" aria-label="Input diagnostics">
      <strong>Input diagnostics</strong>
      <div>palm rejection: <b>{palm}</b>{last ? <> · touches: <b>{last.touches}</b> · pen down: <b>{String(last.penDown)}</b> · zoom: <b>{last.zoom}</b></> : null}</div>
      {events.length === 0 && <div className="hud-dim">Touch or write on the page…</div>}
      {events.slice(0, 7).map((e, i) => (
        <div key={i} className={e.type === "ink" ? "hud-ink" : e.accepted ? "" : "hud-bad"}>
          {e.type === "ink"
            ? `● ${e.reason}`
            : `${e.type.padEnd(6)} ${e.pointerType.padEnd(5)} ${e.width}×${e.height}px p=${e.pressure} ${e.accepted ? "✓ accepted" : "✗ ignored"} ${e.reason}`}
        </div>
      ))}
    </div>
  );
}
