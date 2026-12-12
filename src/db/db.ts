import Dexie, { type EntityTable } from "dexie";
import type { Insets, TemplateKind } from "../notebook/templates";

export interface FolderRow {
  id: string;
  parentId: string | null;
  name: string;
  iconName: string;
  colorHex: string;
  isPinned: boolean;
  createdAt: number;
  modifiedAt: number;
}

/** Raw image bytes + type (see db/image.ts for why not a Blob). */
export interface StoredImage { bytes: ArrayBuffer; type: string }

export interface NotebookRow {
  id: string;
  folderId: string | null;
  title: string;
  coverColorHex: string;
  /** New covers are StoredImage; covers saved by earlier versions may be a Blob. */
  coverImage?: Blob | StoredImage;
  isPinned: boolean;
  createdAt: number;
  modifiedAt: number;
  lastOpenedAt: number | null;
}

export interface PageRow {
  id: string;
  notebookId: string;
  orderIndex: number;
  title: string;
  template: TemplateKind;
  backgroundHex: string;
  gridHex: string;
  spacing: number;
  width: number;
  height: number;
  margins: Insets;
  isBookmarked: boolean;
  createdAt: number;
  modifiedAt: number;
}

export type ObjectKind = "text" | "image";

export interface TextData {
  text: string;
  fontSize: number; // page units
  color: string;
  bold: boolean;
  italic: boolean;
  align: "left" | "center" | "right";
  fontKey: "sans" | "serif" | "rounded" | "mono" | "hand";
}

export interface ImageData { data: StoredImage; naturalW: number; naturalH: number }

/** Something placed on a page that is not handwriting: text boxes and images (later: equations, graphs, solution cards). */
export interface ObjectRow {
  id: string;
  pageId: string;
  kind: ObjectKind;
  /** Position and size in PAGE units. */
  x: number;
  y: number;
  w: number;
  h: number;
  rotation: number; // radians
  z: number;
  createdAt: number;
  modifiedAt: number;
  text?: TextData;
  image?: ImageData;
}

/** Handwriting / page content lives apart from the page row so listing pages stays cheap and paper edits never touch ink. */
export interface InkRow {
  pageId: string;
  /** Serialized strokes (see ink/serialize.ts). Opaque to the database. */
  data: string;
  updatedAt: number;
}

export interface SettingRow { key: string; value: unknown }

export class MathStylusDB extends Dexie {
  folders!: EntityTable<FolderRow, "id">;
  notebooks!: EntityTable<NotebookRow, "id">;
  pages!: EntityTable<PageRow, "id">;
  ink!: EntityTable<InkRow, "pageId">;
  objects!: EntityTable<ObjectRow, "id">;
  settings!: EntityTable<SettingRow, "key">;

  constructor(name = "mathstylus") {
    super(name);
    this.version(1).stores({
      folders: "id, parentId",
      notebooks: "id, folderId, modifiedAt, lastOpenedAt",
      pages: "id, notebookId, [notebookId+orderIndex]",
      ink: "pageId",
      settings: "key"
    });
    // v2: text boxes and images.
    this.version(2).stores({ objects: "id, pageId" });
  }
}

export const db = new MathStylusDB();

/** Ask the browser not to evict our data under storage pressure. Safe to call repeatedly. */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (navigator.storage?.persist) return await navigator.storage.persist();
  } catch {
    /* not supported */
  }
  return false;
}
