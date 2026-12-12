import type { StoredImage } from "./db";

/**
 * Images are kept in IndexedDB as raw bytes + a MIME type, NOT as Blob objects: Blob storage in IndexedDB is
 * unreliable on some WebKit builds ("Error preparing Blob/File data"), while ArrayBuffers always work.
 * Older notebooks may still hold a Blob cover, so readers accept both.
 */
export async function toStored(blob: Blob): Promise<StoredImage> {
  return { bytes: await blob.arrayBuffer(), type: blob.type || "image/jpeg" };
}

export function asBlob(img: Blob | StoredImage | undefined | null): Blob | undefined {
  if (!img) return undefined;
  if (img instanceof Blob) return img;
  return new Blob([img.bytes], { type: img.type });
}

export function storedToDataUrl(img: Blob | StoredImage): Promise<string> | string {
  if (img instanceof Blob) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result));
      r.onerror = () => reject(r.error);
      r.readAsDataURL(img);
    });
  }
  const bytes = new Uint8Array(img.bytes);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${img.type};base64,${btoa(bin)}`;
}

export function dataUrlToStored(url: string): StoredImage {
  const comma = url.indexOf(",");
  const meta = url.slice(5, comma); // after "data:"
  const type = meta.split(";")[0] || "image/jpeg";
  const bin = atob(url.slice(comma + 1));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return { bytes: bytes.buffer, type };
}
