import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { SortOption } from "../core/sorting";
import type { PalmMode } from "../ink/palm";
import { DEFAULT_SCRIBBLE, type ScribbleSettings } from "../ink/scribble";
import type { TemplateKind } from "../notebook/templates";

export type Appearance = "system" | "light" | "dark";

export interface Settings {
  appearance: Appearance;
  accent: string;
  sort: SortOption;
  defaultTemplate: TemplateKind;
  /** If true, a single finger draws (two fingers still pan/zoom). Default: Pencil draws, fingers navigate. */
  fingerDraws: boolean;
  /** Wrist / palm rejection for finger touches while writing with the Pencil. */
  palmRejection: PalmMode;
  /** Shows what the device reports for every touch/pen event (for troubleshooting gestures). */
  showDiagnostics: boolean;
  /** Stroke smoothing (stabilization), 0 = raw ... 1 = strongest. */
  stabilization: number;
  /** Hold the Pencil still at the end of a rough shape to turn it into a clean one. */
  holdToSnap: boolean;
  /** Scribble-to-Erase behavior. */
  scribble: ScribbleSettings;
  setScribble: (patch: Partial<ScribbleSettings>) => void;
  set: (patch: Partial<Omit<Settings, "set" | "setScribble">>) => void;
}

export const ACCENTS = ["#3B5BDB", "#0CA678", "#E8590C", "#C2255C", "#9C36B5", "#495057"];

export const useSettings = create<Settings>()(
  persist(
    (set) => ({
      appearance: "system",
      accent: "#3B5BDB",
      sort: "modified",
      defaultTemplate: "lined",
      fingerDraws: false,
      palmRejection: "standard",
      showDiagnostics: false,
      holdToSnap: true,
      stabilization: 0.5,
      scribble: DEFAULT_SCRIBBLE,
      setScribble: (patch) => set((st) => ({ scribble: { ...st.scribble, ...patch } })),
      set: (patch) => set(patch)
    }),
    { name: "mathstylus.settings", version: 1 }
  )
);

/** Applies appearance + accent to <html>. Call from an effect whenever they change. */
export function applyTheme(appearance: Appearance, accent: string): void {
  const root = document.documentElement;
  if (appearance === "system") root.removeAttribute("data-theme");
  else root.setAttribute("data-theme", appearance);
  root.style.setProperty("--accent", accent);
}
