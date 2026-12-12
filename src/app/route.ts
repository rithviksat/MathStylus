import { useEffect, useState } from "react";

export type Route =
  | { name: "home" }
  | { name: "library"; folderId: string | null }
  | { name: "favorites" }
  | { name: "recents" }
  | { name: "settings" }
  | { name: "notebook"; id: string };

export function parseRoute(hash: string): Route {
  const parts = hash.replace(/^#\/?/, "").split("/").filter(Boolean);
  switch (parts[0]) {
    case "library": return { name: "library", folderId: parts[1] ?? null };
    case "favorites": return { name: "favorites" };
    case "recents": return { name: "recents" };
    case "settings": return { name: "settings" };
    case "notebook": return parts[1] ? { name: "notebook", id: parts[1] } : { name: "home" };
    default: return { name: "home" };
  }
}

export function routeHref(r: Route): string {
  switch (r.name) {
    case "home": return "#/";
    case "library": return r.folderId ? `#/library/${r.folderId}` : "#/library";
    case "favorites": return "#/favorites";
    case "recents": return "#/recents";
    case "settings": return "#/settings";
    case "notebook": return `#/notebook/${r.id}`;
  }
}

export function navigate(r: Route): void {
  location.hash = routeHref(r);
}

export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(() => parseRoute(location.hash));
  useEffect(() => {
    const on = () => setRoute(parseRoute(location.hash));
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  return route;
}
