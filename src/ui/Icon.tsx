import type { CSSProperties } from "react";

const c = (cx: number, cy: number, r: number) => `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;

/** Stroke icons on a 24x24 grid. Hand-authored so the app needs no icon font or network. */
const PATHS = {
  home: "M3 11l9-8 9 8M5 10v10h14V10M10 20v-6h4v6",
  library: "M4 4v16M9 4v16M14.5 5.5l3.8-1 3 14.5-3.8 1z",
  star: "M12 3l2.7 5.8 6.3.7-4.7 4.3 1.3 6.2L12 17l-5.6 3 1.3-6.2L3 9.5l6.3-.7z",
  clock: `${c(12, 12, 9)}M12 7v5l3.5 2`,
  settings: "M4 7h9M17 7h3M4 12h3M11 12h9M4 17h11M19 17h1" + c(15, 7, 2) + c(9, 12, 2) + c(17, 17, 2),
  plus: "M12 5v14M5 12h14",
  folder: "M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z",
  folderPlus: "M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2zM12 10.5v5M9.5 13h5",
  book: "M5 4h11a3 3 0 013 3v13H8a3 3 0 01-3-3zM5 17a3 3 0 013-3h11",
  pen: "M12 3l5.5 9.5L12 21l-5.5-8.5zM12 12.5v8.5" + c(12, 11.5, 1.2),
  pencil: "M4 20l1-4L16.5 4.5a2 2 0 013 0l0 0a2 2 0 010 3L8 19zM14 7l3 3M4 20l4-1",
  highlighter: "M9 11l4 4M4.5 19.5L8 19l10-10-3-3L5 16zM3 21h8",
  eraser: "M7 21h12M5.5 13.5l8-8a2 2 0 013 0l3 3a2 2 0 010 3L11 20H7.5z",
  lasso: "M12 4c-5 0-9 2-9 5s4 5 9 5 9-2 9-5-4-5-9-5zM9.5 14c-1.5 3 0 5 2 6",
  laser: c(12, 12, 3) + "M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1",
  hand: "M8 12V6.5a1.5 1.5 0 013 0V11M11 11V4.5a1.5 1.5 0 013 0V11M14 11V6.5a1.5 1.5 0 013 0V13c0 4.5-2.5 7-6.5 7-3 0-4.5-1.5-6-4l-1-1.8a1.5 1.5 0 012.3-1.8L8 14.5",
  undo: "M9 14L4 9l5-5M4 9h10a6 6 0 010 12h-3",
  redo: "M15 14l5-5-5-5M20 9H10a6 6 0 000 12h3",
  sidebar: "M3.5 5h17v14h-17zM9 5v14",
  chevronLeft: "M15 5l-7 7 7 7",
  chevronRight: "M9 5l7 7-7 7",
  chevronDown: "M5 9l7 7 7-7",
  chevronUp: "M5 15l7-7 7 7",
  bookmark: "M6.5 3.5h11v17L12 16.5l-5.5 4z",
  paper: "M6 3h9l4 4v14H6zM15 3v4h4",
  trash: "M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3",
  copy: "M9 9h11v11H9zM5 15V4h11",
  move: "M5 12h14M13 6l6 6-6 6",
  more: c(5, 12, 1.2) + c(12, 12, 1.2) + c(19, 12, 1.2),
  check: "M5 12.5l4.5 4.5L19 7",
  search: c(11, 11, 6.5) + "M20 20l-4.5-4.5",
  pin: "M9 3.5h6l-1 6 3 3H7l3-3zM12 12.5V21",
  edit: "M4 20h4L19 9l-4-4L4 16z",
  image: "M3.5 5h17v14h-17zM3.5 16l5-5 5 5 3-3 4 4" + c(8.5, 9, 1),
  x: "M6 6l12 12M18 6L6 18",
  download: "M12 4v11M7 11l5 5 5-5M5 20h14",
  upload: "M12 16V5M7 9l5-5 5 5M5 20h14",
  cut: c(6, 7, 2.5) + c(6, 17, 2.5) + "M8 8.5L20 18M8 15.5L20 6",
  paste: "M9 4h6v3H9zM7 5.5H5v15h14v-15h-2",
  palette: "M12 3a9 9 0 100 18c1.5 0 2-1 1.5-2s0-2.5 1.5-2.5H17a4 4 0 004-4c0-5-4-9.5-9-9.5z" + c(7.5, 11, 1) + c(10, 7, 1) + c(15, 7.5, 1),
  pageAdd: "M6 3h9l4 4v14H6zM15 3v4h4M12.5 11v6M9.5 14h6",
  duplicate: "M8 8h12v12H8zM4 16V4h12",
  shapes: "M3.5 3.5h9v9h-9zM17 9.5a4.5 4.5 0 100 9 4.5 4.5 0 000-9zM8 21l3.5-6 3.5 6z",
  ruler: "M3 15l12-12 6 6L9 21zM8 8l2 2M11 5l2 2M5 11l2 2M14 14l2 2M17 11l2 2M11 17l2 2",
  text: "M5 6V4h14v2M12 4v16M9 20h6",
  cursor: "M5 3l14 7-6 2-2 6z"
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 22, fill = false, style, className }: { name: IconName; size?: number; fill?: boolean; style?: CSSProperties; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={fill ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      style={style}
      className={className}
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
