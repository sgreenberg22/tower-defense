// Save-schema versioning (v1.70, DEC-001..003). Every saved shape carries `v`. Loading walks the ordered v→v+1 steps up to
// the current version, so a save from any older release opens; a save from a *newer* release than this one is reported as
// `future` and left for the caller to decide (the profile is kept as it is, a run save is set aside).
//
// Adding a step: bump the version below, add `STEPS[old] = (obj) => newShape`, add a fixture under tests/fixtures/ and
// let tests/dec-migrate.test.mjs load it. Steps take a private copy and must be pure: no storage, no clock, no randomness.
import { DEFAULT_COSMETICS } from '../meta/achievements.js';

export const PROFILE_VERSION = 5;
export const RUN_VERSION = 1;

const clone = (o) => JSON.parse(JSON.stringify(o));
const isObj = (o) => !!o && typeof o === 'object' && !Array.isArray(o);

// Profile v1 → v2: the patches loadProfile used to apply on every load, done once.
//  · The War Banner became the Artillery battery (v1.24): its Keep training level and its tallies carry over.
//  · The default cosmetics (the hero outfit was added later) are owned by everyone.
function profile1to2(p) {
  const keep = isObj(p.keep) ? { ...p.keep } : {};
  if (keep.train_banner) keep.train_artillery = Math.max(keep.train_artillery || 0, keep.train_banner);
  delete keep.train_banner;
  p.keep = keep;
  if (isObj(p.stats)) {
    for (const f of ['builtByTower', 'dmgByTower']) {
      const o = p.stats[f];
      if (isObj(o) && o.banner != null) { const n = { ...o, artillery: (o.artillery || 0) + (Number(o.banner) || 0) }; delete n.banner; p.stats[f] = n; }
    }
  }
  const owned = Array.isArray(p.owned) ? [...p.owned] : [];
  for (const c of DEFAULT_COSMETICS) if (!owned.includes(c)) owned.push(c);
  p.owned = owned;
  return p;
}

// Profile v2 → v3 (v1.70.1, DEC-032): settings gain `keys`, the player's own key bindings. Every v2 save had the fixed
// 1.69 keys, so it starts with no overrides (an empty map = the defaults). A stray non-object value is replaced.
function profile2to3(p) {
  const s = isObj(p.settings) ? { ...p.settings } : {};
  if (!isObj(s.keys)) s.keys = {};
  p.settings = s;
  return p;
}

// Profile v3 → v4 (v1.70.2, DEC-064): the Colorblind setting becomes a choice of palette. On (true) was the blue/orange
// palette for red–green colour blindness, which is now 'deuteranopia'; off (false, or missing) is 'off'. A value that is
// already a palette id is kept. The other new accessibility settings (textSize, highContrast, hints, dmgSize) need no
// step: loading gives a save that lacks them their defaults.
function profile3to4(p) {
  const s = isObj(p.settings) ? { ...p.settings } : {};
  const cb = s.colorblind;
  s.colorblind = cb === true ? 'deuteranopia' : typeof cb === 'string' && ['off', 'deuteranopia', 'protanopia', 'tritanopia'].includes(cb) ? cb : 'off';
  p.settings = s;
  return p;
}

// Profile v4 → v5 (v1.70.5, DEC-227/228): `forged`, the share codes of the fields this player forged (newest first, at most
// FORGED_MAX), each with its best wave. Every v4 save had none. A stray value is replaced; malformed entries are dropped.
// One isolated step: a batch merged later renumbers it without touching the others.
function profile4to5(p) {
  const list = Array.isArray(p.forged) ? p.forged : [];
  p.forged = list.filter((e) => isObj(e) && typeof e.code === 'string' && /^[0-9A-Z]{8}$/.test(e.code)).slice(0, 12)
    .map((e) => ({ code: e.code, best: Math.max(0, e.best | 0), at: Math.max(0, Number(e.at) || 0) }));
  return p;
}

export const PROFILE_STEPS = { 1: profile1to2, 2: profile2to3, 3: profile3to4, 4: profile4to5 };
export const RUN_STEPS = {};

// The version a saved object says it is. Saves from before versioning (no `v`, or nonsense) count as version 1.
export function versionOf(obj) { const v = obj?.v; return Number.isInteger(v) && v >= 1 ? v : 1; }

// Walks `obj` from its own version up to `target`. Returns { obj, from, future }. The input is never changed.
export function migrate(obj, target, steps) {
  const from = versionOf(obj);
  if (from > target) return { obj, from, future: true };
  if (from === target) return { obj, from, future: false };   // already current: nothing to copy
  let out = clone(obj), v = from;
  while (v < target) {
    const step = steps[v];
    if (!step) throw new Error(`no migration step from v${v}`);
    out = step(out); v++; out.v = v;
  }
  out.v = target;
  return { obj: out, from, future: false };
}

export const migrateProfile = (p) => migrate(p, PROFILE_VERSION, PROFILE_STEPS);
// A saved run: { run, future }. A run from a newer release comes back as null with future = true.
export function migrateRun(r) {
  if (!isObj(r)) return { run: null, future: false };
  const m = migrate(r, RUN_VERSION, RUN_STEPS);
  return m.future ? { run: null, future: true } : { run: m.obj, future: false };
}
