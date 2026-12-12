import { useEffect, useRef, useState } from "react";
import { ACCENTS, useSettings, type Appearance } from "../app/settings";
import { exportBackup, parseBackup, restoreBackup, saveBlob } from "../db/backup";
import { requestPersistentStorage } from "../db/db";
import { SORT_LABELS, type SortOption } from "../core/sorting";
import { PALM_LABELS, type PalmMode } from "../ink/palm";
import { SCRIBBLE_MODE_LABELS, type ScribbleMode } from "../ink/scribble";
import { TEMPLATE_KINDS, TEMPLATE_LABELS, type TemplateKind } from "../notebook/templates";
import { useUI } from "../ui/ui";
import { Icon } from "../ui/Icon";

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="settings-group"><h2>{title}</h2><div className="settings-card">{children}</div></section>;
}
function Row({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return <div className="settings-row"><div className="settings-label"><strong>{label}</strong>{hint && <small>{hint}</small>}</div><div className="settings-control">{children}</div></div>;
}

export function SettingsScreen() {
  const s = useSettings();
  const fileInput = useRef<HTMLInputElement>(null);
  const [usage, setUsage] = useState<string>("");
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void (async () => {
      try {
        const est = await navigator.storage?.estimate?.();
        if (est?.usage != null) setUsage(`${(est.usage / 1024 / 1024).toFixed(1)} MB used`);
        setPersisted((await navigator.storage?.persisted?.()) ?? null);
      } catch { /* unsupported */ }
    })();
  }, []);

  const backup = async () => {
    setBusy(true);
    try {
      const file = await exportBackup();
      const stamp = new Date().toISOString().slice(0, 10);
      await saveBlob(new Blob([JSON.stringify(file)], { type: "application/json" }), `MathStylus-backup-${stamp}.json`);
    } finally { setBusy(false); }
  };

  const restore = async (f: File | undefined) => {
    if (!f) return;
    const check = parseBackup(await f.text());
    if (!check.ok) { useUI.getState().showToast(check.reason); return; }
    const { file } = check;
    useUI.getState().ask({
      title: "Restore this backup?",
      message: `This replaces everything currently in MathStylus with the backup (${file.notebooks.length} notebooks, ${file.pages.length} pages, made ${new Date(file.exportedAt).toLocaleString()}). This cannot be undone — make a backup first if unsure.`,
      confirmLabel: "Restore",
      destructive: true,
      onConfirm: async () => { await restoreBackup(file); useUI.getState().showToast("Backup restored"); }
    });
  };

  return (
    <div className="content">
      <header className="page-header"><div className="page-header-text"><h1 className="page-title">Settings</h1></div></header>
      <div className="settings">
        <Group title="Appearance">
          <Row label="Mode">
            <div className="segmented" role="radiogroup" aria-label="Appearance">
              {(["system", "light", "dark"] as Appearance[]).map((a) => <button key={a} role="radio" aria-checked={s.appearance === a} className={s.appearance === a ? "on" : ""} onClick={() => s.set({ appearance: a })}>{a[0]!.toUpperCase() + a.slice(1)}</button>)}
            </div>
          </Row>
          <Row label="Accent color">
            <div className="swatches">{ACCENTS.map((c) => <button key={c} className={`swatch${s.accent === c ? " on" : ""}`} style={{ background: c }} aria-label={`Accent ${c}`} aria-pressed={s.accent === c} onClick={() => s.set({ accent: c })}>{s.accent === c && <Icon name="check" size={16} />}</button>)}</div>
          </Row>
        </Group>

        <Group title="Writing">
          <Row label="Draw with finger" hint="Off (recommended): the Apple Pencil writes, fingers scroll and pinch-zoom. On: one finger writes, two fingers scroll and zoom.">
            <label className="switch"><input type="checkbox" checked={s.fingerDraws} onChange={(e) => s.set({ fingerDraws: e.target.checked })} /><span /></label>
          </Row>
        </Group>

        <Group title="Stroke smoothing">
          <Row label="Smoothing" hint="Steadies your handwriting so lines come out smooth instead of bumpy. Higher = smoother (and a touch more lag). 0 = exactly what the Pencil reports.">
            <input type="range" min={0} max={1} step={0.05} value={s.stabilization} aria-label="Stroke smoothing" onChange={(e) => s.set({ stabilization: Number(e.target.value) })} />
            <output>{Math.round(s.stabilization * 100)}%</output>
          </Row>
        </Group>

        <Group title="Shapes and ruler">
          <Row label="Hold to snap shapes" hint="Draw a rough circle, rectangle, triangle or line and hold the Pencil still for half a second: it becomes a clean shape. You can undo it.">
            <label className="switch"><input type="checkbox" role="switch" aria-label="Hold to snap shapes" checked={s.holdToSnap} onChange={(e) => s.set({ holdToSnap: e.target.checked })} /><span /></label>
          </Row>
        </Group>

        <Group title="Palm and wrist rejection">
          <Row label="Palm rejection" hint={PALM_LABELS[s.palmRejection].hint}>
            <div className="segmented" role="radiogroup" aria-label="Palm rejection">
              {(["off", "standard", "strict"] as PalmMode[]).map((m) => <button key={m} role="radio" aria-checked={s.palmRejection === m} className={s.palmRejection === m ? "on" : ""} onClick={() => s.set({ palmRejection: m })}>{PALM_LABELS[m].name}</button>)}
            </div>
          </Row>
          <Row label="Show input diagnostics" hint="Troubleshooting: shows what the iPad reports for each touch and Pencil event while you use a notebook.">
            <label className="switch"><input type="checkbox" checked={s.showDiagnostics} onChange={(e) => s.set({ showDiagnostics: e.target.checked })} /><span /></label>
          </Row>
        </Group>

        <Group title="Scribble to Erase">
          <Row label="Scribble to erase" hint="Scribble back and forth over handwriting with the Pencil to erase it. If nothing is under the scribble, it stays as ink. Every erase can be undone.">
            <label className="switch"><input type="checkbox" role="switch" aria-label="Enable scribble to erase" checked={s.scribble.enabled} onChange={(e) => s.setScribble({ enabled: e.target.checked })} /><span /></label>
          </Row>
          <Row label="What it erases" hint="Smart erases a whole word or drawing when you scribble over most of it, and only the strokes you cross when you scribble over a part.">
            <select aria-label="Scribble erase mode" value={s.scribble.mode} onChange={(e) => s.setScribble({ mode: e.target.value as ScribbleMode })}>
              {(Object.keys(SCRIBBLE_MODE_LABELS) as ScribbleMode[]).map((m) => <option key={m} value={m}>{SCRIBBLE_MODE_LABELS[m]}</option>)}
            </select>
          </Row>
          <Row label="Group strokes automatically" hint="Off = always erase only the strokes your scribble crosses.">
            <label className="switch"><input type="checkbox" role="switch" aria-label="Automatic word grouping" checked={s.scribble.autoGrouping} onChange={(e) => s.setScribble({ autoGrouping: e.target.checked })} /><span /></label>
          </Row>
          <Row label="Sensitivity" hint="Higher = a shorter scribble is enough. Lower = fewer accidental erases.">
            <input type="range" min={0.5} max={1.5} step={0.1} value={s.scribble.sensitivity} aria-label="Scribble sensitivity" onChange={(e) => s.setScribble({ sensitivity: Number(e.target.value) })} />
            <output>{s.scribble.sensitivity.toFixed(1)}</output>
          </Row>
          <Row label="Minimum scribble length" hint="Shorter movements are treated as ordinary writing.">
            <input type="range" min={20} max={200} step={5} value={s.scribble.minMovement} aria-label="Minimum scribble length" onChange={(e) => s.setScribble({ minMovement: Number(e.target.value) })} />
            <output>{s.scribble.minMovement}</output>
          </Row>
        </Group>

        <Group title="Notebooks">
          <Row label="Default paper"><select value={s.defaultTemplate} onChange={(e) => s.set({ defaultTemplate: e.target.value as TemplateKind })}>{TEMPLATE_KINDS.map((k) => <option key={k} value={k}>{TEMPLATE_LABELS[k]}</option>)}</select></Row>
          <Row label="Default sort"><select value={s.sort} onChange={(e) => s.set({ sort: e.target.value as SortOption })}>{(Object.keys(SORT_LABELS) as SortOption[]).map((k) => <option key={k} value={k}>{SORT_LABELS[k]}</option>)}</select></Row>
        </Group>

        <Group title="Backup & storage">
          <Row label="Back up everything" hint="Saves all notebooks, pages and handwriting into one file you can keep in Files or iCloud Drive. Do this regularly.">
            <button className="btn btn-primary" disabled={busy} onClick={() => void backup()}><Icon name="download" size={18} />Back Up</button>
          </Row>
          <Row label="Restore from backup" hint="Replaces the current library with a backup file.">
            <button className="btn btn-secondary" onClick={() => fileInput.current?.click()}><Icon name="upload" size={18} />Choose File…</button>
            <input ref={fileInput} type="file" accept="application/json,.json" hidden onChange={(e) => { void restore(e.target.files?.[0]); e.target.value = ""; }} />
          </Row>
          <Row label="Protected storage" hint={persisted ? "Your notebooks are protected from automatic cleanup." : "Ask Safari to keep your data. Installed home-screen apps are normally protected already."}>
            {persisted ? <span className="pill ok"><Icon name="check" size={14} />On</span> : <button className="btn btn-secondary" onClick={async () => setPersisted(await requestPersistentStorage())}>Request</button>}
          </Row>
          {usage && <Row label="Space used">{usage}</Row>}
        </Group>

        <Group title="Privacy & offline">
          <p className="settings-note"><Icon name="check" size={16} /> Everything stays on this iPad. No account, no server, no tracking. After the first load MathStylus works without internet.</p>
        </Group>
      </div>
    </div>
  );
}
