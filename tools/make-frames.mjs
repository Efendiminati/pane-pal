// Makes ascii/girl.json, her frames for the terminal, from the 3D avatar.
//
//   node tools/make-frames.mjs [model.vrm] [out.json]
//
// Needs esbuild, three, @pixiv/three-vrm and @pixiv/three-vrm-animation where node finds them
// (NODE_PATH works), and Microsoft Edge or Chrome (or its path in BROWSER).
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const model = process.argv[2] ?? join(root, 'window/model.vrm');
const out = process.argv[3] ?? join(root, 'ascii/girl.json');
const LETTERS = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789+/'; // one for each palette color
const browser = [
  process.env.BROWSER,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium',
].find(path => path && existsSync(path));
if (!browser) throw new Error('No browser found: set BROWSER to the path of Edge or Chrome');

/** Median cut: splits the colors into as many groups as there are letters, and keeps each group's mean. */
function makePalette(counts) {
  const boxes = [[...counts].map(([key, n]) => ({ rgb: [key >> 16, (key >> 8) & 255, key & 255], n }))];
  const spread = box => [0, 1, 2].map(i => Math.max(...box.map(c => c.rgb[i])) - Math.min(...box.map(c => c.rgb[i])));
  while (boxes.length < LETTERS.length) {
    const wide = boxes.map(box => Math.max(...spread(box)) * Math.sqrt(box.reduce((sum, c) => sum + c.n, 0)));
    const at = wide.indexOf(Math.max(...wide));
    if (boxes[at].length < 2) break;
    const box = boxes[at];
    const axis = spread(box).indexOf(Math.max(...spread(box)));
    box.sort((a, b) => a.rgb[axis] - b.rgb[axis]);
    const half = box.reduce((sum, c) => sum + c.n, 0) / 2;
    let seen = 0;
    let cut = box.findIndex(c => (seen += c.n) >= half) + 1;
    cut = Math.max(1, Math.min(box.length - 1, cut));
    boxes.splice(at, 1, box.slice(0, cut), box.slice(cut));
  }
  return boxes.map(box => {
    const n = box.reduce((sum, c) => sum + c.n, 0);
    return [0, 1, 2].map(i => Math.round(box.reduce((sum, c) => sum + c.rgb[i] * c.n, 0) / n));
  });
}

/** Rows repeat a lot between frames, so each is stored once and a frame is a list of row numbers. */
function compact({ sizes, clips }) {
  const counts = new Map();
  const key = (colors, i) => ((colors[i * 3] & 0xfc) << 16) | ((colors[i * 3 + 1] & 0xfc) << 8) | (colors[i * 3 + 2] & 0xfc);
  const frames = Object.values(clips).flat();
  for (const frame of frames) {
    for (const [glyphs, colors] of Object.values(frame)) {
      for (let i = 0; i < glyphs.length; i++) if (glyphs[i] !== ' ') counts.set(key(colors, i), (counts.get(key(colors, i)) ?? 0) + 1);
    }
  }
  const palette = makePalette(counts);
  const letters = new Map([...counts.keys()].map(k => {
    const rgb = [k >> 16, (k >> 8) & 255, k & 255];
    const far = palette.map(p => p.reduce((sum, v, i) => sum + (v - rgb[i]) ** 2, 0));
    return [k, LETTERS[far.indexOf(Math.min(...far))]];
  }));
  const made = { fps: 8, palette: palette.map(p => p.map(v => v.toString(16).padStart(2, '0')).join('')), sizes: {} };
  for (const [size, [columns, rows]] of Object.entries(sizes)) {
    const known = new Map();
    const pack = ([glyphs, colors]) => Array.from({ length: rows }, (_, y) => {
      const text = glyphs.slice(y * columns, (y + 1) * columns).trimEnd();
      const row = `${text}\t${[...text].map((g, x) => (g === ' ' ? ' ' : letters.get(key(colors, y * columns + x)))).join('')}`;
      if (!known.has(row)) known.set(row, known.size);
      return known.get(row);
    });
    const packed = Object.fromEntries(Object.entries(clips).map(([name, list]) => [name, list.map(frame => pack(frame[size]))]));
    made.sizes[size] = { columns, rows, lines: [...known.keys()], clips: packed };
  }
  return made;
}

const { build } = createRequire(import.meta.url)('esbuild');
const page = await build({ entryPoints: [join(root, 'tools/frames-page.js')], bundle: true, format: 'iife', write: false, nodePaths: (process.env.NODE_PATH ?? '').split(delimiter).filter(Boolean) });
const profile = mkdtempSync(join(tmpdir(), 'pane-pal-frames-'));
const html = '<!doctype html><meta charset="utf-8"><style>body{margin:0}#stage{position:relative;width:368px;height:416px}canvas{width:100%;height:100%;display:block}</style><div id="stage"><canvas id="c"></canvas></div><script>onerror = message => { fetch("/failed", { method: "POST", body: message }); };</script><script src="page.js"></script>';

const result = await new Promise((resolve, reject) => {
  const server = createServer((req, res) => {
    if (req.method === 'POST') {
      const parts = [];
      req.on('data', part => parts.push(part)).on('end', () => {
        res.end();
        server.close();
        child.kill();
        const body = Buffer.concat(parts).toString();
        if (req.url === '/done') resolve(JSON.parse(body));
        else reject(new Error(body));
      });
    } else if (req.url.startsWith('/at/')) {
      console.error(decodeURIComponent(req.url.slice(4)));
      res.end();
    } else if (req.url === '/page.js') res.setHeader('content-type', 'text/javascript').end(page.outputFiles[0].text);
    else if (req.url === '/model.vrm') res.end(readFileSync(model));
    else res.setHeader('content-type', 'text/html').end(html);
  });
  let child;
  server.listen(0, '127.0.0.1', () => {
    child = spawn(browser, ['--headless=new', `--user-data-dir=${profile}`, '--force-device-scale-factor=1', '--no-first-run', '--disable-sync', '--incognito', '--inprivate', `http://127.0.0.1:${server.address().port}/`], { stdio: 'ignore' });
    child.on('error', reject);
  });
  setTimeout(() => { child?.kill(); reject(new Error('The browser took more than 5 minutes')); }, 300_000).unref();
});

const made = compact(result);
writeFileSync(out, JSON.stringify(made));
console.log(`${Math.round(JSON.stringify(made).length / 1024)} KB, ${Object.values(made.sizes.large.clips).reduce((n, c) => n + c.length, 0)} frames in ${Object.keys(made.sizes.large.clips).length} clips, ${made.sizes.large.lines.length} + ${made.sizes.small.lines.length} rows`);
try { rmSync(profile, { recursive: true, force: true, maxRetries: 25, retryDelay: 200 }); } catch { /* the browser is still closing; the system clears it */ }
