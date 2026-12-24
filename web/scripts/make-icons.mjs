// Builds every logo and icon file in web/public from the "Two in the car" mark
// (version C, with shoulders): npm --prefix web run icons
//
// The mark is drawn on a 120-unit grid. Two parents share one windscreen:
// teal for offering, purple for looking. Below 24 px the shoulders blur
// together, so the 16 px favicon uses bigger heads without them.
import { writeFile } from "node:fs/promises";
import sharp from "sharp";
import ico from "sharp-ico";

const out = (name) => new URL(`../public/${name}`, import.meta.url);

const TEAL = "#0f766e";
const PURPLE = "#5b4fc4";
const INK = "#1c1917";
const WHITE = "#ffffff";
const LILAC = "#c9c3f5";
const DEEP_TEAL = "#0b3d38";

const BODY = "M14 82 v-12 c0-6 3-10 8-14 l10-18 c2-4 6-6 10-6 h36 c4 0 8 2 10 6 l10 18 c5 4 8 8 8 14 v12 a6 6 0 0 1 -6 6 H20 a6 6 0 0 1 -6 -6z";
const WINDOW = "M39 38 h42 c2 0 4 1 5 3 l10 21 H24 l10 -21 c1 -2 3 -3 5 -3z";
// The mark's centre on its grid: x 14 to 106, y 32 (roof) to 97 (wheels).
const CX = 60;
const CY = 64.5;

/** The mark's shapes. `small` drops the shoulders for 16 px. */
function mark({ wheels, body, glass, left, right }, small = false) {
  const people = small
    ? `<circle cx="47" cy="52" r="9" fill="${left}"/><circle cx="73" cy="52" r="9" fill="${right}"/>`
    : `<circle cx="48" cy="48" r="6.5" fill="${left}"/><circle cx="72" cy="48" r="6.5" fill="${right}"/>` +
      `<path d="M37 62 a11 9 0 0 1 22 0z" fill="${left}"/><path d="M61 62 a11 9 0 0 1 22 0z" fill="${right}"/>`;
  return (
    `<circle cx="34" cy="88" r="9" fill="${wheels}"/><circle cx="86" cy="88" r="9" fill="${wheels}"/>` +
    `<path d="${BODY}" fill="${body}"/><path d="${WINDOW}" fill="${glass}"/>${people}`
  );
}

const FULL = { wheels: INK, body: TEAL, glass: WHITE, left: TEAL, right: PURPLE };
const REVERSED = { wheels: DEEP_TEAL, body: WHITE, glass: TEAL, left: WHITE, right: LILAC };

/** The full-colour mark alone, cropped square, for light backgrounds. */
function bareSvg(small = false) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${CX - 50} ${CY - 50} 100 100">${mark(FULL, small)}</svg>`;
}

/**
 * The reversed mark on teal, 512 units square. `width` is the mark's share of
 * the square; `radius` rounds the corners (0 for full-bleed icons, which the
 * platform crops itself).
 */
function tileSvg(width, radius) {
  const s = (512 * width) / 92;
  const t = `translate(${256 - CX * s} ${256 - CY * s}) scale(${s})`;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">` +
    `<rect width="512" height="512" rx="${radius}" fill="${TEAL}"/><g transform="${t}">${mark(REVERSED)}</g></svg>`
  );
}

const png = (svg, size) => sharp(Buffer.from(svg), { density: 600 }).resize(size, size).png().toBuffer();

const files = {
  "logo.svg": bareSvg(), // header wordmark
  "favicon.svg": bareSvg(true), // browser tab
  "icon.svg": tileSvg(0.64, 116), // installed app, rounded
};
for (const [name, svg] of Object.entries(files)) await writeFile(out(name), svg + "\n");

for (const size of [64, 192, 512]) await writeFile(out(`pwa-${size}x${size}.png`), await png(files["icon.svg"], size));
// Maskable icons are cropped to a circle as small as 80% of the width: keep the mark well inside it.
await writeFile(out("maskable-icon-512x512.png"), await png(tileSvg(0.54, 0), 512));
// iOS rounds the corners itself.
await writeFile(out("apple-touch-icon-180x180.png"), await png(tileSvg(0.66, 0), 180));
await writeFile(
  out("favicon.ico"),
  ico.encode([await png(files["favicon.svg"], 16), await png(files["logo.svg"], 32), await png(files["logo.svg"], 48)]),
);
console.log("Icons written to web/public");
