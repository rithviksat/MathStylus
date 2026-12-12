import { useState } from "react";
import { HIGHLIGHT_COLORS, INK_COLORS, useTool } from "../ink/toolState";
import type { ActiveTool, InkTool } from "../ink/types";
import { Icon, type IconName } from "../ui/Icon";

const TOOLS: { id: ActiveTool; icon: IconName; label: string }[] = [
  { id: "pen", icon: "pen", label: "Pen" },
  { id: "pencil", icon: "pencil", label: "Pencil" },
  { id: "highlighter", icon: "highlighter", label: "Highlighter" },
  { id: "eraser", icon: "eraser", label: "Eraser" },
  { id: "lasso", icon: "lasso", label: "Lasso select" },
  { id: "laser", icon: "laser", label: "Laser pointer" },
  { id: "hand", icon: "hand", label: "Hand (move page)" }
];

const LASER_COLORS = ["#FF3B30", "#30D158", "#0A84FF", "#FFD60A", "#BF5AF2"];

function Swatches({ colors, value, onPick }: { colors: string[]; value: string; onPick: (c: string) => void }) {
  return (
    <>
      {colors.map((c) => (
        <button key={c} className={`dot${value.toLowerCase() === c.toLowerCase() ? " on" : ""}`} style={{ background: c }} aria-label={`Color ${c}`} aria-pressed={value.toLowerCase() === c.toLowerCase()} onClick={() => onPick(c)} />
      ))}
    </>
  );
}

export function ToolPalette() {
  const t = useTool();
  const [collapsed, setCollapsed] = useState(false);
  const isInk = t.tool === "pen" || t.tool === "pencil" || t.tool === "highlighter";
  const ink = isInk ? (t[t.tool as InkTool]) : null;

  if (collapsed) {
    return (
      <div className="palette palette-collapsed">
        <button className="palette-tool on" aria-label="Show tools" onClick={() => setCollapsed(false)}>
          <Icon name={TOOLS.find((x) => x.id === t.tool)?.icon ?? "pen"} size={22} />
        </button>
      </div>
    );
  }

  return (
    <div className="palette" role="toolbar" aria-label="Drawing tools">
      <div className="palette-tools">
        {TOOLS.map((x) => (
          <button key={x.id} className={`palette-tool${t.tool === x.id ? " on" : ""}`} aria-label={x.label} aria-pressed={t.tool === x.id} title={x.label} onClick={() => t.setTool(x.id)}>
            <Icon name={x.icon} size={22} />
          </button>
        ))}
        <span className="palette-sep" />
        <button className="palette-tool" aria-label="Hide tools" onClick={() => setCollapsed(true)}><Icon name="chevronDown" size={20} /></button>
      </div>

      {isInk && ink && (
        <div className="palette-opts">
          <div className="palette-row">
            <Swatches colors={t.tool === "highlighter" ? HIGHLIGHT_COLORS : INK_COLORS} value={ink.color} onPick={(c) => t.updateInk(t.tool as InkTool, { color: c })} />
            {t.recentColors.length > 0 && t.tool !== "highlighter" && <span className="palette-sep" />}
            {t.tool !== "highlighter" && <Swatches colors={t.recentColors.filter((c) => !INK_COLORS.includes(c.toUpperCase())).slice(0, 4)} value={ink.color} onPick={(c) => t.updateInk(t.tool as InkTool, { color: c })} />}
            <label className="dot custom" aria-label="Custom color"><input type="color" value={ink.color} onChange={(e) => t.updateInk(t.tool as InkTool, { color: e.target.value.toUpperCase() })} /></label>
          </div>
          <div className="palette-row">
            <label className="slider"><span>Size</span>
              <input type="range" min={t.tool === "highlighter" ? 6 : 0.6} max={t.tool === "highlighter" ? 36 : 10} step={0.2} value={ink.width} onChange={(e) => t.updateInk(t.tool as InkTool, { width: Number(e.target.value) })} aria-label="Stroke size" />
              <i className="preview-dot" style={{ width: Math.max(4, Math.min(22, ink.width * (t.tool === "highlighter" ? 0.7 : 2))), height: Math.max(4, Math.min(22, ink.width * (t.tool === "highlighter" ? 0.7 : 2))), background: ink.color, opacity: ink.opacity }} />
            </label>
            <label className="slider"><span>Opacity</span>
              <input type="range" min={0.15} max={1} step={0.05} value={ink.opacity} onChange={(e) => t.updateInk(t.tool as InkTool, { opacity: Number(e.target.value) })} aria-label="Opacity" />
            </label>
          </div>
          <div className="palette-row">
            {t.favorites.map((f, i) => (
              <button key={i} className="fav" title={`${f.name} (touch and hold to remove)`} onClick={() => t.applyFavorite(i)} onContextMenu={(e) => { e.preventDefault(); t.removeFavorite(i); }}>
                <i style={{ background: f.settings.color, width: Math.max(4, Math.min(14, f.settings.width * 1.6)), height: Math.max(4, Math.min(14, f.settings.width * 1.6)) }} />
              </button>
            ))}
            <button className="btn btn-ghost small" onClick={() => t.saveFavorite(`${t.tool} ${t.favorites.length + 1}`, t.tool as InkTool)}>
              <Icon name="star" size={14} />Save as preset
            </button>
          </div>
        </div>
      )}

      {t.tool === "eraser" && (
        <div className="palette-opts">
          <div className="palette-row">
            <div className="segmented" role="radiogroup" aria-label="Eraser type">
              <button role="radio" aria-checked={t.eraserMode === "stroke"} className={t.eraserMode === "stroke" ? "on" : ""} onClick={() => t.setEraser({ eraserMode: "stroke" })}>Whole stroke</button>
              <button role="radio" aria-checked={t.eraserMode === "partial"} className={t.eraserMode === "partial" ? "on" : ""} onClick={() => t.setEraser({ eraserMode: "partial" })}>Part of stroke</button>
            </div>
            <label className="slider"><span>Size</span>
              <input type="range" min={3} max={30} step={1} value={t.eraserSize} onChange={(e) => t.setEraser({ eraserSize: Number(e.target.value) })} aria-label="Eraser size" />
            </label>
          </div>
        </div>
      )}

      {t.tool === "laser" && (
        <div className="palette-opts">
          <div className="palette-row">
            <Swatches colors={LASER_COLORS} value={t.laserColor} onPick={(c) => t.setLaser({ laserColor: c })} />
            <label className="slider"><span>Size</span>
              <input type="range" min={3} max={16} step={1} value={t.laserSize} onChange={(e) => t.setLaser({ laserSize: Number(e.target.value) })} aria-label="Laser size" />
            </label>
          </div>
          <p className="palette-hint">The laser trail fades away and is never saved to the page.</p>
        </div>
      )}

      {t.tool === "lasso" && <div className="palette-opts"><p className="palette-hint">Draw around handwriting to select it, then move, resize, rotate, copy or delete it.</p></div>}
      {t.tool === "hand" && <div className="palette-opts"><p className="palette-hint">Drag with the Pencil to move around the page. Fingers always scroll and pinch-zoom.</p></div>}
    </div>
  );
}
