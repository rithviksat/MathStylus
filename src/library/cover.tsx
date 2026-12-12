import { useEffect, useState } from "react";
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

/** Shrinks a picked cover photo so the library stays light on a 4 GB iPad. */
export async function downscaleImage(file: Blob, maxDimension = 900): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height));
  const w = Math.max(1, Math.round(bitmap.width * scale)), h = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w; canvas.height = h;
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, w, h);
  bitmap.close?.();
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not encode image"))), "image/jpeg", 0.82));
}

export function NotebookCover({ title, color, image, pinned }: { title: string; color: string; image?: Blob; pinned?: boolean }) {
  const url = useObjectUrl(image);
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
