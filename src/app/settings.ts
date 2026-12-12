import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { SortOption } from "../core/sorting";
import type { PalmMode } from "../ink/palm";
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
  set: (patch: Partial<Omit<Settings, "set">>) => void;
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
