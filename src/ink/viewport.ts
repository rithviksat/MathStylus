import { newId } from "../core/ids";
import { computeVerticalLayout, currentPageIndex, visibleRange, type PageDescriptor, type PageFrame, type VerticalLayout } from "../notebook/verticalLayout";
import { clampCamera, pinch, screenToWorld, zoomAt, type Camera } from "./camera";
import {
  erasePartOfStroke, fractionInside, rotateScaleAbout, strokeBounds, sweepHitsStroke, transformStroke, unionBounds, type Affine
} from "./geometry";
import { addStrokes, removeStrokes, replaceStrokes } from "./history";
import { PalmFilter, type PalmMode } from "./palm";
import { useView } from "./viewStore";
import { StrokeStabilizer, type Sample } from "./stabilize";
import { projectOnSnap, rulerSnapAt, type RulerSnap, type RulerState } from "./ruler";
import { densify, fitShape, shapePolylines, type P as ShapePt, type ShapeKind } from "./shapes";
import { analyzeScribble, findScribbleTargets, type ScribbleSettings } from "./scribble";
import { outlinePolygon, polygonToPath } from "./render";
import type { InkStore } from "./store";
import { useTool, type ToolState } from "./toolState";
import type { Bounds, Stroke } from "./types";

export interface SelectionInfo { x: number; y: number; w: number; h: number; count: number }

export interface ViewportCallbacks {
  onVisible(layout: VerticalLayout, range: [number, number]): void;
  onCurrentPage(id: string): void;
  onSelection(info: SelectionInfo | null): void;
  onSettled(zoom: number): void;
  onInkActivity?(): void;
  /** A scribble just erased `count` strokes (already one undo step). */
  onScribbleErased?(count: number): void;
  /** A scribble landed next to writing but touched none of it, so it was kept as ink. */
  onScribbleMissed?(): void;
  /** Hold-to-snap replaced a rough stroke with a clean shape (one undo step). */
  onShapeSnapped?(kind: string): void;
  /** Text tool: the pen tapped empty page space at this page position. */
  onPlaceText?(pageId: string, x: number, y: number): void;
  /** Select / Text tool: the pen tapped empty space (deselect). */
  onTapEmpty?(): void;
}

export interface ViewportOptions {
  host: HTMLElement;
  world: HTMLElement;
  overlay: HTMLCanvasElement;
  store: InkStore;
  getTool: () => ToolState;
  /** Finger draws instead of navigating (two fingers always navigate). */
  getFingerDraws: () => boolean;
  getPalmMode: () => PalmMode;
  getScribble: () => ScribbleSettings;
  getRuler: () => RulerState | null;
  getHoldToSnap: () => boolean;
  /** Stroke smoothing 0..1 (0 = raw pen samples). */
  getStabilization: () => number;
  /** Optional input diagnostics: what the device really reports, and why a touch was accepted or ignored. */
  onDebug?: (d: DebugEvent) => void;
  callbacks: ViewportCallbacks;
}

export interface DebugEvent {
  type: "down" | "move" | "up" | "cancel" | "ink";
  pointerType: string;
  width: number;
  height: number;
  pressure: number;
  accepted: boolean;
  reason: string;
  touches: number;
  penDown: boolean;
  zoom: number;
}

interface LiveStroke {
  frame: PageFrame; pts: number[]; tool: "pen" | "pencil" | "highlighter"; color: string; width: number; opacity: number;
  /** Where the pen last moved noticeably (page units) and when; used to detect "hold still" for shape snapping. */
  hold: { x: number; y: number; t: number };
  /** If the stroke started along the ruler edge, every point is projected onto it. */
  snap: RulerSnap | null;
  /** Smooths the raw Pencil samples (null = off, or ruler-straightened). */
  stab: StrokeStabilizer | null;
  rawLast: Sample | null;
  /** The pen's own samples (flat x,y,p), untouched by smoothing. Scribble detection reads these: smoothing would round off the sharp turns that make a scribble. */
  raw: number[];
}
interface LiveShape { frame: PageFrame; kind: ShapeKind; a: ShapePt; b: ShapePt; color: string; width: number; opacity: number }
interface Selection { pageId: string; ids: string[]; originals: Stroke[]; bounds: Bounds }
type Drag =
  | { kind: "move"; startX: number; startY: number }
  | { kind: "scale"; anchorX: number; anchorY: number; startDist: number }
  | { kind: "rotate"; cx: number; cy: number; startAngle: number };

const PAN_SLOP = 8; // px a finger must travel before the page starts scrolling (a resting hand will not)
const STALE_TOUCH_MS = 3000;
const HANDLE = 9; // screen px radius for handle hit-testing
let clipboard: Stroke[] = [];

export class NotebookViewport {
  cam: Camera = { zoom: 1, tx: 0, ty: 0 };
  layout: VerticalLayout = { frames: [], contentWidth: 0, contentHeight: 0 };

  private o: ViewportOptions;
  private pages: PageDescriptor[] = [];
  private viewW = 0;
  private viewH = 0;
  private dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
  private range: [number, number] = [-1, -1];
  private currentId: string | null = null;
  private raf = 0;
  private settleTimer: ReturnType<typeof setTimeout> | undefined;
  private anim = 0;
  private destroyed = false;

  // pointers
  private touches = new Map<number, { x: number; y: number; t: number }>();
  private palm: PalmFilter;
  private panActive = false;
  private panOrigin = { x: 0, y: 0 };
  private debugMoveAt = 0;
  private pinchStart: { cam: Camera; mid: { x: number; y: number }; dist: number } | null = null;
  private panLast: { x: number; y: number; t: number } | null = null;
  private velocity = { x: 0, y: 0 };
  private inertia = 0;
  private activeInk: number | null = null;
  /** pointerType of the pointer that owns the current stroke, where it last was, and when we last heard from it. */
  private inkType = "";
  private lastInkPoint: { x: number; y: number } | null = null;
  private inkEventAt = 0;
  private watchdog: ReturnType<typeof setInterval> | undefined;
  private lastTap: { t: number; x: number; y: number } | null = null;
  private tapCandidate: { x: number; y: number; t: number; moved: boolean } | null = null;

  // tool state
  private live: LiveStroke | null = null;
  private liveShape: LiveShape | null = null;
  private tapTool: { frame: PageFrame | null; x: number; y: number; moved: boolean } | null = null;
  private eraserAt: { x: number; y: number } | null = null;
  private eraserLast: { frame: PageFrame; x: number; y: number } | null = null;
  private lassoPts: number[] | null = null; // screen px
  private lassoFrame: PageFrame | null = null;
  private selection: Selection | null = null;
  private drag: Drag | null = null;
  private laser: { x: number; y: number; t: number; brk: boolean }[] = [];
  private laserDown = false;

