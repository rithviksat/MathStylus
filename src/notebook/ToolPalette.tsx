import { useEffect, useRef, useState } from "react";
import { useTool } from "../ink/toolState";
import { TOOL_META, toolTitle, useToolUi } from "../ink/toolUi";
import type { ActiveTool } from "../ink/types";
import { useRuler } from "../ink/ruler";
import { DoubleTapDetector } from "../ui/doubleTap";
import { Icon } from "../ui/Icon";
import { ToolSpecs } from "./ToolSpecs";

const ORDER: ActiveTool[] = ["pen", "pencil", "highlighter", "eraser", "lasso", "shape", "text", "select", "laser", "hand"];

export function ToolPalette({ onInsertImage }: { onInsertImage: (file: File) => void }) {
  const tool = useTool((s) => s.tool);
  const setTool = useTool((s) => s.setTool);
  const { specsOpen, flash, openSpecs, closeSpecs, flashTool } = useToolUi();
  const [collapsed, setCollapsed] = useState(false);
  const rulerOn = useRuler((s) => s.visible);
  const toggleRuler = useRuler((s) => s.toggle);
  const taps = useRef(new DoubleTapDetector(350, 28));
  const dock = useRef<HTMLDivElement>(null);

  const equip = (id: ActiveTool) => {
    setTool(id);
    flashTool(toolTitle(id, useTool.getState().eraserMode));
  };

  const onToolClick = (id: ActiveTool, e: React.MouseEvent) => {
    const kind = taps.current.tap(id, e.clientX, e.clientY, performance.now());
    equip(id);
    if (kind === "double") openSpecs();
    else if (id !== tool) closeSpecs();
  };

  // Tapping anywhere outside the palette dock (e.g. to write) dismisses the specs.
  useEffect(() => {
    if (!specsOpen) return;
    const away = (e: PointerEvent) => {
      if (dock.current?.contains(e.target as Node) || (e.target as HTMLElement).closest?.(".tool-pill")) return;
      closeSpecs();
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && closeSpecs();
    document.addEventListener("pointerdown", away, true);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", away, true); document.removeEventListener("keydown", esc); };
  }, [specsOpen, closeSpecs]);

  return (
    <div className="palette-dock" ref={dock}>
      {flash && (
        <div key={flash.id} className="tool-flash" role="status" aria-live="polite">
          <Icon name={TOOL_META[tool].icon} size={18} />
          <span>{flash.text}</span>
          <small>double-tap for options</small>
        </div>
      )}
      {specsOpen && !collapsed && <ToolSpecs />}
      {collapsed ? (
        <div className="palette palette-collapsed">
          <button className="palette-tool on" aria-label={`Show tools (current: ${TOOL_META[tool].name})`} onClick={() => setCollapsed(false)}>
            <Icon name={TOOL_META[tool].icon} size={22} />
          </button>
        </div>
      ) : (
        <div className="palette" role="toolbar" aria-label="Drawing tools">
          <div className="palette-tools">
            {ORDER.map((id) => {
              const active = tool === id;
              return (
                <button
                  key={id}
                  className={`palette-tool${active ? " on" : ""}`}
                  aria-label={TOOL_META[id].name}
                  aria-pressed={active}
                  title={`${TOOL_META[id].name} — double-tap for options`}
                  onClick={(e) => onToolClick(id, e)}
                >
                  <Icon name={TOOL_META[id].icon} size={22} />
                  {active && <i className="tool-dot" />}
                </button>
              );
            })}
            <span className="palette-sep" />
            <label className="palette-tool" aria-label="Insert picture" title="Insert a picture from your photos or files">
              <Icon name="image" size={22} />
              <input type="file" accept="image/*" hidden aria-label="Choose picture" onChange={(e) => { const f = e.target.files?.[0]; if (f) onInsertImage(f); e.target.value = ""; }} />
            </label>
            <button className={`palette-tool${rulerOn ? " on" : ""}`} aria-label="Ruler" aria-pressed={rulerOn} title="Ruler: draw along its edge for straight lines" onClick={toggleRuler}><Icon name="ruler" size={22} /></button>
            <button className="palette-tool" aria-label="Hide tools" onClick={() => { closeSpecs(); setCollapsed(true); }}><Icon name="chevronDown" size={20} /></button>
          </div>
        </div>
      )}
    </div>
  );
}
