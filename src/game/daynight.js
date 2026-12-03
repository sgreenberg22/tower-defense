// The 3D day/night cycle (v1.70.4, B10 · DEC-262/263/264). Pure numbers, no three.js, so the colour curve can be tested in
// Node. Each wave moves the sun on by an eighth of a day: the first wave is early morning, the third about noon, the
// sixth dusk, the seventh and eighth night, and dawn breaks as the ninth begins; then round again. Visual only: the simulation never reads any of this
// (Night Siege, which does hide foes, is a mode of its own and keeps its own darkness).
//
// Gated by qualityCaps().dayNight: Full graphics only, never with Reduced motion (src/game/quality.js). With the cap off
// the renderer keeps the biome's own steady light, exactly as before.
//
// The values are multipliers on the biome's own light (so the Ashlands stay red and the Frostlands stay cold), and the
// night is a soft blue one: the sun never drops below 40% and the ambient light below 62%, so foes and roads stay readable.

export const DAY_WAVES = 8;           // waves in one full day
export const DAY_START = 0.055;       // wave 1: early morning (so wave 6 lands on dusk, 0.68)
export const DAY_EASE = 7;            // seconds the sky takes to move to the next wave's hour
export const NIGHT_FLOOR = { sun: 0.4, amb: 0.62 };

// Key hours (t in 0..1 of a day). sun/amb/hemi: light multipliers; col: sun colour; elev: sun height in radians;
// fog: a tint for the fog and sky haze and how strongly it applies; night: 0..1, how much the torches show.
export const KEYS = [
  { t: 0.0, sun: 0.72, amb: 0.82, hemi: 0.85, col: '#ffb27a', elev: 0.2, fog: '#f2b48a', fogAmt: 0.22, night: 0.25 },   // dawn
  { t: 0.12, sun: 0.94, amb: 0.95, hemi: 0.96, col: '#ffe2bf', elev: 0.62, fog: '#f6dcc0', fogAmt: 0.08, night: 0 },   // morning
  { t: 0.35, sun: 1.0, amb: 1.0, hemi: 1.0, col: '#fff3dc', elev: 1.05, fog: '#ffffff', fogAmt: 0, night: 0 },          // noon
  { t: 0.55, sun: 0.96, amb: 0.97, hemi: 0.98, col: '#ffe6c2', elev: 0.72, fog: '#f6dcc0', fogAmt: 0.06, night: 0 },   // afternoon
  { t: 0.68, sun: 0.74, amb: 0.84, hemi: 0.86, col: '#ff9658', elev: 0.22, fog: '#ec9a6e', fogAmt: 0.26, night: 0.3 }, // dusk
  { t: 0.8, sun: 0.42, amb: 0.64, hemi: 0.62, col: '#a9b8ff', elev: 0.62, fog: '#1d2850', fogAmt: 0.34, night: 1 },    // night (moonlight)
  { t: 0.92, sun: 0.4, amb: 0.62, hemi: 0.6, col: '#9fb0ff', elev: 0.7, fog: '#18214a', fogAmt: 0.36, night: 1 },      // deep night
  { t: 1.0, sun: 0.72, amb: 0.82, hemi: 0.85, col: '#ffb27a', elev: 0.2, fog: '#f2b48a', fogAmt: 0.22, night: 0.25 },   // dawn again
];

const hex = (h) => { const n = parseInt(h.slice(1), 16); return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; };
const RGB = KEYS.map((k) => ({ col: hex(k.col), fog: hex(k.fog) }));
const smooth = (x) => x * x * (3 - 2 * x);

// The hour of the day a wave sits at (0..1).
export function hourForWave(wave) {
  const w = Math.max(1, wave | 0);
  const t = DAY_START + (w - 1) / DAY_WAVES;
  return t - Math.floor(t);
}

// The light at hour t, written into `out` (reused every frame: no allocation). Colours are [r, g, b] in 0..1.
export function sampleDay(t, out = { col: [1, 1, 1], fog: [1, 1, 1] }) {
  t -= Math.floor(t);
  let i = 0;
  while (i < KEYS.length - 2 && t > KEYS[i + 1].t) i++;
  const a = KEYS[i], b = KEYS[i + 1], k = smooth(Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t || 1))));
  const L = (x, y) => x + (y - x) * k;
  out.t = t;
  out.sun = Math.max(NIGHT_FLOOR.sun, L(a.sun, b.sun));
  out.amb = Math.max(NIGHT_FLOOR.amb, L(a.amb, b.amb));
  out.hemi = L(a.hemi, b.hemi);
  out.elev = L(a.elev, b.elev);
  out.fogAmt = L(a.fogAmt, b.fogAmt);
  out.night = L(a.night, b.night);
  const ca = RGB[i].col, cb = RGB[i + 1].col, fa = RGB[i].fog, fb = RGB[i + 1].fog;
  for (let c = 0; c < 3; c++) { out.col[c] = L(ca[c], cb[c]); out.fog[c] = L(fa[c], fb[c]); }
  // the sun crosses the sky from east (t≈0) to west (t≈0.7); at night the moon takes the same arc again
  out.azim = (t < 0.74 ? t / 0.74 : (t - 0.74) / 0.26) * Math.PI - Math.PI / 2;
  return out;
}

// Eases the shown hour towards the wave's hour, always forwards (dusk → night → dawn, never back through noon).
export class DayClock {
  constructor() { this.t = null; this.target = null; }
  // wave: the wave being fought (or prepared); dt: seconds since the last frame. Returns the hour to show.
  step(wave, dt) {
    const goal = hourForWave(wave);
    if (this.t === null) { this.t = goal; this.target = goal; return this.t; }
    this.target = goal;
    let d = goal - this.t; d -= Math.floor(d);               // forwards distance, 0..1
    if (d > 0.5) { this.t = goal; return this.t; }          // a jump (a save loaded, a big skip): no long sweep round the clock
    const step = Math.min(d, (dt / DAY_EASE) * Math.max(d, 1 / DAY_WAVES));
    this.t += step; this.t -= Math.floor(this.t);
    return this.t;
  }
}