  constructor(options: ViewportOptions) {
    this.o = options;
    this.palm = new PalmFilter(options.getPalmMode);
    const h = options.host;
    h.addEventListener("pointerdown", this.onDown);
    h.addEventListener("pointermove", this.onMove);
    h.addEventListener("pointerup", this.onUp);
    h.addEventListener("pointercancel", this.onCancel);
    h.addEventListener("wheel", this.onWheel, { passive: false });
    h.addEventListener("lostpointercapture", this.onLostCapture);
    window.addEventListener("pointerup", this.onWindowEnd);
    window.addEventListener("pointercancel", this.onWindowEnd);
    // If a pointer-up is ever lost, a stroke must not stay "active" and swallow the next one.
    this.watchdog = setInterval(() => {
      if (this.activeInk !== null && performance.now() - this.inkEventAt > 8000) this.finishInk("recovered stale stroke (no events for 8 s)");
    }, 2000);
    h.addEventListener("contextmenu", this.prevent);
    document.addEventListener("gesturestart", this.prevent as EventListener);
    document.addEventListener("gesturechange", this.prevent as EventListener);
  }

  destroy(): void {
    this.destroyed = true;
    const h = this.o.host;
    h.removeEventListener("pointerdown", this.onDown);
    h.removeEventListener("pointermove", this.onMove);
    h.removeEventListener("pointerup", this.onUp);
    h.removeEventListener("pointercancel", this.onCancel);
    h.removeEventListener("wheel", this.onWheel);
    h.removeEventListener("lostpointercapture", this.onLostCapture);
    window.removeEventListener("pointerup", this.onWindowEnd);
    window.removeEventListener("pointercancel", this.onWindowEnd);
    if (this.watchdog) clearInterval(this.watchdog);
    h.removeEventListener("contextmenu", this.prevent);
    document.removeEventListener("gesturestart", this.prevent as EventListener);
    document.removeEventListener("gesturechange", this.prevent as EventListener);
    cancelAnimationFrame(this.raf);
    cancelAnimationFrame(this.anim);
    cancelAnimationFrame(this.inertia);
    if (this.settleTimer) clearTimeout(this.settleTimer);
  }

  private prevent = (e: Event) => e.preventDefault();

  // ───────────────────────── layout / camera ─────────────────────────

  setViewSize(w: number, h: number): void {
    if (w === this.viewW && h === this.viewH) return;
    const anchor = this.anchor();
    this.viewW = w; this.viewH = h;
    const o = this.o.overlay;
    o.width = Math.round(w * this.dpr); o.height = Math.round(h * this.dpr);
    this.relayout(anchor);
  }

  setPages(pages: PageDescriptor[]): void {
    const anchor = this.anchor();
    this.pages = pages;
    this.relayout(anchor);
  }

  /** Remember which page is at the top of the screen so layout changes don't make the view jump. */
  private anchor(): { id: string; offset: number } | null {
    const f = this.layout.frames.find((fr) => fr.maxY * this.cam.zoom + this.cam.ty > 0) ?? this.layout.frames[0];
    return f ? { id: f.id, offset: f.y * this.cam.zoom + this.cam.ty } : null;
  }

  private relayout(anchor: { id: string; offset: number } | null): void {
    if (this.viewW === 0) return;
    this.layout = computeVerticalLayout(this.pages, this.viewW);
    const w = this.o.world;
    w.style.width = `${this.layout.contentWidth}px`;
    w.style.height = `${this.layout.contentHeight}px`;
    if (anchor) {
      const f = this.layout.frames.find((fr) => fr.id === anchor.id);
      if (f) this.cam = { ...this.cam, ty: anchor.offset - f.y * this.cam.zoom };
    }
    this.range = [-1, -1];
    this.applyCamera();
  }

  private clamp(c: Camera): Camera {
    return clampCamera(c, this.viewW, this.viewH, this.layout.contentWidth, this.layout.contentHeight, 0);
  }

  private applyCamera(): void {
    this.cam = this.clamp(this.cam);
    const { zoom, tx, ty } = this.cam;
    if (Math.abs(useView.getState().zoom - zoom) > 0.005) useView.setState({ zoom });
    this.o.world.style.transform = `translate3d(${tx}px, ${ty}px, 0) scale(${zoom})`;
    if (!this.raf) this.raf = requestAnimationFrame(this.frame);
    if (this.settleTimer) clearTimeout(this.settleTimer);
    this.settleTimer = setTimeout(() => this.o.callbacks.onSettled(this.cam.zoom), 160);
  }

  private frame = () => {
    this.raf = 0;
    if (this.destroyed) return;
    this.updateVisible();
    this.drawOverlay();
    if (this.laser.length > 0) this.raf = requestAnimationFrame(this.frame);
  };

  private requestFrame(): void {
    if (!this.raf) this.raf = requestAnimationFrame(this.frame);
  }

  private updateVisible(): void {
    const f = this.layout.frames;
    const z = this.cam.zoom;
    const minY = -this.cam.ty / z, maxY = (this.viewH - this.cam.ty) / z;
    const r = visibleRange(f, minY, maxY, (this.viewH / z) * 0.8);
    if (r[0] !== this.range[0] || r[1] !== this.range[1]) {
      this.range = r;
      this.o.callbacks.onVisible(this.layout, r);
    }
    const idx = currentPageIndex(f, (this.viewH * 0.4 - this.cam.ty) / z);
    const id = idx === null ? null : (f[idx]?.id ?? null);
    if (id && id !== this.currentId) {
      this.currentId = id;
      this.o.callbacks.onCurrentPage(id);
    }
    if (this.selection) this.emitSelection();
  }

  /** Scroll so the page's top edge is near the top of the screen. */
  scrollToPage(id: string, animate = true): void {
    const f = this.layout.frames.find((fr) => fr.id === id);
    if (!f) return;
    this.currentId = id;
    this.animateTo(this.clamp({ ...this.cam, ty: 12 - f.y * this.cam.zoom }), animate ? 280 : 0);
  }

  resetZoom(): void {
    const mid = { x: this.viewW / 2, y: this.viewH / 2 };
    this.animateTo(this.clamp(zoomAt(this.cam, mid.x, mid.y, 1)), 240);
  }

