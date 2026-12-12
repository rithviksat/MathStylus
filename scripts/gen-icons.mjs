// Generates app icons + iPad splash screens from vector shapes (no fonts needed).
// Run: npm run icons
import sharp from "sharp";
import { mkdir, writeFile } from "node:fs/promises";

const INDIGO = "#3b5bdb";
const BG = "#f5f5f7";

function iconSvg(size, { maskable = false, rounded = true } = {}) {
  const s = size;
  const inset = maskable ? s * 0.16 : 0; // maskable: keep art inside the safe zone
  const art = s - inset * 2;
  const u = art / 100;
  const ox = inset, oy = inset;
  const X = (v) => (ox + v * u).toFixed(2);
  const Y = (v) => (oy + v * u).toFixed(2);
  const bgRadius = maskable || !rounded ? 0 : s * 0.2237;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}" viewBox="0 0 ${s} ${s}">
  <rect width="${s}" height="${s}" rx="${bgRadius}" fill="${INDIGO}"/>
  <rect x="${X(18)}" y="${Y(14)}" width="${(64 * u).toFixed(2)}" height="${(72 * u).toFixed(2)}" rx="${(7 * u).toFixed(2)}" fill="#ffffff"/>
  <g stroke="#c9d3f5" stroke-width="${(1.2 * u).toFixed(2)}" stroke-linecap="round">
    <line x1="${X(26)}" y1="${Y(32)}" x2="${X(74)}" y2="${Y(32)}"/>
    <line x1="${X(26)}" y1="${Y(46)}" x2="${X(74)}" y2="${Y(46)}"/>
    <line x1="${X(26)}" y1="${Y(60)}" x2="${X(74)}" y2="${Y(60)}"/>
    <line x1="${X(26)}" y1="${Y(74)}" x2="${X(74)}" y2="${Y(74)}"/>
  </g>
  <g stroke="#1c2a6b" stroke-width="${(2.2 * u).toFixed(2)}" stroke-linecap="round">
    <line x1="${X(30)}" y1="${Y(24)}" x2="${X(30)}" y2="${Y(78)}"/>
    <line x1="${X(24)}" y1="${Y(66)}" x2="${X(76)}" y2="${Y(66)}"/>
  </g>
  <path d="M ${X(33)} ${Y(30)} Q ${X(52)} ${Y(100)} ${X(72)} ${Y(30)}" fill="none" stroke="#f08c00" stroke-width="${(3.6 * u).toFixed(2)}" stroke-linecap="round"/>
</svg>`;
}

async function png(svg, file, size) {
  await sharp(Buffer.from(svg)).resize(size, size).png().toFile(file);
}

await mkdir("public/splash", { recursive: true });
await writeFile("public/favicon.svg", iconSvg(512));
await png(iconSvg(512, { rounded: false }), "public/apple-touch-icon.png", 180); // iOS rounds it itself
await png(iconSvg(512), "public/icon-192.png", 192);
await png(iconSvg(512), "public/icon-512.png", 512);
await png(iconSvg(512, { maskable: true }), "public/icon-maskable-512.png", 512);

// iPad splash screens: [css width, css height, pixel ratio]
const ipads = [
  [820, 1180, 2], // iPad 10th gen / Air 10.9
  [810, 1080, 2], // iPad 10.2
  [834, 1194, 2], // iPad Pro 11
  [834, 1112, 2], // iPad Pro/Air 10.5
  [1024, 1366, 2], // iPad Pro 12.9
  [744, 1133, 2] // iPad mini
];
const tags = [];
for (const [w, h, r] of ipads) {
  for (const orient of ["portrait", "landscape"]) {
    const pw = (orient === "portrait" ? w : h) * r;
    const ph = (orient === "portrait" ? h : w) * r;
    const logo = Math.round(Math.min(pw, ph) * 0.22);
    const iconBuf = await sharp(Buffer.from(iconSvg(512))).resize(logo, logo).png().toBuffer();
    const file = `splash/splash-${pw}x${ph}.png`;
    await sharp({ create: { width: pw, height: ph, channels: 4, background: BG } })
      .composite([{ input: iconBuf, left: Math.round((pw - logo) / 2), top: Math.round((ph - logo) / 2) }])
      .png({ compressionLevel: 9 })
      .toFile(`public/${file}`);
    tags.push(
      `    <link rel="apple-touch-startup-image" href="%BASE_URL%${file}" media="(device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${r}) and (orientation: ${orient})" />`
    );
  }
}
await writeFile("scripts/splash-tags.txt", tags.join("\n") + "\n");
console.log("icons + splash generated:", tags.length, "splash images");
