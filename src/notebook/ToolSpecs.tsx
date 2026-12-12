import { useSettings } from "../app/settings";
import { HIGHLIGHT_COLORS, INK_COLORS, useTool } from "../ink/toolState";
import type { TextData } from "../db/db";
import { SHAPE_LABELS, type ShapeKind } from "../ink/shapes";
import { FONT_FAMILIES } from "./objectsUi";
import { TOOL_META, toolTitle, useToolUi } from "../ink/toolUi";
import type { InkTool } from "../ink/types";
import { Icon } from "../ui/Icon";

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

/** Live preview of what the tool will draw with the current settings. */
function Preview({ color, width, opacity, highlighter }: { color: string; width: number; opacity: number; highlighter?: boolean }) {
  const w = highlighter ? Math.min(30, width * 0.9) : Math.max(1.2, Math.min(18, width * 2.2));
  return (
    <svg className="spec-preview" viewBox="0 0 220 56" aria-label="Stroke preview" role="img">
      <path d="M10 38 C 45 6, 80 62, 118 30 S 186 14, 210 30" fill="none" stroke={color} strokeWidth={w} strokeLinecap="round" opacity={opacity} />
    </svg>
  );
}

/** The specifications panel for the equipped tool. Opened by double-tapping a tool (or tapping the tool pill). */
export function ToolSpecs() {
  const t = useTool();
  const close = useToolUi((s) => s.closeSpecs);
  const meta = TOOL_META[t.tool];
  const isInk = t.tool === "pen" || t.tool === "pencil" || t.tool === "highlighter" || t.tool === "shape";
  const isShape = t.tool === "shape";
  const ink = isInk ? t[t.tool as InkTool | "shape"] : null;
  const tool = t.tool as InkTool | "shape";
  const scribble = useSettings((s) => s.scribble);
  const setScribble = useSettings((s) => s.setScribble);
  const holdToSnap = useSettings((s) => s.holdToSnap);
  const stabilization = useSettings((s) => s.stabilization);
  const setSettings = useSettings((s) => s.set);

  return (
    <section className="tool-specs" role="dialog" aria-label={`${meta.name} options`}>
      <header className="spec-head">
        <span className="spec-icon"><Icon name={meta.icon} size={20} /></span>
        <div className="spec-title"><strong>{toolTitle(t.tool, t.eraserMode)}</strong><small>{meta.hint}</small></div>
        <button className="icon-btn small" aria-label="Close options" onClick={close}><Icon name="x" size={18} /></button>
      </header>

      {isInk && ink && (
        <>
          <Preview color={ink.color} width={ink.width} opacity={ink.opacity} highlighter={t.tool === "highlighter"} />
          {isShape && (
            <div className="spec-row" role="radiogroup" aria-label="Shape">
              <div className="segmented wrap">
                {(Object.keys(SHAPE_LABELS) as ShapeKind[]).map((k) => (
                  <button key={k} role="radio" aria-checked={t.shapeKind === k} className={t.shapeKind === k ? "on" : ""} onClick={() => t.setShapeKind(k)}>{SHAPE_LABELS[k]}</button>
                ))}
              </div>
            </div>
          )}
          <div className="spec-row">
            <Swatches colors={t.tool === "highlighter" ? HIGHLIGHT_COLORS : INK_COLORS} value={ink.color} onPick={(c) => t.updateInk(tool, { color: c })} />
            <label className="dot custom" aria-label="Custom color"><input type="color" value={ink.color} onChange={(e) => t.updateInk(tool, { color: e.target.value.toUpperCase() })} /></label>
          </div>
          {t.tool !== "highlighter" && t.recentColors.length > 0 && (
            <div className="spec-row"><span className="spec-label">Recent</span><Swatches colors={t.recentColors.slice(0, 6)} value={ink.color} onPick={(c) => t.updateInk(tool, { color: c })} /></div>
          )}
          <label className="spec-slider"><span>Size</span>
            <input type="range" min={t.tool === "highlighter" ? 6 : 0.6} max={t.tool === "highlighter" ? 36 : 10} step={0.2} value={ink.width} onChange={(e) => t.updateInk(tool, { width: Number(e.target.value) })} aria-label="Stroke size" />
            <output>{ink.width.toFixed(1)}</output>
          </label>
          <label className="spec-slider"><span>Opacity</span>
            <input type="range" min={0.15} max={1} step={0.05} value={ink.opacity} onChange={(e) => t.updateInk(tool, { opacity: Number(e.target.value) })} aria-label="Opacity" />
            <output>{Math.round(ink.opacity * 100)}%</output>
          </label>
          {!isShape && (
            <label className="spec-slider"><span>Smoothing</span>
              <input type="range" min={0} max={1} step={0.05} value={stabilization} onChange={(e) => setSettings({ stabilization: Number(e.target.value) })} aria-label="Stroke smoothing" />
              <output>{Math.round(stabilization * 100)}%</output>
            </label>
          )}
          {!isShape && (
            <label className="spec-toggle">
              <span><strong>Hold to snap shapes</strong><small>Hold still after drawing a rough shape to clean it up.</small></span>
              <span className="switch"><input type="checkbox" role="switch" aria-label="Hold to snap shapes" checked={holdToSnap} onChange={(e) => setSettings({ holdToSnap: e.target.checked })} /><span /></span>
            </label>
          )}
          {t.tool !== "highlighter" && !isShape && (
            <label className="spec-toggle">
              <span><strong>Scribble to erase</strong><small>Scribble over writing to erase it. Settings has more options.</small></span>
              <span className="switch"><input type="checkbox" role="switch" aria-label="Scribble to erase" checked={scribble.enabled} onChange={(e) => setScribble({ enabled: e.target.checked })} /><span /></span>
            </label>
          )}
          {!isShape && <div className="spec-row">
            <span className="spec-label">Presets</span>
            {t.favorites.map((f, i) => (
              <button key={i} className="fav" title={`${f.name} — tap to use, touch and hold to remove`} onClick={() => t.applyFavorite(i)} onContextMenu={(e) => { e.preventDefault(); t.removeFavorite(i); }}>
                <i style={{ background: f.settings.color, width: Math.max(4, Math.min(14, f.settings.width * 1.6)), height: Math.max(4, Math.min(14, f.settings.width * 1.6)) }} />
              </button>
            ))}
            <button className="btn btn-secondary small" onClick={() => t.saveFavorite(`${meta.name} ${t.favorites.length + 1}`, tool as InkTool)}><Icon name="star" size={14} />Save preset</button>
          </div>}
        </>
      )}

      {t.tool === "eraser" && (
        <>
          <div className="spec-row">
            <div className="segmented" role="radiogroup" aria-label="Eraser type">
              <button role="radio" aria-checked={t.eraserMode === "stroke"} className={t.eraserMode === "stroke" ? "on" : ""} onClick={() => t.setEraser({ eraserMode: "stroke" })}>Whole stroke</button>
              <button role="radio" aria-checked={t.eraserMode === "partial"} className={t.eraserMode === "partial" ? "on" : ""} onClick={() => t.setEraser({ eraserMode: "partial" })}>Part of stroke</button>
            </div>
          </div>
          <label className="spec-slider"><span>Size</span>
            <input type="range" min={3} max={30} step={1} value={t.eraserSize} onChange={(e) => t.setEraser({ eraserSize: Number(e.target.value) })} aria-label="Eraser size" />
            <output>{t.eraserSize}</output>
          </label>
        </>
      )}

      {t.tool === "text" && (
        <>
          <div className="spec-preview text-sample" style={{ fontFamily: FONT_FAMILIES[t.textStyle.fontKey].css, fontSize: Math.min(34, t.textStyle.fontSize), color: t.textStyle.color, fontWeight: t.textStyle.bold ? 700 : 400, fontStyle: t.textStyle.italic ? "italic" : "normal", textAlign: t.textStyle.align }}>The quick brown fox</div>
          <label className="spec-slider"><span>Size</span>
            <input type="range" min={8} max={96} step={1} value={t.textStyle.fontSize} onChange={(e) => t.setTextStyle({ fontSize: Number(e.target.value) })} aria-label="Text size" />
            <output>{t.textStyle.fontSize}</output>
          </label>
          <div className="spec-row">
            <select aria-label="Font" value={t.textStyle.fontKey} onChange={(e) => t.setTextStyle({ fontKey: e.target.value as TextData["fontKey"] })}>
              {(Object.keys(FONT_FAMILIES) as TextData["fontKey"][]).map((k) => <option key={k} value={k}>{FONT_FAMILIES[k].label}</option>)}
            </select>
            <button className={`btn btn-secondary small${t.textStyle.bold ? " pressed" : ""}`} aria-pressed={t.textStyle.bold} onClick={() => t.setTextStyle({ bold: !t.textStyle.bold })}><b>B</b></button>
            <button className={`btn btn-secondary small${t.textStyle.italic ? " pressed" : ""}`} aria-pressed={t.textStyle.italic} onClick={() => t.setTextStyle({ italic: !t.textStyle.italic })}><i>I</i></button>
          </div>
          <div className="spec-row"><Swatches colors={INK_COLORS} value={t.textStyle.color} onPick={(c) => t.setTextStyle({ color: c })} /></div>
        </>
      )}

      {t.tool === "laser" && (
        <>
          <div className="spec-row"><Swatches colors={LASER_COLORS} value={t.laserColor} onPick={(c) => t.setLaser({ laserColor: c })} /></div>
          <label className="spec-slider"><span>Size</span>
            <input type="range" min={3} max={16} step={1} value={t.laserSize} onChange={(e) => t.setLaser({ laserSize: Number(e.target.value) })} aria-label="Laser size" />
            <output>{t.laserSize}</output>
          </label>
        </>
      )}
    </section>
  );
}
