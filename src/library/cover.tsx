import { useEffect, useMemo, useState } from "react";
import type { StoredImage } from "../db/db";
import { asBlob } from "../db/image";
import { Icon } from "../ui/Icon";

export const PALETTE = ["#3B5BDB", "#4F7CFF", "#0CA678", "#2F9E44", "#F08C00", "#E8590C", "#E03131", "#C2255C", "#9C36B5", "#6741D9", "#495057", "#1C1C1E"];

export function useObjectUrl(blob: Blob | undefined): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!blob) { setUrl(null); return; }
    const u = URL.createObjectURL(blob);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [blob]);
  return url;
}

interface Decoded { source: CanvasImageSource; width: number; height: number; release: () => void }

/** Decodes an image file. Uses createImageBitmap when available, otherwise an <img> element (older Safari). */
async function decode(file: Blob): Promise<Decoded> {
  try {
    const bmp = await createImageBitmap(file);
    return { source: bmp, width: bmp.width, height: bmp.height, release: () => bmp.close?.() };
  } catch {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.src = url;
    await img.decode();
    return { source: img, width: img.naturalWidth, height: img.naturalHeight, release: () => URL.revokeObjectURL(url) };
  }
}

/** Shrinks a picked image so the library stays light on a 4 GB iPad. Returns the new image and its size. */
export async function prepareImage(file: Blob, maxDimension = 900): Promise<{ blob: Blob; width: number; height: number }> {
  const img = await decode(file);
  try {
    const scale = Math.min(1, maxDimension / Math.max(img.width, img.height));
    const w = Math.max(1, Math.round(img.width * scale)), h = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w; canvas.height = h;
    canvas.getContext("2d")!.drawImage(img.source, 0, 0, w, h);
    const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not encode image"))), "image/jpeg", 0.85));
    return { blob, width: w, height: h };
  } finally {
    img.release();
  }
}

export async function downscaleImage(file: Blob, maxDimension = 900): Promise<Blob> {
  return (await prepareImage(file, maxDimension)).blob;
}

export function NotebookCover({ title, color, image, pinned }: { title: string; color: string; image?: Blob | StoredImage; pinned?: boolean }) {
  const blob = useMemo(() => asBlob(image), [image]);
  const url = useObjectUrl(blob);
  return (
    <div className="cover" style={{ background: color }}>
      {url ? <img src={url} alt="" draggable={false} /> : <Icon name="library" size={64} className="cover-glyph" />}
      {url && <div className="cover-scrim" />}
      <span className="cover-title">{title}</span>
      <span className="cover-spine" />
      {pinned && <Icon name="bookmark" fill size={22} className="cover-pin" />}
    </div>
  );
}
