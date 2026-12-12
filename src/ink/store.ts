import { loadInk, saveInk } from "../db/repo";
import { deserializeStrokes, serializeStrokes } from "./serialize";
import { applyPatch, invertPatch, isEmptyPatch } from "./history";
import type { PagePatch, Stroke } from "./types";

export type InkEvent = { pageId: string; kind: "reset" } | { pageId: string; kind: "append"; strokes: Stroke[] };

const MAX_HISTORY = 300;

/**
 * In-memory ink for the pages that are open, with undo/redo and debounced, crash-safe persistence.
 * Drawing code only talks to this class; it never touches the database directly.
 */
export class InkStore {
  private pages = new Map<string, Stroke[]>();
  private loading = new Map<string, Promise<Stroke[]>>();
  private listeners = new Map<string, Set<(e: InkEvent) => void>>();
  private historyListeners = new Set<() => void>();
  private dirty = new Set<string>();
  private timers = new Map<string, ReturnType<typeof setTimeout>>();
  private undoStack: PagePatch[][] = [];
  private redoStack: PagePatch[][] = [];
  private inflight = new Set<Promise<void>>();

  constructor(
    private readonly persist: (pageId: string, data: string) => Promise<void> = saveInk,
    private readonly load: (pageId: string) => Promise<string | null> = loadInk,
    private readonly debounceMs = 700
  ) {}

  // ── reading ──
  async ensureLoaded(pageId: string): Promise<Stroke[]> {
    const have = this.pages.get(pageId);
    if (have) return have;
    let p = this.loading.get(pageId);
    if (!p) {
      p = this.load(pageId).then((raw) => {
        // An edit may have created the entry while loading; never clobber it.
        if (!this.pages.has(pageId)) this.pages.set(pageId, deserializeStrokes(raw));
        this.loading.delete(pageId);
        return this.pages.get(pageId) as Stroke[];
      });
      this.loading.set(pageId, p);
    }
    return p;
  }

  strokes(pageId: string): readonly Stroke[] {
    return this.pages.get(pageId) ?? [];
  }

  isLoaded(pageId: string): boolean {
    return this.pages.has(pageId);
  }

  // ── subscriptions ──
  subscribe(pageId: string, cb: (e: InkEvent) => void): () => void {
    let set = this.listeners.get(pageId);
    if (!set) this.listeners.set(pageId, (set = new Set()));
    set.add(cb);
    return () => { set!.delete(cb); };
  }

  subscribeHistory(cb: () => void): () => void {
    this.historyListeners.add(cb);
    return () => { this.historyListeners.delete(cb); };
  }

  private emit(e: InkEvent): void {
    this.listeners.get(e.pageId)?.forEach((cb) => cb(e));
  }

  private emitHistory(): void {
    this.historyListeners.forEach((cb) => cb());
  }

  // ── editing ──
  get canUndo(): boolean { return this.undoStack.length > 0; }
  get canRedo(): boolean { return this.redoStack.length > 0; }

  private groupBuffer: PagePatch[] | null = null;

  /**
   * Everything committed between beginGroup() and endGroup() becomes ONE undo step
   * (used for a whole eraser drag or a whole lasso move).
   */
  beginGroup(): void {
    this.groupBuffer = [];
  }

  endGroup(): void {
    const buf = this.groupBuffer;
    this.groupBuffer = null;
    if (buf && buf.length > 0) this.pushHistory(buf);
  }

  /** Applies a group of patches as ONE undoable action. */
  commit(patches: PagePatch[]): void {
    const real = patches.filter((p) => !isEmptyPatch(p));
    if (real.length === 0) return;
    this.applyAll(real);
    if (this.groupBuffer) this.groupBuffer.push(...real);
    else this.pushHistory(real);
  }

  private pushHistory(group: PagePatch[]): void {
    this.undoStack.push(group);
    if (this.undoStack.length > MAX_HISTORY) this.undoStack.shift();
    this.redoStack = [];
    this.emitHistory();
  }

  undo(): string[] {
    const group = this.undoStack.pop();
    if (!group) return [];
    const inverse = [...group].reverse().map(invertPatch);
    this.applyAll(inverse, true);
    this.redoStack.push(group);
    this.emitHistory();
    return group.map((p) => p.pageId);
  }

  redo(): string[] {
    const group = this.redoStack.pop();
    if (!group) return [];
    this.applyAll(group, true);
    this.undoStack.push(group);
    this.emitHistory();
    return group.map((p) => p.pageId);
  }

  private applyAll(patches: PagePatch[], forceReset = false): void {
    for (const patch of patches) {
      const current = this.pages.get(patch.pageId) ?? [];
      const next = applyPatch(current, patch);
      this.pages.set(patch.pageId, next);
      const pureAppend =
        !forceReset && patch.removed.length === 0 && patch.added.every((a, i) => a.index === current.length + i);
      this.emit(pureAppend ? { pageId: patch.pageId, kind: "append", strokes: patch.added.map((a) => a.stroke) } : { pageId: patch.pageId, kind: "reset" });
      this.markDirty(patch.pageId);
    }
  }

  // ── lifecycle ──
  /** A page was deleted: drop its memory, pending saves and history entries. */
  forget(pageId: string): void {
    this.pages.delete(pageId);
    this.loading.delete(pageId);
    this.dirty.delete(pageId);
    const t = this.timers.get(pageId);
    if (t) clearTimeout(t);
    this.timers.delete(pageId);
    const prune = (stack: PagePatch[][]) => stack.map((g) => g.filter((p) => p.pageId !== pageId)).filter((g) => g.length > 0);
    this.undoStack = prune(this.undoStack);
    this.redoStack = prune(this.redoStack);
    this.listeners.delete(pageId);
    this.emitHistory();
  }

  /** Drop memory for pages that scrolled far away (they are saved first). */
  async evict(pageId: string): Promise<void> {
    await this.flushPage(pageId);
    if (this.listeners.get(pageId)?.size) return;
    this.pages.delete(pageId);
  }

  private markDirty(pageId: string): void {
    this.dirty.add(pageId);
    const old = this.timers.get(pageId);
    if (old) clearTimeout(old);
    this.timers.set(pageId, setTimeout(() => void this.flushPage(pageId), this.debounceMs));
  }

  async flushPage(pageId: string): Promise<void> {
    const t = this.timers.get(pageId);
    if (t) clearTimeout(t);
    this.timers.delete(pageId);
    if (!this.dirty.has(pageId)) return;
    this.dirty.delete(pageId);
    const strokes = this.pages.get(pageId);
    if (!strokes) return;
    const job = this.persist(pageId, serializeStrokes(strokes)).catch((err) => {
      this.dirty.add(pageId); // keep it dirty so the next flush retries
      console.error("Saving ink failed", err);
    });
    this.inflight.add(job);
    await job;
    this.inflight.delete(job);
  }

  /** Writes everything that is unsaved. Call when leaving a notebook or when the app is hidden. */
  async flush(): Promise<void> {
    await Promise.all([...this.dirty].map((id) => this.flushPage(id)));
    await Promise.all([...this.inflight]);
  }

  hasUnsaved(): boolean {
    return this.dirty.size > 0 || this.inflight.size > 0;
  }

  clearHistory(): void {
    this.undoStack = [];
    this.redoStack = [];
    this.emitHistory();
  }
}
