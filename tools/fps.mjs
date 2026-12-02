// npm run fps -- [--root dir] [--quality low|med|high] [--seconds 8] [--cpu 4] [--wave 15] [--json]
// Frame-time probe (v1.70.4, B10 · DEC-281 for 2D): headless Chrome at 390x844 (a phone, DPR 2) with the CPU slowed
// 4x (Emulation.setCPUThrottlingRate), a busy wave on Meadow with ten towers, and the 2D view. Reports the average and
// 95th-percentile time between frames (rAF) and the time the game's own frame took (tick + draw), in milliseconds.
// --impacts auto|on|off sets the Impact effects setting (1.70.4 on). --root measures another checkout (e.g. a worktree of main) with the same script, for before/after numbers.
// Headless Chrome has no WebGL, so the 3D view cannot be measured here. No dependencies, like tools/shots.mjs.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { join, extname, resolve } from 'node:path';
import { existsSync } from 'node:fs';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const root = resolve(opt('--root', new URL('..', import.meta.url).pathname));
const impacts = opt('--impacts', 'auto'), quality = opt('--quality', 'high'), seconds = +opt('--seconds', 8), cpu = +opt('--cpu', 4), wave = +opt('--wave', 15);
const CHROME = process.env.CHROME || ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(existsSync);
if (!CHROME) { console.error('no Chrome found (set CHROME=...)'); process.exit(2); }

export function stats(xs) {
  const s = [...xs].sort((a, b) => a - b);
  if (!s.length) return { n: 0, avg: 0, p95: 0 };
  const avg = s.reduce((a, b) => a + b, 0) / s.length;
  return { n: s.length, avg: Math.round(avg * 10) / 10, p95: Math.round(s[Math.min(s.length - 1, Math.floor(s.length * 0.95))] * 10) / 10 };
}

// The page script: a fresh player past the tutorial, ten towers near the keep, a busy wave, then frames are timed.
const PAGE = (q, secs, wv, imp) => `(async () => {
  for (let i = 0; i < 100 && !window.bastion; i++) await new Promise((r) => setTimeout(r, 100));
  const a = window.bastion; a.profile.nameSet = true; a.profile.tutorialDone = true; a.profile.seenGarrisonNews = true; a.profile.seenGarrison = true;
  a.profile.settings.quality = ${JSON.stringify(q)}; a.profile.settings.view3d = 0; a.profile.settings.impactFx = ${JSON.stringify(imp)};
  Object.keys(localStorage).filter((k) => k.startsWith('bastion.run')).forEach((k) => localStorage.removeItem(k));
  document.querySelectorAll('.modal-back').forEach((d) => d.remove());
  await a.startRun({ mapId: 'meadow', mode: 'normal', seed: 'fps-1' });
  await new Promise((r) => setTimeout(r, 1200));
  const S = a.session, g = S.game; g.gold = 1e6; g.isTowerUnlocked = () => true;
  for (const p of g.map.plots) g.claimed.add(p.k);
  const kinds = ['cannon', 'mage', 'gatling', 'frost', 'archer', 'artillery', 'venom', 'tesla', 'flak', 'ballista'];
  const c = g.map.castle, plots = [...g.map.plots].sort((p, q) => Math.hypot(p.x - c.x, p.y - c.y) - Math.hypot(q.x - c.x, q.y - c.y));
  let i = 0; for (const p of plots) { if (i >= kinds.length) break; if (g.build(kinds[i], p.x, p.y)) i++; }
  const clean = () => { document.querySelectorAll('.modal-back').forEach((d) => d.remove()); S.paused = false; };
  g.castle.maxHp = 1e6; g.castle.hp = 2e5;   // a keep at 20% (its damage effects at their busiest) that cannot fall during the probe
  g.wave = ${wv}; g.startWave(); clean();
  const q = [...g.spawnQueue]; for (let r = 1; r < 4; r++) for (const s of q) g.spawnQueue.push({ ...s, t: s.t + r * 0.7 });   // four times the wave: busy
  g.spawnQueue.sort((x, y) => x.t - y.t);
  await new Promise((r) => setTimeout(r, 2500)); clean();
  const work = [], gaps = []; let last = 0, stop = false;
  const f0 = S.frame.bind(S); S.frame = (t) => { const s = performance.now(); f0(t); work.push(performance.now() - s); };
  const loop = (t) => { if (last) gaps.push(t - last); last = t; if (!stop) requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
  const live = [];
  const foes = [];
  const iv = setInterval(() => { clean(); foes.push(g.enemies.filter((e) => !e.dead).length); live.push((S.fx.parts.length || 0) + (S.fx.imps?.length || 0)); }, 250);
  await new Promise((r) => setTimeout(r, ${secs} * 1000)); stop = true; clearInterval(iv);
  return JSON.stringify({ work, gaps, foes: Math.max(...foes), towers: g.towers.length, live: Math.max(...live) });
})()`;

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml' };
async function main() {
  const server = createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x');
    if (u.pathname.startsWith('/api/')) { res.writeHead(503); return res.end(); }
    let p = join(root, decodeURIComponent(u.pathname)); if (p.endsWith('/')) p += 'index.html';
    try { const b = await readFile(p); res.writeHead(200, { 'content-type': TYPES[extname(p)] || 'application/octet-stream' }); res.end(b); } catch { res.writeHead(404); res.end(); }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}/`;
  const port = 9800 + Math.floor(Math.random() * 400);
  const chrome = spawn(CHROME, ['--headless=new', '--no-sandbox', '--disable-gpu', '--mute-audio', `--remote-debugging-port=${port}`, '--user-data-dir=/tmp/fps-' + port, 'about:blank'], { stdio: 'ignore' });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  let ws;
  for (let i = 0; i < 50 && !ws; i++) { await sleep(200); try { const pg = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page'); if (pg) ws = new WebSocket(pg.webSocketDebuggerUrl); } catch { /* not up yet */ } }
  if (!ws) { chrome.kill(); server.close(); throw new Error('Chrome did not start'); }
  await new Promise((r) => ws.addEventListener('open', r));
  let id = 0; const pending = new Map(), errors = [];
  ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.text); });
  const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  await send('Runtime.enable'); await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await send('Storage.clearDataForOrigin', { origin: url.replace(/\/$/, ''), storageTypes: 'all' });
  await send('Page.navigate', { url }); await sleep(2500);
  await send('Emulation.setCPUThrottlingRate', { rate: cpu });
  const r = await send('Runtime.evaluate', { expression: PAGE(quality, seconds, wave, impacts), awaitPromise: true, timeout: (seconds + 30) * 1000 });
  ws.close(); chrome.kill(); server.close();
  if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text);
  const d = JSON.parse(r.result.result.value);
  const out = { root, quality, cpu, seconds, frame: stats(d.gaps), work: stats(d.work), fps: Math.round(1000 / (stats(d.gaps).avg || 1)), foes: d.foes, towers: d.towers, peakParticles: d.live, errors };
  if (args.includes('--json')) console.log(JSON.stringify(out));
  else console.log(`${quality} ×${cpu} CPU: frame avg ${out.frame.avg} ms p95 ${out.frame.p95} ms (${out.fps} fps) · work avg ${out.work.avg} ms p95 ${out.work.p95} ms · ${d.towers} towers, peak ${d.foes} foes, peak ${d.live} particles`);
}
if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e.message || e); process.exit(1); });
