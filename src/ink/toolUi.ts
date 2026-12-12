import { create } from "zustand";
import type { IconName } from "../ui/Icon";
import { SHAPE_LABELS } from "./shapes";
import { useTool, type EraserMode } from "./toolState";
import type { ActiveTool } from "./types";

export const TOOL_META: Record<ActiveTool, { name: string; icon: IconName; hint: string }> = {
  pen: { name: "Pen", icon: "pen", hint: "Smooth ink that gets thicker with pressure." },
  pencil: { name: "Pencil", icon: "pencil", hint: "Thin, light lines like graphite." },
  highlighter: { name: "Highlighter", icon: "highlighter", hint: "Wide see-through ink that sits under your writing." },
  eraser: { name: "Eraser", icon: "eraser", hint: "Rub over ink to remove it." },
  lasso: { name: "Lasso select", icon: "lasso", hint: "Draw around handwriting to select, move, resize or rotate it." },
  laser: { name: "Laser pointer", icon: "laser", hint: "A glowing trail that fades away. Nothing is saved." },
  hand: { name: "Hand", icon: "hand", hint: "Drag with the Pencil to move around the page." },
  shape: { name: "Shapes", icon: "shapes", hint: "Drag to draw a clean line, arrow, rectangle, ellipse or triangle." },
  text: { name: "Text", icon: "text", hint: "Tap the page to add a text box, then type." },
  select: { name: "Select", icon: "cursor", hint: "Tap a text box or picture to move, resize, edit or delete it." }
};

/** The name shown when a tool is equipped, e.g. "Eraser — whole stroke". */
export function toolTitle(tool: ActiveTool, eraserMode: EraserMode): string {
  if (tool === "shape") return `Shapes — ${SHAPE_LABELS[useTool.getState().shapeKind]}`;
  if (tool === "eraser") return `${TOOL_META.eraser.name} — ${eraserMode === "stroke" ? "whole stroke" : "part of stroke"}`;
  return TOOL_META[tool].name;
}

interface ToolUi {
  specsOpen: boolean;
  /** Transient "tool equipped" label. `id` changes every time so the fade animation restarts. */
  flash: { id: number; text: string } | null;
  openSpecs: () => void;
  closeSpecs: () => void;
  toggleSpecs: () => void;
  flashTool: (text: string) => void;
}

let flashId = 0;

export const useToolUi = create<ToolUi>((set) => ({
  specsOpen: false,
  flash: null,
  openSpecs: () => set({ specsOpen: true }),
  closeSpecs: () => set({ specsOpen: false }),
  toggleSpecs: () => set((s) => ({ specsOpen: !s.specsOpen })),
  flashTool: (text) => {
    const id = ++flashId;
    set({ flash: { id, text } });
    setTimeout(() => set((s) => (s.flash?.id === id ? { flash: null } : s)), 1700);
  }
}));
