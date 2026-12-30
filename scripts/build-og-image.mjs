// Renders the 1200 × 630 link-preview card to public/og-default.png.
// Run `node scripts/build-og-image.mjs` after changing the copy or the logo.
// Needs Google Chrome; set CHROME_PATH if it is not in the usual macOS place.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const chrome = process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const out = join(root, 'public/og-default.png');
const data = (path, type) => `data:${type};base64,${readFileSync(join(root, path)).toString('base64')}`;
const font = (path) => data(`node_modules/@fontsource-variable/${path}`, 'font/woff2');

const headline = ['Federal &amp; SLED', 'Proposal Writing', '&amp; Bid Management'];
const subtitle = 'One partner from registration and readiness through submission and contract execution.';
const services = ['Opportunity Assessment', 'Compliance Matrices', 'Technical &amp; Management Volumes', 'Post-Award Support'];
// Isometric stack. `u` runs up and to the right at 30 degrees, `v` down and to
// the right, `z` straight up. Slabs run past the canvas, which trims them.
const origin = [704, 384];
const far = 1000;
const n = (x) => x.toFixed(2);
const project = ([u, v], z) => [origin[0] + (u + v) * 0.866, origin[1] + (v - u) * 0.5 - z];
const path = (points) => `M${points.map((p) => p.map(n).join(' ')).join('L')}Z`;
const mix = (from, to, t) => `#${[1, 3, 5].map((i) => Math.round(parseInt(from.slice(i, i + 2), 16) * (1 - t) + parseInt(to.slice(i, i + 2), 16) * t).toString(16).padStart(2, '0')).join('')}`;

// Rounded rectangle on the ground plane: points with their outward normals.
const outline = ({ u: [u0, u1], v: [v0, v1], r }) => [[u1 - r, v1 - r, 0], [u0 + r, v1 - r, 90], [u0 + r, v0 + r, 180], [u1 - r, v0 + r, 270]]
  .flatMap(([cu, cv, start]) => Array.from({ length: 25 }, (_, i) => {
    const angle = ((start + i * 3.75) * Math.PI) / 180;
    return { at: [cu + r * Math.cos(angle), cv + r * Math.sin(angle)], normal: [Math.cos(angle), Math.sin(angle)] };
  }));

let ids = 0;
// `z` is the height of the top face and `h` the thickness. `end` colors the
// side facing lower left, `side` the long side facing lower right.
const block = ({ z, h, top, light, side, end, edge, ...shape }, casts = []) => {
  const id = `b${ids++}`;
  const points = outline(shape);
  const face = path(points.map((p) => project(p.at, z)));
  // The visible sides are one shape, shaded by a gradient that follows the
  // outline from left to right, so the rounded corners show no seams.
  const front = points.filter(({ normal: [nu, nv] }) => nv - nu >= -1e-9)
    .map((p) => ({ xy: project(p.at, z), below: project(p.at, z - h), t: Math.max(0, p.normal[1]) ** 2 }))
    .sort((p, q) => p.xy[0] - q.xy[0]);
  const [x0, x1] = [front[0].xy[0], front.at(-1).xy[0]];
  const stops = front.map((p) => `<stop offset="${((p.xy[0] - x0) / (x1 - x0)).toFixed(5)}" stop-color="${mix(end, side, p.t)}"/>`).join('');
  const walls = `<linearGradient id="${id}w" gradientUnits="userSpaceOnUse" x1="${n(x0)}" y1="0" x2="${n(x1)}" y2="0">${stops}</linearGradient><path d="${path([...front.map((p) => p.xy), ...front.map((p) => p.below).reverse()])}" fill="url(#${id}w)"/>`;
  const shadows = casts.map(({ by, blur, shift, opacity }) => {
    const cast = { ...by, u: by.u.map((x) => x - shift * 0.35), v: by.v.map((x) => x + shift) };
    return `<path d="${path(outline(cast).map((p) => project(p.at, z)))}" fill="#050a14" opacity="${opacity}" style="filter:blur(${blur}px)"/>`;
  }).join('');
  return `<defs><clipPath id="${id}"><path d="${face}"/></clipPath><linearGradient id="${id}g" gradientUnits="userSpaceOnUse" x1="700" y1="520" x2="1200" y2="120"><stop stop-color="${top}"/><stop offset="1" stop-color="${light}"/></linearGradient></defs>
${walls}<path d="${face}" fill="url(#${id}g)"/><g clip-path="url(#${id})">${shadows}<path d="${face}" fill="none" stroke="${edge}" stroke-width="3.5"/></g>`;
};

