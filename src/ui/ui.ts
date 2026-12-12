import { create } from "zustand";

export type Sheet =
  | { kind: "folder"; mode: "create"; parentId: string | null }
  | { kind: "folder"; mode: "edit"; id: string }
  | { kind: "notebook"; mode: "create"; folderId: string | null }
  | { kind: "notebook"; mode: "edit"; id: string }
  | { kind: "move"; target: "folder" | "notebook"; id: string }
  | { kind: "pagePaper"; pageId: string }
  | { kind: "renamePage"; pageId: string }
  | { kind: "movePages"; notebookId: string; pageIds: string[] };

export interface ConfirmRequest {
  title: string;
  message: string;
  confirmLabel: string;
  destructive?: boolean;
  /** Captured by value when the dialog is created, so dismissing it can never change what gets deleted. */
  onConfirm: () => void | Promise<void>;
}

interface UIState {
  sheet: Sheet | null;
  confirm: ConfirmRequest | null;
  toast: { id: number; text: string } | null;
  openSheet: (s: Sheet) => void;
  closeSheet: () => void;
  ask: (c: ConfirmRequest) => void;
  dismissConfirm: () => void;
  showToast: (text: string) => void;
}

let toastId = 0;

export const useUI = create<UIState>((set) => ({
  sheet: null,
  confirm: null,
  toast: null,
  openSheet: (sheet) => set({ sheet }),
  closeSheet: () => set({ sheet: null }),
  ask: (confirm) => set({ confirm }),
  dismissConfirm: () => set({ confirm: null }),
  showToast: (text) => {
    const id = ++toastId;
    set({ toast: { id, text } });
    setTimeout(() => set((s) => (s.toast?.id === id ? { toast: null } : s)), 2600);
  }
}));
