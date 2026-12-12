import { create } from "zustand";

/** Current zoom of the writing surface, so overlays (selection handles) can keep a constant on-screen size. */
export const useView = create<{ zoom: number }>(() => ({ zoom: 1 }));
