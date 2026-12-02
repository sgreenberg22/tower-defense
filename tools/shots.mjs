// npm run shots -- [name] [--js "<script run before capture>"] [--wait ms]
// Screenshots the game at phone (390x844, touch) and desktop (1280x800) sizes with headless Chrome over the DevTools
// protocol. No dependencies: Node's own http server serves the repo, Node's global WebSocket drives Chrome.
// Also reports console errors and uncaught exceptions, so a batch can show "no new console errors".
// Output: shots/<name>-phone.png, shots/<name>-desktop.png. Exit code 1 if the page logged errors.
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { join, extname } from 'node:path';
import { existsSync } from 'node:fs';

const root = new URL('..', import.meta.url).pathname;
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const name = args[0] && !args[0].startsWith('--') ? args[0] : 'home';
const script = opt('--js', '');
const wait = +opt('--wait', 2500);
const CHROME = process.env.CHROME || ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(existsSync);
if (!CHROME) { console.error('no Chrome found (set CHROME=...)'); process.exit(2); }

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg' };
const server = createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  if (u.pathname.startsWith('/api/')) { res.writeHead(503); return res.end(); }   // offline: the game must cope with no server
  let p = join(root, decodeURIComponent(u.pathname));
  if (p.endsWith('/')) p += 'index.html';
  try { const b = await readFile(p); res.writeHead(200, { 'content-type': TYPES[extname(p)] || 'application/octet-stream' }); res.end(b); }
  catch { res.writeHead(404); res.end(); }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${server.address().port}/`;

const port = 9300 + Math.floor(Math.random() * 500);
// WEBGL=1: software WebGL (SwiftShader), so 3D view shots and their console errors can be checked headless
const gl = process.env.WEBGL ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] : ['--disable-gpu'];
const chrome = spawn(CHROME, ['--headless=new', '--no-sandbox', ...gl, '--mute-audio', `--remote-debugging-port=${port}`, '--user-data-dir=/tmp/shots-' + port, 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ws;
for (let i = 0; i < 50 && !ws; i++) {
  await sleep(200);
  try { const list = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); const pg = list.find((t) => t.type === 'page'); if (pg) ws = new WebSocket(pg.webSocketDebuggerUrl); } catch { /* not up yet */ }
}
if (!ws) { console.error('Chrome did not start'); chrome.kill(); process.exit(2); }
await new Promise((r) => ws.addEventListener('open', r));
let id = 0; const pending = new Map(); const errors = [];
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map((a) => a.value ?? a.description).join(' '));
  if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error' && !/\/api\/|503|Failed to load resource/.test(m.params.entry.text + m.params.entry.url)) errors.push(m.params.entry.text);
});
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
await send('Runtime.enable'); await send('Log.enable'); await send('Page.enable');

const sizes = [{ tag: 'phone', width: 390, height: 844, mobile: true, dpr: 2 }, { tag: 'desktop', width: 1280, height: 800, mobile: false, dpr: 1 }];
await mkdir(join(root, 'shots'), { recursive: true });
for (const s of sizes) {
  await send('Emulation.setDeviceMetricsOverride', { width: s.width, height: s.height, deviceScaleFactor: s.dpr, mobile: s.mobile });
  await send('Emulation.setTouchEmulationEnabled', { enabled: s.mobile, maxTouchPoints: s.mobile ? 5 : 0 });
  // Each pass starts as a fresh player: the phone pass's saved run must not make the desktop pass's startRun wait on a "replace saved run?" confirm
  await send('Storage.clearDataForOrigin', { origin: url.replace(/\/$/, ''), storageTypes: 'all' });
  await send('Page.navigate', { url });
  await sleep(wait);
  if (script) {
    const r = await send('Runtime.evaluate', { expression: `(async () => { ${script} })()`, awaitPromise: true });
    if (r.result?.exceptionDetails) errors.push('--js: ' + (r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text));
    await sleep(wait);
  }
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  const out = join(root, 'shots', `${name}-${s.tag}.png`);
  await writeFile(out, Buffer.from(shot.result.data, 'base64'));
  console.log('wrote', out.replace(root, ''));
}
ws.close(); chrome.kill(); server.close();
if (errors.length) { console.error(`${errors.length} console error(s):\n- ` + [...new Set(errors)].join('\n- ')); process.exit(1); }
console.log('no console errors');
