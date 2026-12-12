import { useEffect, useState } from "react";
import { useRegisterSW } from "virtual:pwa-register/react";
import { requestPersistentStorage } from "../db/db";
import { useFolders } from "../db/hooks";
import { FavoritesScreen, HomeScreen, LibraryScreen, RecentsScreen } from "../library/screens";
import { SettingsScreen } from "../library/SettingsScreen";
import { FolderSheet, MoveSheet, NotebookSheet } from "../library/sheets";
import { MovePagesSheet, PagePaperSheet, PageTypeSheet, RenamePageSheet } from "../notebook/sheets";
import { NotebookScreen } from "../notebook/NotebookScreen";
import { Icon, type IconName } from "../ui/Icon";
import { ConfirmDialog, Toast } from "../ui/Sheet";
import { useUI } from "../ui/ui";
import { navigate, routeHref, useRoute, type Route } from "./route";
import { applyTheme, useSettings } from "./settings";

const NAV: { route: Route; label: string; icon: IconName; match: (r: Route) => boolean }[] = [
  { route: { name: "home" }, label: "Home", icon: "home", match: (r) => r.name === "home" },
  { route: { name: "library", folderId: null }, label: "Library", icon: "library", match: (r) => r.name === "library" },
  { route: { name: "favorites" }, label: "Favorites", icon: "star", match: (r) => r.name === "favorites" },
  { route: { name: "recents" }, label: "Recents", icon: "clock", match: (r) => r.name === "recents" }
];

function SheetHost() {
  const sheet = useUI((s) => s.sheet);
  if (!sheet) return null;
  switch (sheet.kind) {
    case "folder": return sheet.mode === "create" ? <FolderSheet mode="create" parentId={sheet.parentId} /> : <FolderSheet mode="edit" id={sheet.id} />;
    case "notebook": return sheet.mode === "create" ? <NotebookSheet mode="create" folderId={sheet.folderId} /> : <NotebookSheet mode="edit" id={sheet.id} />;
    case "move": return <MoveSheet target={sheet.target} id={sheet.id} />;
    case "pagePaper": return <PagePaperSheet pageId={sheet.pageId} />;
    case "renamePage": return <RenamePageSheet pageId={sheet.pageId} />;
    case "pageType": return <PageTypeSheet pageIds={sheet.pageIds} />;
    case "movePages": return <MovePagesSheet notebookId={sheet.notebookId} pageIds={sheet.pageIds} />;
  }
}

function UpdateBanner() {
  const { needRefresh: [needRefresh], offlineReady: [offlineReady, setOfflineReady], updateServiceWorker } = useRegisterSW({
    onRegisterError: (e) => console.error("Service worker failed", e)
  });
  useEffect(() => {
    if (!offlineReady) return;
    const t = setTimeout(() => setOfflineReady(false), 4000);
    return () => clearTimeout(t);
  }, [offlineReady, setOfflineReady]);
  if (needRefresh) {
    return (
      <div className="banner" role="status">
        <span>A new version of MathStylus is ready.</span>
        <button className="btn btn-primary small" onClick={() => void updateServiceWorker(true)}>Reload</button>
      </div>
    );
  }
  if (offlineReady) return <div className="banner" role="status"><Icon name="check" size={16} /> Ready to use offline</div>;
  return null;
}

export function App() {
  const route = useRoute();
  const appearance = useSettings((s) => s.appearance);
  const accent = useSettings((s) => s.accent);
  const folders = useFolders() ?? [];
  const [navOpen, setNavOpen] = useState(false);

  useEffect(() => applyTheme(appearance, accent), [appearance, accent]);
  useEffect(() => { void requestPersistentStorage(); }, []);
  useEffect(() => setNavOpen(false), [route]);

  const inNotebook = route.name === "notebook";
  const pinned = folders.filter((f) => f.isPinned).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));

  return (
    <>
      {inNotebook ? (
        <NotebookScreen key={route.id} id={route.id} />
      ) : (
        <div className={`shell${navOpen ? " nav-open" : ""}`}>
          <nav className="sidebar" aria-label="Main">
            <div className="brand"><img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" width={34} height={34} /><span>MathStylus</span></div>
            <div className="nav-list">
              {NAV.map((n) => (
                <a key={n.label} href={routeHref(n.route)} className={`nav-item${n.match(route) ? " active" : ""}`} aria-current={n.match(route) ? "page" : undefined}><Icon name={n.icon} size={21} />{n.label}</a>
              ))}
              {pinned.length > 0 && <div className="nav-section">Pinned folders</div>}
              {pinned.map((f) => (
                <a key={f.id} href={routeHref({ name: "library", folderId: f.id })} className={`nav-item${route.name === "library" && route.folderId === f.id ? " active" : ""}`}><Icon name="folder" size={21} style={{ color: f.colorHex }} />{f.name}</a>
              ))}
            </div>
            <div className="sidebar-foot">
              <button className="btn btn-primary wide" onClick={() => useUI.getState().openSheet({ kind: "notebook", mode: "create", folderId: route.name === "library" ? route.folderId : null })}><Icon name="plus" size={18} />New Notebook</button>
              <a href={routeHref({ name: "settings" })} className={`nav-item${route.name === "settings" ? " active" : ""}`}><Icon name="settings" size={21} />Settings</a>
            </div>
          </nav>
          <div className="nav-scrim" onClick={() => setNavOpen(false)} />
          <main className="main">
            <button className="icon-btn menu-toggle" aria-label="Menu" onClick={() => setNavOpen(true)}><Icon name="sidebar" size={22} /></button>
            {route.name === "home" && <HomeScreen />}
            {route.name === "library" && <LibraryScreen key={route.folderId ?? "root"} folderId={route.folderId} />}
            {route.name === "favorites" && <FavoritesScreen />}
            {route.name === "recents" && <RecentsScreen />}
            {route.name === "settings" && <SettingsScreen />}
          </main>
        </div>
      )}
      <SheetHost />
      <ConfirmDialog />
      <Toast />
      <UpdateBanner />
    </>
  );
}

export { navigate };