const slate = { top: '#2a394e', light: '#31425a', side: '#1e2a3b', end: '#182231', edge: '#40536d' };
const terracotta = { top: '#a85d43', light: '#ae6349', side: '#7c412d', end: '#6b3726', edge: '#b97157' };
const base = { u: [0, far], v: [30, 352], r: 40, z: 0, h: 30, top: '#182233', light: '#1c283b', side: '#0b121e', end: '#080d17', edge: '#33435b' };
const middle = { u: [-14, far], v: [20, 304], r: 40, z: 76, h: 32, ...slate };
const main = { u: [0, far], v: [0, 226], r: 40, z: 156, h: 36, ...terracotta };
const middlePill = { u: [70, 440], v: [232, 278], r: 22, z: 90, h: 14, top: '#17243a', light: '#1b2a42', side: '#0f192a', end: '#0c1522', edge: '#2d405c' };
const accent = { u: [104, far], v: [318, 334], r: 8, z: 40, h: 10, ...terracotta };
const mainPill = { u: [44, 270], v: [104, 182], r: 38, z: 180, h: 24, top: '#b0644a', light: '#b56a50', side: '#7c412d', end: '#6b3726', edge: '#c98469' };
const slimPill = { u: [190, 540], v: [24, 62], r: 18, z: 172, h: 16, ...slate };
const frame = (u, v, opacity) => `<path d="${path(outline({ u: [u, far], v: [v, v + 12], r: 6 }).map((p) => project(p.at, 156)))}" fill="#3e475b" opacity="${opacity}"/>`;

const stack = `<svg class="stack" width="1200" height="630" viewBox="0 0 1200 630">
${frame(150, -52, 0.5)}${frame(250, -92, 0.3)}
${block(base, [{ by: middle, blur: 16, shift: 22, opacity: 0.55 }, { by: accent, blur: 5, shift: 14, opacity: 0.6 }])}
${block(accent)}
${block(middle, [{ by: main, blur: 16, shift: 28, opacity: 0.7 }, { by: middlePill, blur: 5, shift: 8, opacity: 0.55 }])}
${block(middlePill)}
${block(main, [{ by: slimPill, blur: 7, shift: 12, opacity: 0.45 }, { by: mainPill, blur: 9, shift: 16, opacity: 0.45 }])}
${block(slimPill)}
${block(mainPill)}
</svg>`;

const html = `<!doctype html><meta charset="utf-8"><style>
@font-face { font-family: Newsreader; font-weight: 200 800; src: url(${font('newsreader/files/newsreader-latin-opsz-normal.woff2')}); }
@font-face { font-family: Hanken; font-weight: 100 900; src: url(${font('hanken-grotesk/files/hanken-grotesk-latin-wght-normal.woff2')}); }
* { margin: 0; box-sizing: border-box; }
body { position: relative; width: 1200px; height: 630px; overflow: hidden; background: #0f1726; color: #f8f9fa; font: 400 24px/1.4 Hanken; }
.copy { position: absolute; inset: 46px auto 46px 64px; width: 720px; display: flex; flex-direction: column; }
.logo { display: block; height: 52px; align-self: flex-start; margin-left: -3px; }
h1 { margin-top: 28px; font: 500 65px/1.03 Newsreader; font-optical-sizing: auto; letter-spacing: -0.02em; }
.sub { margin-top: 18px; max-width: 590px; color: #c3c5ca; }
ul { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 20px; padding: 0; list-style: none; }
li { padding: 5px 13px; border: 1px solid #3b4254; background: #1c2539; color: #c3c5ca; font-size: 18px; font-weight: 500; }
.site { display: flex; align-items: center; gap: 11px; margin-top: auto; font-weight: 600; line-height: 1; }
.stack { position: absolute; inset: 0; }
</style>
${stack}
<div class="copy">
  <img class="logo" src="${data('public/logos/brief-mason-horizontal-dark-mode.svg', 'image/svg+xml')}">
  <h1>${headline.join('<br>')}</h1>
  <p class="sub">${subtitle}</p>
  <ul>${services.map((s) => `<li>${s}</li>`).join('')}</ul>
  <p class="site"><svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="#a85d43" stroke-width="3.5"><path d="M2.5 17.5 16 4M5 3.5h11.5V15"/></svg>briefmason.com</p>
</div>`;

const temp = mkdtempSync(join(tmpdir(), 'brief-mason-og-'));
try {
  writeFileSync(join(temp, 'card.html'), html);
  execFileSync(chrome, [
    '--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1', '--window-size=1200,630',
    '--virtual-time-budget=3000', `--user-data-dir=${join(temp, 'profile')}`, `--screenshot=${out}`, `file://${join(temp, 'card.html')}`,
  ], { stdio: 'ignore', timeout: 45000 });
} finally {
  rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
const png = readFileSync(out);
const size = `${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`;
if (size !== '1200x630') throw new Error(`Expected 1200x630, got ${size}`);
console.log(`Wrote public/og-default.png (${size}, ${Math.round(png.length / 1024)} KB)`);
