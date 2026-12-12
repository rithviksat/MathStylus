import { useMemo, useState, type ReactNode } from "react";
import type { FolderRow, NotebookRow, PageRow } from "../db/db";
import { useAllPages, useFolders, useNotebooks, usePageCounts } from "../db/hooks";
import { sortItems, SORT_LABELS, type SortOption } from "../core/sorting";
import { navigate } from "../app/route";
import { useSettings } from "../app/settings";
import { Icon } from "../ui/Icon";
import { MenuButton } from "../ui/Menu";
import { useUI } from "../ui/ui";
import { NotebookCover } from "./cover";
import { FolderTile, NotebookTile } from "./tiles";

function Header({ title, subtitle, children, back }: { title: string; subtitle?: string; children?: ReactNode; back?: { label: string; onClick: () => void } }) {
  return (
    <header className="page-header">
      <div className="page-header-text">
        {back && <button className="crumb" onClick={back.onClick}><Icon name="chevronLeft" size={16} />{back.label}</button>}
        <h1 className="page-title">{title}</h1>
        {subtitle && <p className="page-subtitle">{subtitle}</p>}
      </div>
      <div className="page-actions">{children}</div>
    </header>
  );
}

function Section({ title, count, children }: { title: string; count?: number; children: ReactNode }) {
  return (
    <section className="section">
      <div className="section-head"><h2>{title}</h2>{count !== undefined && <span>{count}</span>}</div>
      {children}
    </section>
  );
}

function EmptyState({ icon, title, message, action }: { icon: Parameters<typeof Icon>[0]["name"]; title: string; message: string; action?: ReactNode }) {
  return (
    <div className="empty">
      <div className="empty-art" aria-hidden="true">
        <span className="sheet-a" /><span className="sheet-b" /><span className="sheet-c"><Icon name={icon} size={40} /></span>
      </div>
      <h3>{title}</h3>
      <p>{message}</p>
      {action}
    </div>
  );
}

function useLibraryData() {
  const folders = useFolders();
  const notebooks = useNotebooks();
  const counts = usePageCounts();
  return { folders, notebooks, counts, ready: !!folders && !!notebooks && !!counts };
}

const folderAcc = { name: (f: FolderRow) => f.name, created: (f: FolderRow) => f.createdAt, modified: (f: FolderRow) => f.modifiedAt, pinned: (f: FolderRow) => f.isPinned };
const nbAcc = { name: (n: NotebookRow) => n.title, created: (n: NotebookRow) => n.createdAt, modified: (n: NotebookRow) => n.modifiedAt, pinned: (n: NotebookRow) => n.isPinned };

function NewButtons({ folderId }: { folderId: string | null }) {
  const open = useUI((s) => s.openSheet);
  return (
    <>
      <button className="btn btn-secondary" onClick={() => open({ kind: "folder", mode: "create", parentId: folderId })}><Icon name="folderPlus" size={18} />New Folder</button>
      <button className="btn btn-primary" onClick={() => open({ kind: "notebook", mode: "create", folderId })}><Icon name="pageAdd" size={18} />New Notebook</button>
    </>
  );
}

function SortMenu() {
  const sort = useSettings((s) => s.sort);
  const set = useSettings((s) => s.set);
  return (
    <MenuButton
      label="Sort"
      className="btn btn-secondary"
      items={(Object.keys(SORT_LABELS) as SortOption[]).map((k) => ({ label: SORT_LABELS[k], checked: sort === k, onSelect: () => set({ sort: k }) }))}
    >
      <Icon name="chevronDown" size={16} />{SORT_LABELS[sort]}
    </MenuButton>
  );
}

// ───────────────────────── Home ─────────────────────────

