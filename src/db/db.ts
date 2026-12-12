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

export interface NotebookRow {
  id: string;
  folderId: string | null;
  title: string;
  coverColorHex: string;
  coverImage?: Blob;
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
