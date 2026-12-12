import { describe, expect, it } from "vitest";
import { sortItems } from "../src/core/sorting";
import { canMoveFolder, copyName, cleanedName, insertAfter, moveItems } from "../src/core/rules";
import { formatHex, parseHex } from "../src/core/color";

interface Item { name: string; created: number; modified: number; pinned: boolean }
const acc = { name: (i: Item) => i.name, created: (i: Item) => i.created, modified: (i: Item) => i.modified, pinned: (i: Item) => i.pinned };
const item = (name: string, created = 0, modified = 0, pinned = false): Item => ({ name, created, modified, pinned });
const names = (xs: Item[]) => xs.map((x) => x.name);

describe("sorting", () => {
  it("sorts names in natural order", () => {
    expect(names(sortItems([item("Ch 10"), item("Ch 2"), item("Algebra")], "name", acc))).toEqual(["Algebra", "Ch 2", "Ch 10"]);
  });
  it("sorts dates newest first and keeps pinned first", () => {
    const xs = [item("old", 1000, 1000), item("new", 2000, 2000), item("pinnedOld", 1000, 1000, true)];
    expect(names(sortItems(xs, "modified", acc))).toEqual(["pinnedOld", "new", "old"]);
    expect(names(sortItems(xs, "created", acc, false))).toEqual(["new", "old", "pinnedOld"]);
  });
  it("is stable for equal keys", () => {
    const xs = [0, 1, 2].map((i) => item(`same${i}`));
    expect(names(sortItems(xs, "created", acc))).toEqual(["same0", "same1", "same2"]);
  });
});

describe("folder rules", () => {
  const parents: Record<string, string> = { b: "a", c: "b" }; // a -> b -> c
  const parentOf = (id: string) => parents[id] ?? null;
  it("rejects self and descendant moves", () => {
    expect(canMoveFolder("a", "a", parentOf)).toBe(false);
    expect(canMoveFolder("a", "c", parentOf)).toBe(false);
    expect(canMoveFolder("c", "a", parentOf)).toBe(true);
    expect(canMoveFolder("c", null, parentOf)).toBe(true);
  });
  it("does not hang on a corrupted cycle", () => {
    const cyc: Record<string, string> = { a: "b", b: "a" };
    expect(canMoveFolder("x", "a", (id) => cyc[id] ?? null)).toBe(false);
  });
});

describe("page ordering", () => {
  const abcd = ["a", "b", "c", "d"];
  it("matches native list-move semantics", () => {
    expect(moveItems(abcd, [0], 3)).toEqual(["b", "c", "a", "d"]);
    expect(moveItems(abcd, [3], 0)).toEqual(["d", "a", "b", "c"]);
    expect(moveItems(abcd, [1], 4)).toEqual(["a", "c", "d", "b"]);
    expect(moveItems(abcd, [0, 1], 4)).toEqual(["c", "d", "a", "b"]);
  });
  it("inserts after an index", () => {
    expect(insertAfter("x", ["a", "b"], 0)).toEqual(["a", "x", "b"]);
    expect(insertAfter("x", ["a", "b"], null)).toEqual(["a", "b", "x"]);
    expect(insertAfter("x", ["a", "b"], 1)).toEqual(["a", "b", "x"]);
  });
});

describe("naming + colors", () => {
  it("makes unique copy names", () => {
    expect(copyName("Algebra", ["Algebra"])).toBe("Algebra copy");
    expect(copyName("Algebra", ["Algebra", "Algebra copy"])).toBe("Algebra copy 2");
  });
  it("cleans names", () => {
    expect(cleanedName("  hi  ", "x")).toBe("hi");
    expect(cleanedName("   ", "Untitled")).toBe("Untitled");
  });
  it("round-trips hex", () => {
    const rgb = parseHex("#FF8000")!;
    expect(rgb.r).toBeCloseTo(1, 3);
    expect(rgb.g).toBeCloseTo(128 / 255, 3);
    expect(formatHex(rgb)).toBe("#FF8000");
    expect(parseHex("nope")).toBeNull();
    expect(parseHex("00ff00")).not.toBeNull();
  });
});
