export interface RGB { r: number; g: number; b: number } // 0...1

export function parseHex(hex: string): RGB | null {
  let s = hex.trim();
  if (s.startsWith("#")) s = s.slice(1);
  if (!/^[0-9a-fA-F]{6}$/.test(s)) return null;
  const v = parseInt(s, 16);
  return { r: ((v >> 16) & 255) / 255, g: ((v >> 8) & 255) / 255, b: (v & 255) / 255 };
}

export function formatHex({ r, g, b }: RGB): string {
  const c = (x: number) => Math.round(Math.max(0, Math.min(1, x)) * 255).toString(16).padStart(2, "0").toUpperCase();
  return `#${c(r)}${c(g)}${c(b)}`;
}

/** WCAG relative luminance (0 dark ... 1 light). Falls back to mid-gray for invalid input. */
export function luminance(hex: string): number {
  const c = parseHex(hex) ?? { r: 0.5, g: 0.5, b: 0.5 };
  return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
}

export function rgba(hex: string, alpha: number): string {
  const c = parseHex(hex) ?? { r: 0.5, g: 0.5, b: 0.5 };
  return `rgba(${Math.round(c.r * 255)}, ${Math.round(c.g * 255)}, ${Math.round(c.b * 255)}, ${alpha})`;
}
