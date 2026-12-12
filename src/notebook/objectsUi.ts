import { create } from "zustand";
import type { TextData } from "../db/db";

interface ObjectsUi {
  selectedId: string | null;
  editingId: string | null;
  select: (id: string | null) => void;
  edit: (id: string | null) => void;
  clear: () => void;
}

export const useObjects = create<ObjectsUi>((set) => ({
  selectedId: null,
  editingId: null,
  select: (id) => set((s) => ({ selectedId: id, editingId: s.editingId === id ? s.editingId : null })),
  edit: (id) => set({ editingId: id, selectedId: id }),
  clear: () => set({ selectedId: null, editingId: null })
}));

export const FONT_FAMILIES: Record<TextData["fontKey"], { label: string; css: string }> = {
  sans: { label: "Sans", css: '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Helvetica Neue", Arial, sans-serif' },
  serif: { label: "Serif", css: 'ui-serif, "New York", Georgia, "Times New Roman", serif' },
  rounded: { label: "Rounded", css: 'ui-rounded, "SF Pro Rounded", "Arial Rounded MT Bold", system-ui, sans-serif' },
  mono: { label: "Mono", css: 'ui-monospace, "SF Mono", Menlo, Consolas, monospace' },
  hand: { label: "Handwritten", css: '"Bradley Hand", "Marker Felt", "Segoe Print", "Comic Sans MS", cursive' }
};
