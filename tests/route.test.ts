import { describe, expect, it } from "vitest";
import { parseRoute, routeHref } from "../src/app/route";

describe("routing", () => {
  it("parses every route", () => {
    expect(parseRoute("")).toEqual({ name: "home" });
    expect(parseRoute("#/")).toEqual({ name: "home" });
    expect(parseRoute("#/library")).toEqual({ name: "library", folderId: null });
    expect(parseRoute("#/library/abc")).toEqual({ name: "library", folderId: "abc" });
    expect(parseRoute("#/favorites")).toEqual({ name: "favorites" });
    expect(parseRoute("#/recents")).toEqual({ name: "recents" });
    expect(parseRoute("#/settings")).toEqual({ name: "settings" });
    expect(parseRoute("#/notebook/xyz")).toEqual({ name: "notebook", id: "xyz" });
  });
  it("falls back to home for unknown or incomplete routes", () => {
    expect(parseRoute("#/nope")).toEqual({ name: "home" });
    expect(parseRoute("#/notebook")).toEqual({ name: "home" });
  });
  it("round-trips", () => {
    for (const r of [{ name: "home" }, { name: "library", folderId: null }, { name: "library", folderId: "f1" }, { name: "notebook", id: "n1" }, { name: "settings" }] as const) {
      expect(parseRoute(routeHref(r))).toEqual(r);
    }
  });
});