export function HomeScreen() {
  const { folders, notebooks, counts, ready } = useLibraryData();
  const pages = useAllPages();
  const [query, setQuery] = useState("");
  const q = query.trim();

  if (!ready) return <div className="content"><Header title="Home" /></div>;
  const nbs = notebooks!, fs = folders!, cs = counts!;
  const greeting = (() => { const h = new Date().getHours(); return h < 5 ? "Good evening" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening"; })();
  const opened = nbs.filter((n) => n.lastOpenedAt).sort((a, b) => (b.lastOpenedAt ?? 0) - (a.lastOpenedAt ?? 0));
  const edited = [...nbs].sort((a, b) => b.modifiedAt - a.modifiedAt).slice(0, 10);
  const pinnedF = fs.filter((f) => f.isPinned), pinnedN = nbs.filter((n) => n.isPinned);
  const continueNb = opened[0];
  const pageTotal = [...cs.values()].reduce((a, b) => a + b, 0);

  return (
    <div className="content">
      <Header title={greeting} subtitle={`${nbs.length} notebook${nbs.length === 1 ? "" : "s"} · ${pageTotal} page${pageTotal === 1 ? "" : "s"}`}>
        <NewButtons folderId={null} />
      </Header>
      <label className="searchbar">
        <Icon name="search" size={18} />
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search folders, notebooks and pages" aria-label="Search" />
        {query && <button className="icon-btn small" onClick={() => setQuery("")} aria-label="Clear search"><Icon name="x" size={16} /></button>}
      </label>
      {q ? (
        <SearchResults q={q} folders={fs} notebooks={nbs} pages={pages ?? []} />
      ) : nbs.length === 0 && fs.length === 0 ? (
        <EmptyState icon="library" title="Your library is empty" message="Create a notebook to start writing, or a folder to organize your subjects." action={<button className="btn btn-primary" onClick={() => useUI.getState().openSheet({ kind: "notebook", mode: "create", folderId: null })}>New Notebook</button>} />
      ) : (
        <>
          {continueNb && (
            <button className="continue" onClick={() => navigate({ name: "notebook", id: continueNb.id })}>
              <div className="continue-cover"><NotebookCover title={continueNb.title} color={continueNb.coverColorHex} image={continueNb.coverImage} /></div>
              <div className="continue-text">
                <span className="eyebrow">Continue writing</span>
                <strong>{continueNb.title}</strong>
                <span>{cs.get(continueNb.id) ?? 0} pages</span>
              </div>
              <span className="continue-go"><Icon name="chevronRight" size={20} /></span>
            </button>
          )}
          {(pinnedF.length > 0 || pinnedN.length > 0) && (
            <Section title="Pinned">
              <div className="grid">
                {pinnedF.map((f) => <FolderTile key={f.id} folder={f} notebooks={nbs.filter((n) => n.folderId === f.id).length} subfolders={fs.filter((x) => x.parentId === f.id).length} />)}
                {pinnedN.map((n) => <NotebookTile key={n.id} nb={n} pages={cs.get(n.id) ?? 0} />)}
              </div>
            </Section>
          )}
          {opened.length > 1 && (
            <Section title="Recently Opened">
              <div className="shelf">{opened.slice(1, 11).map((n) => <NotebookTile key={n.id} nb={n} pages={cs.get(n.id) ?? 0} />)}</div>
            </Section>
          )}
          <Section title="Recently Edited">
            <div className="shelf">{edited.map((n) => <NotebookTile key={n.id} nb={n} pages={cs.get(n.id) ?? 0} />)}</div>
          </Section>
        </>
      )}
    </div>
  );
}

function SearchResults({ q, folders, notebooks, pages }: { q: string; folders: FolderRow[]; notebooks: NotebookRow[]; pages: PageRow[] }) {
  const needle = q.toLowerCase();
  const hit = (s: string) => s.toLowerCase().includes(needle);
  const f = folders.filter((x) => hit(x.name));
  const n = notebooks.filter((x) => hit(x.title));
  const p = pages.filter((x) => x.title && hit(x.title));
  const nbById = useMemo(() => new Map(notebooks.map((x) => [x.id, x])), [notebooks]);
  if (f.length + n.length + p.length === 0) return <EmptyState icon="search" title="No results" message={`Nothing matches “${q}”.`} />;
  return (
    <div className="results">
      {f.length > 0 && <Section title="Folders">{f.map((x) => <button key={x.id} className="row" onClick={() => navigate({ name: "library", folderId: x.id })}><Icon name="folder" size={20} />{x.name}</button>)}</Section>}
      {n.length > 0 && <Section title="Notebooks">{n.map((x) => <button key={x.id} className="row" onClick={() => navigate({ name: "notebook", id: x.id })}><Icon name="book" size={20} />{x.title}</button>)}</Section>}
      {p.length > 0 && <Section title="Pages">{p.map((x) => <button key={x.id} className="row" onClick={() => navigate({ name: "notebook", id: x.notebookId })}><Icon name="paper" size={20} />{x.title}<small>{nbById.get(x.notebookId)?.title}</small></button>)}</Section>}
    </div>
  );
}

// ───────────────────────── Library ─────────────────────────

export function LibraryScreen({ folderId }: { folderId: string | null }) {
  const { folders, notebooks, counts, ready } = useLibraryData();
  const sort = useSettings((s) => s.sort);
  if (!ready) return <div className="content"><Header title="Library" /></div>;
  const fs = folders!, nbs = notebooks!, cs = counts!;
  const current = folderId ? fs.find((f) => f.id === folderId) : undefined;
  if (folderId && !current) {
    return <div className="content"><EmptyState icon="folder" title="Folder not found" message="It may have been deleted." action={<button className="btn btn-primary" onClick={() => navigate({ name: "library", folderId: null })}>Back to Library</button>} /></div>;
  }
  const subs = sortItems(fs.filter((f) => f.parentId === folderId), sort, folderAcc);
  const books = sortItems(nbs.filter((n) => n.folderId === folderId), sort, nbAcc);
  const parent = current?.parentId ? fs.find((f) => f.id === current.parentId) : undefined;
  const back = current ? { label: parent ? parent.name : "Library", onClick: () => navigate({ name: "library", folderId: current.parentId }) } : undefined;

  return (
    <div className="content">
      <Header title={current?.name ?? "Library"} subtitle={current ? undefined : "All your folders and notebooks"} back={back}>
        <SortMenu />
        <NewButtons folderId={folderId} />
      </Header>
      {subs.length === 0 && books.length === 0 ? (
        <EmptyState icon="library" title={folderId ? "This folder is empty" : "Your library is empty"} message="Create a notebook to start writing, or a folder to organize your subjects."
          action={<button className="btn btn-primary" onClick={() => useUI.getState().openSheet({ kind: "notebook", mode: "create", folderId })}>New Notebook</button>} />
      ) : (
        <>
          {subs.length > 0 && <Section title="Folders" count={subs.length}><div className="grid">{subs.map((f) => <FolderTile key={f.id} folder={f} notebooks={nbs.filter((n) => n.folderId === f.id).length} subfolders={fs.filter((x) => x.parentId === f.id).length} />)}</div></Section>}
          {books.length > 0 && <Section title="Notebooks" count={books.length}><div className="grid">{books.map((n) => <NotebookTile key={n.id} nb={n} pages={cs.get(n.id) ?? 0} />)}</div></Section>}
        </>
      )}
    </div>
  );
}

// ───────────────────────── Favorites / Recents ─────────────────────────

export function FavoritesScreen() {
  const { folders, notebooks, counts, ready } = useLibraryData();
  const pages = useAllPages();
  if (!ready) return <div className="content"><Header title="Favorites" /></div>;
  const fs = folders!.filter((f) => f.isPinned), nbs = notebooks!.filter((n) => n.isPinned);
  const marks = (pages ?? []).filter((p) => p.isBookmarked);
  const nbById = new Map(notebooks!.map((n) => [n.id, n]));
  return (
    <div className="content">
      <Header title="Favorites" subtitle="Pinned folders and notebooks, and bookmarked pages" />
      {fs.length + nbs.length + marks.length === 0 ? (
        <EmptyState icon="star" title="No favorites yet" message="Pin a notebook or folder from its ⋯ menu, or bookmark a page while writing. They appear here." />
      ) : (
        <>
          {fs.length + nbs.length > 0 && <Section title="Pinned"><div className="grid">
            {fs.map((f) => <FolderTile key={f.id} folder={f} notebooks={notebooks!.filter((n) => n.folderId === f.id).length} subfolders={folders!.filter((x) => x.parentId === f.id).length} />)}
            {nbs.map((n) => <NotebookTile key={n.id} nb={n} pages={counts!.get(n.id) ?? 0} />)}
          </div></Section>}
          {marks.length > 0 && <Section title="Bookmarked Pages" count={marks.length}><div className="list">
            {marks.map((p) => <button key={p.id} className="row" onClick={() => navigate({ name: "notebook", id: p.notebookId })}><Icon name="bookmark" fill size={18} />{p.title || `Page ${p.orderIndex + 1}`}<small>{nbById.get(p.notebookId)?.title}</small></button>)}
          </div></Section>}
        </>
      )}
    </div>
  );
}

export function RecentsScreen() {
  const { notebooks, counts, ready } = useLibraryData();
  if (!ready) return <div className="content"><Header title="Recents" /></div>;
  const opened = notebooks!.filter((n) => n.lastOpenedAt).sort((a, b) => (b.lastOpenedAt ?? 0) - (a.lastOpenedAt ?? 0));
  const edited = [...notebooks!].sort((a, b) => b.modifiedAt - a.modifiedAt);
  return (
    <div className="content">
      <Header title="Recents" subtitle="Notebooks you opened or edited lately" />
      {edited.length === 0 ? <EmptyState icon="clock" title="Nothing recent" message="Notebooks you open or edit show up here." /> : (
        <>
          {opened.length > 0 && <Section title="Recently Opened"><div className="grid">{opened.map((n) => <NotebookTile key={n.id} nb={n} pages={counts!.get(n.id) ?? 0} />)}</div></Section>}
          <Section title="Recently Edited"><div className="grid">{edited.map((n) => <NotebookTile key={n.id} nb={n} pages={counts!.get(n.id) ?? 0} />)}</div></Section>
        </>
      )}
    </div>
  );
}
