import type { FolderRow, NotebookRow } from "../db/db";
import * as repo from "../db/repo";
import { navigate } from "../app/route";
import { Icon, type IconName } from "../ui/Icon";
import { MenuButton } from "../ui/Menu";
import { useUI } from "../ui/ui";
import { NotebookCover } from "./cover";
import { askDeleteFolder, askDeleteNotebook } from "./actions";
import { rgba } from "../core/color";

function relativeTime(ms: number): string {
  const diff = Date.now() - ms;
  const mins = Math.round(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs} h ago`;
  const days = Math.round(hrs / 24);
  if (days < 7) return `${days} d ago`;
  return new Date(ms).toLocaleDateString(undefined, { month: "short", day: "numeric", year: days > 300 ? "numeric" : undefined });
}

export function NotebookTile({ nb, pages }: { nb: NotebookRow; pages: number }) {
  const open = useUI((s) => s.openSheet);
  return (
    <div className="tile tile-notebook">
      <button className="tile-hit" onClick={() => navigate({ name: "notebook", id: nb.id })} aria-label={`Open ${nb.title}`}>
        <NotebookCover title={nb.title} color={nb.coverColorHex} image={nb.coverImage} pinned={nb.isPinned} />
      </button>
      <div className="tile-meta">
        <div className="tile-text">
          <div className="tile-title">{nb.title}</div>
          <div className="tile-sub">{pages} page{pages === 1 ? "" : "s"} · {relativeTime(nb.modifiedAt)}</div>
        </div>
        <MenuButton
          label={`Options for ${nb.title}`}
          items={[
            { label: "Open", icon: "book", onSelect: () => navigate({ name: "notebook", id: nb.id }) },
            { label: nb.isPinned ? "Unpin" : "Pin", icon: "pin", onSelect: () => void repo.updateNotebook(nb.id, { isPinned: !nb.isPinned }) },
            { label: "Rename & Customize", icon: "palette", onSelect: () => open({ kind: "notebook", mode: "edit", id: nb.id }) },
            { label: "Duplicate", icon: "duplicate", onSelect: () => void repo.duplicateNotebook(nb.id) },
            { label: "Move…", icon: "folder", onSelect: () => open({ kind: "move", target: "notebook", id: nb.id }) },
            { label: "Delete", icon: "trash", destructive: true, divider: true, onSelect: () => void askDeleteNotebook(nb) }
          ]}
        >
          <Icon name="more" size={20} />
        </MenuButton>
      </div>
    </div>
  );
}

export function FolderTile({ folder, notebooks, subfolders }: { folder: FolderRow; notebooks: number; subfolders: number }) {
  const open = useUI((s) => s.openSheet);
  const tint = folder.colorHex;
  const sub = [`${notebooks} notebook${notebooks === 1 ? "" : "s"}`, subfolders > 0 ? `${subfolders} folder${subfolders === 1 ? "" : "s"}` : ""].filter(Boolean).join(" · ");
  return (
    <div className="tile tile-folder">
      <button className="tile-hit folder-card" onClick={() => navigate({ name: "library", folderId: folder.id })} aria-label={`Open folder ${folder.name}`}>
        <span className="folder-icon" style={{ background: rgba(tint, 0.14), color: tint }}>
          <Icon name={(folder.iconName as IconName) in ICONS ? (folder.iconName as IconName) : "folder"} size={22} />
        </span>
        {folder.isPinned && <Icon name="pin" size={16} className="folder-pin" />}
        <span className="tile-title">{folder.name}</span>
        <span className="tile-sub">{sub}</span>
      </button>
      <div className="folder-menu">
        <MenuButton
          label={`Options for ${folder.name}`}
          items={[
            { label: folder.isPinned ? "Unpin" : "Pin", icon: "pin", onSelect: () => void repo.updateFolder(folder.id, { isPinned: !folder.isPinned }) },
            { label: "Rename & Customize", icon: "palette", onSelect: () => open({ kind: "folder", mode: "edit", id: folder.id }) },
            { label: "New Notebook Here", icon: "pageAdd", onSelect: () => open({ kind: "notebook", mode: "create", folderId: folder.id }) },
            { label: "New Subfolder", icon: "folderPlus", onSelect: () => open({ kind: "folder", mode: "create", parentId: folder.id }) },
            { label: "Move…", icon: "folder", onSelect: () => open({ kind: "move", target: "folder", id: folder.id }) },
            { label: "Delete", icon: "trash", destructive: true, divider: true, onSelect: () => void askDeleteFolder(folder) }
          ]}
        >
          <Icon name="more" size={20} />
        </MenuButton>
      </div>
    </div>
  );
}

const ICONS: Record<string, true> = { folder: true, book: true, library: true, star: true, pen: true, highlighter: true, paper: true, image: true, palette: true, pin: true, clock: true, home: true };
export const FOLDER_ICONS = Object.keys(ICONS) as IconName[];
