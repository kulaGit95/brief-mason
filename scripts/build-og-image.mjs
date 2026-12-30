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
// Same tones, order and offsets as src/components/Volumes.astro.
const slabs = [['#1c2539', 176], ['#3e475b', 24], ['#a85d43', 112], ['#2a3347', 60]];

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
.slab { position: absolute; right: -40px; height: 86px; border-radius: 34.5px; }
</style>
${slabs.map(([tone, left], i) => `<div class="slab" style="background:${tone};top:${111 + i * 107.5}px;left:${800 + left * 0.768}px"></div>`).join('')}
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
