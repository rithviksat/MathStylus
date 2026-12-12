/** world -> screen:  screen = world * zoom + (tx, ty). World units = CSS pixels at zoom 1 (the vertical page layout). */
export interface Camera { zoom: number; tx: number; ty: number }

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 5;

export function screenToWorld(cam: Camera, sx: number, sy: number): { x: number; y: number } {
  return { x: (sx - cam.tx) / cam.zoom, y: (sy - cam.ty) / cam.zoom };
}

/** Change zoom while keeping the world point under screen point (sx, sy) fixed. */
export function zoomAt(cam: Camera, sx: number, sy: number, newZoom: number): Camera {
  const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, newZoom));
  const w = screenToWorld(cam, sx, sy);
  return { zoom, tx: sx - w.x * zoom, ty: sy - w.y * zoom };
}

/**
 * Keep the content on screen: centred horizontally when narrower than the viewport, otherwise no empty margin;
 * vertically allows a little overscroll slack at the top, none at the bottom.
 */
export function clampCamera(cam: Camera, viewW: number, viewH: number, contentW: number, contentH: number, slack = 0): Camera {
  const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, cam.zoom));
  const cw = contentW * zoom, ch = contentH * zoom;
  let tx = cam.tx, ty = cam.ty;
  tx = cw <= viewW ? (viewW - cw) / 2 : Math.min(slack, Math.max(viewW - cw - slack, tx));
  ty = ch <= viewH ? 0 : Math.min(slack, Math.max(viewH - ch - slack, ty));
  return { zoom, tx, ty };
}

/** Camera that puts world y at the top of the screen (with a small margin), clamped. */
export function cameraToWorldY(cam: Camera, worldY: number, margin: number, viewW: number, viewH: number, contentW: number, contentH: number): Camera {
  return clampCamera({ ...cam, ty: margin - worldY * cam.zoom }, viewW, viewH, contentW, contentH);
}

export function pinch(start: Camera, startMid: { x: number; y: number }, startDist: number, mid: { x: number; y: number }, dist: number): Camera {
  const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, start.zoom * (dist / Math.max(startDist, 1))));
  const w = screenToWorld(start, startMid.x, startMid.y);
  return { zoom, tx: mid.x - w.x * zoom, ty: mid.y - w.y * zoom };
}