  private animateTo(target: Camera, ms: number): void {
    cancelAnimationFrame(this.anim);
    cancelAnimationFrame(this.inertia);
    if (ms <= 0) { this.cam = target; this.applyCamera(); return; }
    const from = { ...this.cam };
    const t0 = performance.now();
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / ms);
      const e = 1 - Math.pow(1 - k, 3);
      this.cam = { zoom: from.zoom + (target.zoom - from.zoom) * e, tx: from.tx + (target.tx - from.tx) * e, ty: from.ty + (target.ty - from.ty) * e };
      this.applyCamera();
      if (k < 1 && !this.destroyed) this.anim = requestAnimationFrame(step);
    };
    this.anim = requestAnimationFrame(step);
  }

  // ───────────────────────── helpers ─────────────────────────

  private local(e: PointerEvent | WheelEvent): { x: number; y: number } {
    const r = this.o.host.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  private frameAtScreen(sx: number, sy: number): PageFrame | null {
    const w = screenToWorld(this.cam, sx, sy);
    return this.layout.frames.find((f) => w.y >= f.y && w.y <= f.maxY) ?? null;
  }

  /** The page under the point, or the closest page within ~40 px (so a stroke started in the gap between pages still writes). */
  private nearestFrame(sx: number, sy: number): PageFrame | null {
    const inside = this.frameAtScreen(sx, sy);
    if (inside) return inside;
    const w = screenToWorld(this.cam, sx, sy);
    const reach = 40 / this.cam.zoom;
    let best: PageFrame | null = null, bestD = reach;
    for (const f of this.layout.frames) {
      const d = w.y < f.y ? f.y - w.y : w.y - f.maxY;
      if (d >= 0 && d <= bestD) { best = f; bestD = d; }
    }
    return best;
  }

  private toPage(frame: PageFrame, sx: number, sy: number): { x: number; y: number } {
    const w = screenToWorld(this.cam, sx, sy);
    return { x: (w.x - frame.x) / frame.scale, y: (w.y - frame.y) / frame.scale };
  }

  private toScreen(frame: PageFrame, px: number, py: number): { x: number; y: number } {
    return { x: (frame.x + px * frame.scale) * this.cam.zoom + this.cam.tx, y: (frame.y + py * frame.scale) * this.cam.zoom + this.cam.ty };
  }

  private frameById(id: string): PageFrame | undefined {
    return this.layout.frames.find((f) => f.id === id);
  }

  private isInkPointer(e: PointerEvent): boolean {
    if (e.pointerType === "pen" || e.pointerType === "mouse") return true;
    return e.pointerType === "touch" && this.o.getFingerDraws() && this.touches.size <= 1 && !this.pinchStart;
  }

  // ───────────────────────── pointer events ─────────────────────────

  private debug(type: DebugEvent["type"], e: PointerEvent, accepted: boolean, reason: string): void {
    const cb = this.o.onDebug;
    if (!cb) return;
    cb({
      type, pointerType: e.pointerType, width: Math.round(e.width), height: Math.round(e.height),
      pressure: Math.round(e.pressure * 100) / 100, accepted, reason,
      touches: this.touches.size, penDown: this.palm.isPenDown, zoom: Math.round(this.cam.zoom * 100) / 100
    });
  }

  /** Forget fingers whose pointerup/cancel we never saw, so one lost event can't break gestures forever. */
  private purgeStaleTouches(now: number): void {
    for (const [id, t] of this.touches) if (now - t.t > STALE_TOUCH_MS) this.touches.delete(id);
    if (this.touches.size < 2) this.pinchStart = null;
    if (this.touches.size === 0) { this.panLast = null; this.panActive = false; }
  }

  private inkLog(reason: string): void {
    this.o.onDebug?.({ type: "ink", pointerType: this.inkType || "pen", width: 0, height: 0, pressure: 0, accepted: true, reason, touches: this.touches.size, penDown: this.palm.isPenDown, zoom: Math.round(this.cam.zoom * 100) / 100 });
  }

  /** Ends the current stroke WITHOUT losing it: whatever was drawn so far is committed. */
  private finishInk(reason: string): void {
    if (this.activeInk === null) return;
    this.inkLog(reason);
    const p = this.lastInkPoint ?? { x: 0, y: 0 };
    this.activeInk = null;
    this.endTool(p);
    this.requestFrame();
  }

  private onLostCapture = (e: PointerEvent) => {
    if (this.activeInk === e.pointerId) this.finishInk("capture lost: committed what was drawn");
  };

  /** Backup for a pointer-up / cancel that never reached the writing surface. */
  private onWindowEnd = (e: PointerEvent) => {
    if (e.pointerType === "pen") this.palm.penUp(performance.now());
    if (this.activeInk === e.pointerId) this.finishInk(`${e.type} outside the page: committed`);
  };

  private onDown = (e: PointerEvent) => {
    // While editing objects, pen/mouse presses ON an object belong to that object (drag, resize, edit text).
    const tool = this.o.getTool().tool;
    if ((tool === "select" || tool === "text") && e.pointerType !== "touch" && (e.target as Element | null)?.closest?.("[data-object]")) return;
    e.preventDefault();
    const p = this.local(e);
    const now = performance.now();
    this.purgeStaleTouches(now);
    if (e.pointerType === "pen") { this.palm.penDown(now); this.cancelTouchGestures(); }

    if (e.pointerType === "touch") {
      // Palm rejection (user-selectable: off / standard / strict). Contact SIZE is only used in strict mode,
      // because Safari reports fairly large sizes for ordinary fingers.
      const d = this.palm.decide(e.width, e.height, now);
      this.debug("down", e, !d.ignore, d.reason);
      if (d.ignore) return;
      this.palm.recordAccepted(e.width, e.height);
      if (this.activeInk !== null && !this.o.getFingerDraws()) return;
    } else {
      this.debug("down", e, true, e.pointerType);
    }
    if (e.pointerType === "mouse" && e.button !== 0) return;

    try { this.o.host.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    cancelAnimationFrame(this.inertia);
    cancelAnimationFrame(this.anim);

    if (e.pointerType === "touch") {
      this.touches.set(e.pointerId, { ...p, t: now });
      if (this.touches.size >= 2) {
        this.abortInk();
        this.startPinch();
        return;
      }
    }

    if (this.isInkPointer(e)) {
      // "Last pen wins": a new pen/mouse press while an older stroke is still marked active means we missed its
      // lift-off. Finish it (keeping what was drawn) instead of ignoring the new stroke.
      if (this.activeInk !== null && e.pointerType !== "touch") this.finishInk("recovered stale stroke (new pen down)");
      if (this.activeInk === null) {
        this.activeInk = e.pointerId;
        this.inkType = e.pointerType;
        this.inkEventAt = now;
        this.lastInkPoint = p;
        this.beginTool(e, p);
        return;
      }
    }
    if (e.pointerType === "touch") {
      this.panLast = { ...p, t: now };
      this.panOrigin = { x: p.x, y: p.y };
      this.panActive = false;
      this.velocity = { x: 0, y: 0 };
      this.tapCandidate = { x: p.x, y: p.y, t: now, moved: false };
    }
  };

  private onMove = (e: PointerEvent) => {
    const p = this.local(e);
    const now = performance.now();
    if (e.pointerType === "pen") this.palm.penMove(now);
    if (now - this.debugMoveAt > 250) { this.debugMoveAt = now; this.debug("move", e, true, ""); }

    if (this.activeInk === e.pointerId) {
      e.preventDefault();
      this.inkEventAt = now;
      if (e.pointerType === "mouse" && e.buttons === 0) { this.finishInk("mouse button released: committed"); return; }
      const events = e.getCoalescedEvents?.() ?? [];
      const list = events.length > 0 ? events : [e];
      for (const ce of list) { const q = this.local(ce); this.lastInkPoint = q; this.moveTool(ce, q); }
      this.requestFrame();
      return;
    }
    if (e.pointerType === "mouse" && this.o.getTool().tool === "eraser") {
      this.eraserAt = p; this.requestFrame();
    }
    if (e.pointerType !== "touch" || !this.touches.has(e.pointerId)) return;
    e.preventDefault();
    this.touches.set(e.pointerId, { ...p, t: now });
    if (this.touches.size >= 2 && this.pinchStart) {
      const [a, b] = [...this.touches.values()] as unknown as [{ x: number; y: number }, { x: number; y: number }];
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      this.cam = pinch(this.pinchStart.cam, this.pinchStart.mid, this.pinchStart.dist, mid, dist);
      this.applyCamera();
      return;
    }
    if (this.panLast) {
      if (!this.panActive) {
        if (Math.hypot(p.x - this.panOrigin.x, p.y - this.panOrigin.y) < PAN_SLOP) return; // still a tap or a resting finger
        this.panActive = true;
        if (this.tapCandidate) this.tapCandidate.moved = true;
        this.panLast = { ...p, t: now };
        return;
      }
      const dx = p.x - this.panLast.x, dy = p.y - this.panLast.y;
      const dt = Math.max(1, now - this.panLast.t);
      this.velocity = { x: dx / dt, y: dy / dt };
      this.panLast = { ...p, t: now };
      this.cam = { ...this.cam, tx: this.cam.tx + dx, ty: this.cam.ty + dy };
      this.applyCamera();
    }
  };

  private onUp = (e: PointerEvent) => {
    const now = performance.now();
    if (e.pointerType === "pen") this.palm.penUp(now);
    this.debug("up", e, true, "");
    try { this.o.host.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    if (this.activeInk === e.pointerId) {
      this.touches.delete(e.pointerId);
      this.activeInk = null;
      this.endTool(this.local(e));
      this.requestFrame();
      return;
    }
    if (e.pointerType === "touch" && this.touches.has(e.pointerId)) {
      const p = this.local(e);
      this.touches.delete(e.pointerId);
      if (this.pinchStart) {
        if (this.touches.size < 2) { this.pinchStart = null; this.panLast = null; this.panActive = false; }
        if (this.touches.size === 1) {
          const [rest] = [...this.touches.values()];
          if (rest) { this.panLast = { x: rest.x, y: rest.y, t: now }; this.panOrigin = { x: rest.x, y: rest.y }; this.panActive = true; }
        }
        return;
      }
      const tc = this.tapCandidate;
      if (tc && !tc.moved && now - tc.t < 300) this.handleTap(p);
      else if (this.panActive) this.startInertia();
      this.panLast = null; this.tapCandidate = null; this.panActive = false;
    }
  };

  private onCancel = (e: PointerEvent) => {
    if (e.pointerType === "pen") this.palm.penUp(performance.now());
    this.debug("cancel", e, true, "browser cancelled the pointer");
    if (this.activeInk === e.pointerId) this.finishInk("cancelled by the browser: committed what was drawn");
    this.touches.delete(e.pointerId);
    if (this.touches.size < 2) this.pinchStart = null;
    this.panLast = null; this.panActive = false;
  };

  private onWheel = (e: WheelEvent) => {
    e.preventDefault();
    const p = this.local(e);
    if (e.ctrlKey || e.metaKey) {
      this.cam = zoomAt(this.cam, p.x, p.y, this.cam.zoom * Math.exp(-e.deltaY * 0.01));
    } else {
      this.cam = { ...this.cam, tx: this.cam.tx - e.deltaX, ty: this.cam.ty - e.deltaY };
    }
    this.applyCamera();
  };

  private cancelTouchGestures(): void {
    this.touches.clear(); this.pinchStart = null; this.panLast = null; this.panActive = false; this.tapCandidate = null;
    cancelAnimationFrame(this.inertia);
  }

  private startPinch(): void {
    const [a, b] = [...this.touches.values()] as unknown as [{ x: number; y: number }, { x: number; y: number }];
    this.pinchStart = { cam: { ...this.cam }, mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, dist: Math.hypot(a.x - b.x, a.y - b.y) };
    this.panLast = null; this.tapCandidate = null;
  }

  private handleTap(p: { x: number; y: number }): void {
    const now = performance.now();
    const last = this.lastTap;
    if (last && now - last.t < 320 && Math.hypot(p.x - last.x, p.y - last.y) < 30) {
      this.lastTap = null;
      const target = this.cam.zoom > 1.15 ? 1 : 2.2;
      this.animateTo(this.clamp(zoomAt(this.cam, p.x, p.y, target)), 240);
    } else {
      this.lastTap = { t: now, x: p.x, y: p.y };
    }
  }

  private startInertia(): void {
    let { x: vx, y: vy } = this.velocity;
    if (Math.hypot(vx, vy) < 0.15) return;
    let last = performance.now();
    const step = (now: number) => {
      const dt = now - last; last = now;
      this.cam = { ...this.cam, tx: this.cam.tx + vx * dt, ty: this.cam.ty + vy * dt };
      const decay = Math.pow(0.94, dt / 16);
      vx *= decay; vy *= decay;
      this.applyCamera();
      if (Math.hypot(vx, vy) > 0.03 && !this.destroyed) this.inertia = requestAnimationFrame(step);
    };
    this.inertia = requestAnimationFrame(step);
  }

  // ───────────────────────── tools ─────────────────────────

  private beginTool(e: PointerEvent, p: { x: number; y: number }): void {
    const t = this.o.getTool();
    this.o.callbacks.onInkActivity?.();
    switch (t.tool) {
      case "hand":
        this.panLast = { ...p, t: performance.now() };
        this.velocity = { x: 0, y: 0 };
        break;
      case "laser":
        this.laserDown = true;
        this.laser.push({ x: p.x, y: p.y, t: performance.now(), brk: true });
        break;
      case "eraser":
        this.o.store.beginGroup();
        this.eraserAt = p;
        this.eraserLast = null;
        this.eraseAt(p, null);
        break;
      case "lasso":
        this.beginLasso(p);
        break;
      case "text":
      case "select":
        this.tapTool = { frame: this.frameAtScreen(p.x, p.y), x: p.x, y: p.y, moved: false };
        break;
      case "shape": {
        const frame = this.nearestFrame(p.x, p.y);
        if (!frame) { this.activeInk = null; return; }
        const q = this.toPage(frame, p.x, p.y);
        this.liveShape = { frame, kind: t.shapeKind, a: q, b: q, color: t.shape.color, width: t.shape.width, opacity: t.shape.opacity };
        void this.o.store.ensureLoaded(frame.id);
        break;
      }
      default: {
        const frame = this.nearestFrame(p.x, p.y);
        if (!frame) { this.activeInk = null; return; }
        const s = t[t.tool];
        const ruler = this.o.getRuler();
        this.live = {
          frame, pts: [], tool: t.tool, color: s.color, width: s.width, opacity: s.opacity,
          hold: { x: 0, y: 0, t: performance.now() }, snap: ruler ? rulerSnapAt(ruler, p) : null, stab: null, rawLast: null, raw: []
        };
        const strength = this.o.getStabilization();
        if (strength > 0 && !this.live.snap) this.live.stab = new StrokeStabilizer(strength);
        void this.o.store.ensureLoaded(frame.id);
        this.addPoint(e, p);
      }
    }
    this.requestFrame();
  }

  private moveTool(e: PointerEvent, p: { x: number; y: number }): void {
    const t = this.o.getTool().tool;
    if (t === "hand" && this.panLast) {
      this.cam = { ...this.cam, tx: this.cam.tx + (p.x - this.panLast.x), ty: this.cam.ty + (p.y - this.panLast.y) };
      this.panLast = { ...p, t: performance.now() };
      this.applyCamera();
    } else if (t === "laser") {
      if (this.laserDown) this.laser.push({ x: p.x, y: p.y, t: performance.now(), brk: false });
    } else if (t === "eraser") {
      this.eraseAt(p, this.eraserAt);
      this.eraserAt = p;
    } else if (t === "lasso") {
      this.moveLasso(p);
    } else if (t === "text" || t === "select") {
      const tt = this.tapTool;
      if (tt && Math.hypot(p.x - tt.x, p.y - tt.y) > 8) tt.moved = true;
    } else if (t === "shape") {
      const sh = this.liveShape;
      if (sh) sh.b = this.toPage(sh.frame, p.x, p.y);
    } else if (this.live) {
      this.addPoint(e, p);
    }
  }

  private endTool(p: { x: number; y: number }): void {
    const t = this.o.getTool().tool;
    if (t === "hand") { this.panLast = null; return; }
    if (t === "laser") { this.laserDown = false; return; }
    if (t === "eraser") { this.o.store.endGroup(); this.eraserLast = null; this.eraserAt = null; return; }
    if (t === "lasso") { this.endLasso(p); return; }
    if (t === "shape") { this.finishShape(); return; }
    if (t === "text" || t === "select") {
      const tt = this.tapTool;
      this.tapTool = null;
      if (tt && !tt.moved) {
        if (t === "text" && tt.frame) {
          const q = this.toPage(tt.frame, tt.x, tt.y);
          this.o.callbacks.onPlaceText?.(tt.frame.id, q.x, q.y);
        } else this.o.callbacks.onTapEmpty?.();
      }
      return;
    }
    this.finishStroke();
  }

  private abortInk(): void {
    if (this.activeInk === null) return;
    const t = this.o.getTool().tool;
    if (t === "eraser") this.o.store.endGroup();
    if (t === "lasso" && this.drag) this.o.store.endGroup();
    this.live = null; this.liveShape = null; this.tapTool = null; this.lassoPts = null; this.drag = null; this.laserDown = false; this.eraserAt = null;
    this.activeInk = null;
    this.requestFrame();
  }

  // pen / pencil / highlighter ------------------------------------------------

  private addPoint(e: PointerEvent, p: { x: number; y: number }): void {
    const live = this.live;
    if (!live) return;
    const sp = live.snap ? projectOnSnap(live.snap, p) : p;
    const pt = this.toPage(live.frame, sp.x, sp.y);
    const n = live.pts.length;
    const pressure = e.pointerType === "pen" ? (e.pressure > 0 ? e.pressure : 0.5) : 0.5;
    const raw: Sample = { x: pt.x, y: pt.y, p: pressure, t: e.timeStamp };
    const out = live.stab ? live.stab.add(raw) : raw;
    live.rawLast = raw;
    const rn = live.raw.length;
    if (rn < 3 || Math.hypot(raw.x - live.raw[rn - 3]!, raw.y - live.raw[rn - 2]!) >= 0.12) live.raw.push(raw.x, raw.y, raw.p);
    const m = live.pts.length;
    if (m >= 3 && Math.hypot(out.x - live.pts[m - 3]!, out.y - live.pts[m - 2]!) < 0.12) return;
    live.pts.push(out.x, out.y, Math.round(out.p * 100) / 100);
    // "Holding still" = staying within a few units of where we last noticeably moved.
    if (n === 0 || Math.hypot(pt.x - live.hold.x, pt.y - live.hold.y) > 3) live.hold = { x: pt.x, y: pt.y, t: performance.now() };
  }

  private finishStroke(): void {
    const live = this.live;
    this.live = null;
    if (!live || live.pts.length < 3) return;
    // Glide the smoothed line onto the exact point where the pen lifted (no lag at the end of a stroke).
    if (live.stab && live.rawLast) for (const q of live.stab.finish(live.rawLast)) live.pts.push(q.x, q.y, Math.round(q.p * 100) / 100);
    const stroke: Stroke = {
      id: newId(), tool: live.tool, color: live.color, width: live.width, opacity: live.opacity,
      pts: live.pts.map((n, i) => (i % 3 === 2 ? Math.round(n * 100) / 100 : Math.round(n * 10) / 10))
    };
    if (stroke.pts.length === 3) stroke.pts.push(stroke.pts[0]! + 0.01, stroke.pts[1]!, stroke.pts[2]!); // tap = dot
    const store = this.o.store;
    if (this.tryScribbleErase(live, store)) return;
    if (this.trySnapToShape(live, store)) return;
    store.commit([addStrokes(live.frame.id, store.strokes(live.frame.id), [stroke])]);
    useRecent(live.color);
  }

  /** Hold the pen still at the end of a rough shape and it becomes a clean line / ellipse / rectangle / triangle. */
  private trySnapToShape(live: LiveStroke, store: InkStore): boolean {
    if (!this.o.getHoldToSnap() || live.snap) return false;
    if (performance.now() - live.hold.t < 550 || live.pts.length < 24) return false;
    const fit = fitShape(live.pts);
    if (!fit) return false;
    const strokes = fit.polylines.map((poly) => this.shapeStroke(densify(poly, 6), live.tool, live.color, live.width, live.opacity));
    store.commit([addStrokes(live.frame.id, store.strokes(live.frame.id), strokes)]);
    this.o.callbacks.onShapeSnapped?.(fit.kind);
    return true;
  }

  private shapeStroke(poly: ShapePt[], tool: Stroke["tool"], color: string, width: number, opacity: number): Stroke {
    return {
      id: newId(), tool, color, width, opacity, fixed: true,
      pts: poly.flatMap((q) => [Math.round(q.x * 10) / 10, Math.round(q.y * 10) / 10, 0.5])
    };
  }

  private finishShape(): void {
    const sh = this.liveShape;
    this.liveShape = null;
    if (!sh || Math.hypot(sh.b.x - sh.a.x, sh.b.y - sh.a.y) < 3) return;
    const strokes = shapePolylines(sh.kind, sh.a, sh.b).map((poly) => this.shapeStroke(densify(poly, 6), "pen", sh.color, sh.width, sh.opacity));
    const store = this.o.store;
    store.commit([addStrokes(sh.frame.id, store.strokes(sh.frame.id), strokes)]);
    useRecent(sh.color);
  }

  /**
   * Scribble-to-Erase: if the stroke just drawn is a scribble AND it crosses existing ink, remove that ink
   * (one undo step) instead of keeping the scribble. Uncertain or nothing underneath => returns false and the
   * stroke is kept as ordinary ink.
   */
  private tryScribbleErase(live: LiveStroke, store: InkStore): boolean {
    const sc = this.o.getScribble();
    if (!sc.enabled || live.tool === "highlighter" || live.raw.length < 24) return false;
    const analysis = analyzeScribble(live.raw, sc);
    if (!analysis.isScribble) {
      // Say why a scribble-like stroke was not treated as one, so it can be tuned.
      if (analysis.flips >= 2 && analysis.length >= 30) this.inkLog(`not a scribble: ${analysis.flips} sweeps (needs ${analysis.needed.flips}), ratio ${analysis.ratio.toFixed(1)} (needs ${analysis.needed.ratio.toFixed(1)})`);
      return false;
    }
    const strokes = store.strokes(live.frame.id);
    const targets = findScribbleTargets(live.raw, strokes, sc, analysis.bounds);
    if (targets.ids.size === 0) {
      this.inkLog(`scribble (${analysis.flips} sweeps) but nothing under it; ${targets.nearby} strokes nearby — kept as ink`);
      if (targets.nearby > 0) this.o.callbacks.onScribbleMissed?.();
      return false;
    }
    this.inkLog(`scribble (${analysis.flips} sweeps) erased ${targets.ids.size}: ${targets.crossed} crossed, ${targets.covered} covered, ${targets.reason}`);
    store.commit([removeStrokes(live.frame.id, strokes, targets.ids)]);
    this.o.callbacks.onScribbleErased?.(targets.ids.size);
    return true;
  }

  // eraser ---------------------------------------------------------------------

  private eraseAt(p: { x: number; y: number }, prev: { x: number; y: number } | null): void {
    const frame = this.frameAtScreen(p.x, p.y);
    if (!frame) { this.eraserLast = null; return; }
    const t = this.o.getTool();
    const cur = this.toPage(frame, p.x, p.y);
    let from = cur;
    if (this.eraserLast && this.eraserLast.frame.id === frame.id) from = { x: this.eraserLast.x, y: this.eraserLast.y };
    else if (prev) { const pp = this.frameAtScreen(prev.x, prev.y); if (pp && pp.id === frame.id) from = this.toPage(frame, prev.x, prev.y); }
    this.eraserLast = { frame, x: cur.x, y: cur.y };
    const store = this.o.store;
    const strokes = store.strokes(frame.id);
    if (strokes.length === 0) return;
    const radius = t.eraserSize;
    if (t.eraserMode === "stroke") {
      const ids = new Set<string>();
      for (const s of strokes) if (sweepHitsStroke(s, from.x, from.y, cur.x, cur.y, radius)) ids.add(s.id);
      if (ids.size > 0) store.commit([removeStrokes(frame.id, strokes, ids)]);
    } else {
      const reps = new Map<string, Stroke[]>();
      for (const s of strokes) {
        if (!sweepHitsStroke(s, from.x, from.y, cur.x, cur.y, radius)) continue;
        const parts = erasePartOfStroke(s, from.x, from.y, cur.x, cur.y, radius);
        if (parts) reps.set(s.id, parts);
      }
      if (reps.size > 0) store.commit([replaceStrokes(frame.id, strokes, reps)]);
    }
  }

  // lasso ----------------------------------------------------------------------

  private beginLasso(p: { x: number; y: number }): void {
    if (this.selection) {
      const hit = this.hitSelection(p);
      if (hit) {
        this.drag = hit;
        this.o.store.beginGroup();
        return;
      }
      this.clearSelection();
    }
    this.lassoFrame = this.frameAtScreen(p.x, p.y);
    this.lassoPts = [p.x, p.y];
  }

  private moveLasso(p: { x: number; y: number }): void {
    if (this.drag && this.selection) { this.applyDrag(p); return; }
    if (this.lassoPts) this.lassoPts.push(p.x, p.y);
  }

  private endLasso(p: { x: number; y: number }): void {
    if (this.drag) {
      this.applyDrag(p);
      this.drag = null;
      this.o.store.endGroup();
      this.refreshSelectionBounds();
      return;
    }
    const pts = this.lassoPts;
    const frame = this.lassoFrame;
    this.lassoPts = null; this.lassoFrame = null;
    if (!pts || pts.length < 8 || !frame) { this.clearSelection(); return; }
    // polygon in page units
    const poly: number[] = [];
    for (let i = 0; i < pts.length; i += 2) { const q = this.toPage(frame, pts[i]!, pts[i + 1]!); poly.push(q.x, q.y); }
    const chosen = this.o.store.strokes(frame.id).filter((s) => fractionInside(s, poly) >= 0.5);
    if (chosen.length === 0) { this.clearSelection(); return; }
    this.setSelection(frame.id, chosen);
  }

  private setSelection(pageId: string, strokes: Stroke[]): void {
    const b = unionBounds(strokes.map(strokeBounds))!;
    this.selection = { pageId, ids: strokes.map((s) => s.id), originals: strokes, bounds: b };
    this.emitSelection();
  }

  private refreshSelectionBounds(): void {
    const sel = this.selection;
    if (!sel) return;
    const ids = new Set(sel.ids);
    const now = this.o.store.strokes(sel.pageId).filter((s) => ids.has(s.id));
    if (now.length === 0) { this.clearSelection(); return; }
    this.setSelection(sel.pageId, now);
  }

  clearSelection(): void {
    this.selection = null; this.drag = null;
    this.o.callbacks.onSelection(null);
    this.requestFrame();
  }

  private selectionCorners(): { frame: PageFrame; pts: { x: number; y: number }[]; rot: { x: number; y: number }; center: { x: number; y: number } } | null {
    const sel = this.selection;
    if (!sel) return null;
    const frame = this.frameById(sel.pageId);
    if (!frame) return null;
    const b = sel.bounds;
    const pts = [this.toScreen(frame, b.minX, b.minY), this.toScreen(frame, b.maxX, b.minY), this.toScreen(frame, b.maxX, b.maxY), this.toScreen(frame, b.minX, b.maxY)] as { x: number; y: number }[];
    const top = { x: (pts[0]!.x + pts[1]!.x) / 2, y: pts[0]!.y };
    return { frame, pts, rot: { x: top.x, y: top.y - 34 }, center: { x: (pts[0]!.x + pts[2]!.x) / 2, y: (pts[0]!.y + pts[2]!.y) / 2 } };
  }

  private hitSelection(p: { x: number; y: number }): Drag | null {
    const c = this.selectionCorners();
    const sel = this.selection;
    if (!c || !sel) return null;
    const near = (a: { x: number; y: number }, r: number) => Math.hypot(a.x - p.x, a.y - p.y) <= r;
    const reach = HANDLE + 14;
    if (near(c.rot, reach)) {
      const pc = this.toPage(c.frame, c.center.x, c.center.y);
      const pp = this.toPage(c.frame, p.x, p.y);
      return { kind: "rotate", cx: pc.x, cy: pc.y, startAngle: Math.atan2(pp.y - pc.y, pp.x - pc.x) };
    }
    for (let i = 0; i < 4; i++) {
      if (near(c.pts[i]!, reach)) {
        const opp = c.pts[(i + 2) % 4]!;
        const po = this.toPage(c.frame, opp.x, opp.y);
        const pp = this.toPage(c.frame, p.x, p.y);
        return { kind: "scale", anchorX: po.x, anchorY: po.y, startDist: Math.max(1, Math.hypot(pp.x - po.x, pp.y - po.y)) };
      }
    }
    const xs = c.pts.map((q) => q.x), ys = c.pts.map((q) => q.y);
    if (p.x >= Math.min(...xs) && p.x <= Math.max(...xs) && p.y >= Math.min(...ys) && p.y <= Math.max(...ys)) {
      const pp = this.toPage(c.frame, p.x, p.y);
      return { kind: "move", startX: pp.x, startY: pp.y };
    }
    return null;
  }

  private applyDrag(p: { x: number; y: number }): void {
    const sel = this.selection, drag = this.drag;
    if (!sel || !drag) return;
    const frame = this.frameById(sel.pageId);
    if (!frame) return;
    const pp = this.toPage(frame, p.x, p.y);
    let m: Affine;
    if (drag.kind === "move") m = { a: 1, b: 0, c: 0, d: 1, e: pp.x - drag.startX, f: pp.y - drag.startY };
    else if (drag.kind === "scale") {
      const k = Math.max(0.1, Math.hypot(pp.x - drag.anchorX, pp.y - drag.anchorY) / drag.startDist);
      m = rotateScaleAbout(drag.anchorX, drag.anchorY, 0, k);
    } else {
      m = rotateScaleAbout(drag.cx, drag.cy, Math.atan2(pp.y - drag.cy, pp.x - drag.cx) - drag.startAngle, 1);
    }
    const store = this.o.store;
    const current = store.strokes(sel.pageId);
    const reps = new Map<string, Stroke[]>();
    for (const o of sel.originals) reps.set(o.id, [transformStroke(o, m, drag.kind === "scale" ? Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)) : 1)]);
    store.commit([replaceStrokes(sel.pageId, current, reps)]);
    // keep the box following the transformed content
    const ids = new Set(sel.ids);
    sel.bounds = unionBounds(store.strokes(sel.pageId).filter((s) => ids.has(s.id)).map(strokeBounds)) ?? sel.bounds;
    this.emitSelection();
  }

  private emitSelection(): void {
    const c = this.selectionCorners();
    const sel = this.selection;
    if (!c || !sel) { this.o.callbacks.onSelection(null); return; }
    const xs = c.pts.map((q) => q.x), ys = c.pts.map((q) => q.y);
    const x = Math.min(...xs), y = Math.min(...ys);
    this.o.callbacks.onSelection({ x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y, count: sel.ids.length });
  }

  private selectedStrokes(): Stroke[] {
    const sel = this.selection;
    if (!sel) return [];
    const ids = new Set(sel.ids);
    return this.o.store.strokes(sel.pageId).filter((s) => ids.has(s.id));
  }

  deleteSelection(): void {
    const sel = this.selection;
    if (!sel) return;
    const store = this.o.store;
    store.commit([removeStrokes(sel.pageId, store.strokes(sel.pageId), new Set(sel.ids))]);
    this.clearSelection();
  }

  copySelection(): void { clipboard = this.selectedStrokes().map((s) => ({ ...s, pts: s.pts.slice() })); }

  cutSelection(): void { this.copySelection(); this.deleteSelection(); }

  duplicateSelection(): void {
    const sel = this.selection;
    if (!sel) return;
    const copies = this.selectedStrokes().map((s) => transformStroke({ ...s, id: newId() }, { a: 1, b: 0, c: 0, d: 1, e: 18, f: 18 }));
    const store = this.o.store;
    store.commit([addStrokes(sel.pageId, store.strokes(sel.pageId), copies)]);
    this.setSelection(sel.pageId, copies);
  }

  /** Pastes the clipboard onto the page in the middle of the screen. */
  pasteClipboard(): boolean {
    if (clipboard.length === 0) return false;
    const frame = this.frameAtScreen(this.viewW / 2, this.viewH / 2) ?? this.layout.frames.find((f) => f.id === this.currentId);
    if (!frame) return false;
    const b = unionBounds(clipboard.map(strokeBounds))!;
    const center = this.toPage(frame, this.viewW / 2, this.viewH / 2);
    const dx = center.x - (b.minX + b.maxX) / 2, dy = center.y - (b.minY + b.maxY) / 2;
    const copies = clipboard.map((s) => transformStroke({ ...s, id: newId() }, { a: 1, b: 0, c: 0, d: 1, e: dx, f: dy }));
    const store = this.o.store;
    void store.ensureLoaded(frame.id).then(() => {
      store.commit([addStrokes(frame.id, store.strokes(frame.id), copies)]);
      this.setSelection(frame.id, copies);
    });
    return true;
  }

  recolorSelection(color: string): void {
    const sel = this.selection;
    if (!sel) return;
    const store = this.o.store;
    const reps = new Map<string, Stroke[]>();
    for (const s of this.selectedStrokes()) reps.set(s.id, [{ ...s, color }]);
    store.commit([replaceStrokes(sel.pageId, store.strokes(sel.pageId), reps)]);
    this.refreshSelectionBounds();
  }

  hasClipboard(): boolean { return clipboard.length > 0; }

  // ───────────────────────── overlay drawing ─────────────────────────

  private drawOverlay(): void {
    const ctx = this.o.overlay.getContext("2d");
    if (!ctx) return;
    const { width, height } = this.o.overlay;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    // live stroke
    const live = this.live;
    if (live && live.pts.length >= 3) {
      const poly = outlinePolygon(live.tool, live.width, live.pts, true);
      const f = live.frame, z = this.cam.zoom;
      const sc = f.scale * z;
      const path = polygonToPath(poly, 0, 0, 1);
      ctx.save();
      ctx.translate((f.x) * z + this.cam.tx, (f.y) * z + this.cam.ty);
      ctx.scale(sc, sc);
      ctx.globalAlpha = live.opacity;
      ctx.fillStyle = live.color;
      ctx.fill(path);
      ctx.restore();
    }

    // live shape preview
    const sh = this.liveShape;
    if (sh) {
      const f = sh.frame, z = this.cam.zoom, sc = f.scale * z;
      ctx.save();
      ctx.translate(f.x * z + this.cam.tx, f.y * z + this.cam.ty);
      ctx.scale(sc, sc);
      ctx.globalAlpha = sh.opacity;
      ctx.fillStyle = sh.color;
      for (const poly of shapePolylines(sh.kind, sh.a, sh.b)) {
        const flat = poly.flatMap((q) => [q.x, q.y, 0.5]);
        ctx.fill(polygonToPath(outlinePolygon("pen", sh.width, flat, true, true), 0, 0, 1));
      }
      ctx.restore();
    }

    // lasso path
    if (this.lassoPts && this.lassoPts.length >= 4) {
      const pts = this.lassoPts;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(pts[0]!, pts[1]!);
      for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i]!, pts[i + 1]!);
      ctx.strokeStyle = "rgba(59,91,219,0.95)";
      ctx.lineWidth = 1.6;
      ctx.setLineDash([6, 5]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = "rgba(59,91,219,0.08)";
      ctx.fill();
      ctx.restore();
    }

    // selection box + handles
    const c = this.selectionCorners();
    if (c) {
      ctx.save();
      ctx.strokeStyle = "rgba(59,91,219,0.95)";
      ctx.lineWidth = 1.4;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      c.pts.forEach((q, i) => (i === 0 ? ctx.moveTo(q.x, q.y) : ctx.lineTo(q.x, q.y)));
      ctx.closePath();
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = "#fff";
      for (const q of c.pts) { ctx.beginPath(); ctx.arc(q.x, q.y, HANDLE - 2, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
      const top = { x: (c.pts[0]!.x + c.pts[1]!.x) / 2, y: c.pts[0]!.y };
      ctx.beginPath(); ctx.moveTo(top.x, top.y); ctx.lineTo(c.rot.x, c.rot.y); ctx.stroke();
      ctx.beginPath(); ctx.arc(c.rot.x, c.rot.y, HANDLE - 2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.restore();
    }

    // eraser cursor
    if (this.eraserAt && this.o.getTool().tool === "eraser") {
      const frame = this.frameAtScreen(this.eraserAt.x, this.eraserAt.y);
      const r = this.o.getTool().eraserSize * (frame ? frame.scale : 1) * this.cam.zoom;
      ctx.save();
      ctx.beginPath();
      ctx.arc(this.eraserAt.x, this.eraserAt.y, r, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(120,120,128,0.18)";
      ctx.strokeStyle = "rgba(60,60,67,0.6)";
      ctx.lineWidth = 1;
      ctx.fill(); ctx.stroke();
      ctx.restore();
    }

    // laser trail (fades out; never stored)
    if (this.laser.length > 0) {
      const t = this.o.getTool();
      const now = performance.now();
      const FADE = 900;
      this.laser = this.laser.filter((s) => now - s.t < FADE);
      ctx.save();
      ctx.lineCap = "round"; ctx.lineJoin = "round";
      for (let i = 1; i < this.laser.length; i++) {
        const b = this.laser[i]!, a = this.laser[i - 1]!;
        if (b.brk) continue;
        const alpha = Math.max(0, 1 - (now - b.t) / FADE);
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
        ctx.strokeStyle = t.laserColor; ctx.globalAlpha = alpha * 0.25; ctx.lineWidth = t.laserSize * 2.8; ctx.stroke();
        ctx.globalAlpha = alpha; ctx.lineWidth = t.laserSize; ctx.stroke();
      }
      const head = this.laser[this.laser.length - 1];
      if (head) {
        ctx.globalAlpha = Math.max(0, 1 - (now - head.t) / FADE);
        ctx.fillStyle = t.laserColor;
        ctx.beginPath(); ctx.arc(head.x, head.y, t.laserSize * 1.1, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    }
  }
}

function useRecent(color: string): void {
  useTool.getState().addRecentColor(color);
}
