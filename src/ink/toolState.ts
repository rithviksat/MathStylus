import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { TextData } from "../db/db";
import type { ShapeKind } from "./shapes";
import type { ActiveTool, InkTool } from "./types";

export interface PenSettings { color: string; width: number; opacity: number }
export type EraserMode = "stroke" | "partial";

export interface ToolState {
  tool: ActiveTool;
  /** Last ink tool used, so tapping the active ink tool again opens its options. */
  pen: PenSettings;
  pencil: PenSettings;
  highlighter: PenSettings;
  shape: PenSettings;
  shapeKind: ShapeKind;
  /** Default look of new text boxes (follows whatever you last chose). */
  textStyle: Omit<TextData, "text">;
  eraserMode: EraserMode;
  eraserSize: number; // page units (radius)
  laserColor: string;
  laserSize: number;
  recentColors: string[];
  favorites: { name: string; tool: InkTool; settings: PenSettings }[];
  setTool: (t: ActiveTool) => void;
  updateInk: (tool: InkTool | "shape", patch: Partial<PenSettings>) => void;
  setShapeKind: (kind: ShapeKind) => void;
  setTextStyle: (patch: Partial<Omit<TextData, "text">>) => void;
  setEraser: (patch: Partial<Pick<ToolState, "eraserMode" | "eraserSize">>) => void;
  setLaser: (patch: Partial<Pick<ToolState, "laserColor" | "laserSize">>) => void;
  addRecentColor: (hex: string) => void;
  saveFavorite: (name: string, tool: InkTool) => void;
  applyFavorite: (index: number) => void;
  removeFavorite: (index: number) => void;
}

export const INK_COLORS = ["#1C1C1E", "#3B5BDB", "#E03131", "#2F9E44", "#F08C00", "#9C36B5", "#0CA678", "#868E96"];
export const HIGHLIGHT_COLORS = ["#FFD43B", "#69DB7C", "#74C0FC", "#FFA8A8", "#D0BFFF", "#FFC078"];

export const useTool = create<ToolState>()(
  persist(
    (set, get) => ({
      tool: "pen",
      pen: { color: "#1C1C1E", width: 2.2, opacity: 1 },
      pencil: { color: "#495057", width: 1.6, opacity: 0.85 },
      highlighter: { color: "#FFD43B", width: 16, opacity: 0.38 },
      shape: { color: "#1C1C1E", width: 2.2, opacity: 1 },
      shapeKind: "rectangle",
      textStyle: { fontSize: 20, color: "#1C1C1E", bold: false, italic: false, align: "left", fontKey: "sans" },
      eraserMode: "stroke",
      eraserSize: 9,
      laserColor: "#FF3B30",
      laserSize: 7,
      recentColors: [],
      favorites: [],
      setTool: (tool) => set({ tool }),
      updateInk: (tool, patch) => set({ [tool]: { ...get()[tool], ...patch } } as Partial<ToolState>),
      setEraser: (patch) => set(patch),
      setLaser: (patch) => set(patch),
      setShapeKind: (kind) => set({ shapeKind: kind }),
      setTextStyle: (patch) => set({ textStyle: { ...get().textStyle, ...patch } }),
      addRecentColor: (hex) => set({ recentColors: [hex, ...get().recentColors.filter((c) => c !== hex)].slice(0, 8) }),
      saveFavorite: (name, tool) => set({ favorites: [...get().favorites, { name, tool, settings: { ...get()[tool] } }].slice(-6) }),
      applyFavorite: (index) => {
        const f = get().favorites[index];
        if (f) set({ tool: f.tool, [f.tool]: { ...f.settings } } as Partial<ToolState>);
      },
      removeFavorite: (index) => set({ favorites: get().favorites.filter((_, i) => i !== index) })
    }),
    { name: "mathstylus.tools", version: 1 }
  )
);
