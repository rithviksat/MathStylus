import { memo, useMemo } from "react";
import type { PageRow } from "../db/db";
import { makeTemplateGeometry } from "./templates";

export interface Paper {
  template: PageRow["template"];
  backgroundHex: string;
  gridHex: string;
  spacing: number;
  width: number;
  height: number;
  margins: PageRow["margins"];
}

export const paperOf = (p: PageRow): Paper => ({ template: p.template, backgroundHex: p.backgroundHex, gridHex: p.gridHex, spacing: p.spacing, width: p.width, height: p.height, margins: p.margins });

/** Vector paper (crisp at any zoom, no bitmap memory). Shared by pages, thumbnails and previews. */
/** `lineScale` > 1 thickens lines for tiny renderings (thumbnails) so they stay visible. */
export const PaperSvg = memo(function PaperSvg({ paper, lineScale = 1 }: { paper: Paper; lineScale?: number }) {
  const { template, backgroundHex, gridHex, spacing, width, height, margins } = paper;
  const { minor, major, dots } = useMemo(() => {
    const g = makeTemplateGeometry(template, width, height, spacing, margins);
    const f = (n: number) => Math.round(n * 100) / 100;
    const seg = (w: "minor" | "major") => g.segments.filter((s) => s.weight === w).map((s) => `M${f(s.x1)} ${f(s.y1)}L${f(s.x2)} ${f(s.y2)}`).join("");
    return { minor: seg("minor"), major: seg("major"), dots: g.dots.map((d) => `M${f(d.x)} ${f(d.y)}h0`).join("") };
  }, [template, width, height, spacing, margins]);
  return (
    <svg className="paper-svg" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden="true">
      <rect width={width} height={height} fill={backgroundHex} />
      {minor && <path d={minor} stroke={gridHex} strokeOpacity={0.8} strokeWidth={0.5 * lineScale} fill="none" />}
      {major && <path d={major} stroke={gridHex} strokeWidth={0.9 * lineScale} fill="none" />}
      {dots && <path d={dots} stroke={gridHex} strokeWidth={2.2 * lineScale} strokeLinecap="round" fill="none" />}
    </svg>
  );
});
