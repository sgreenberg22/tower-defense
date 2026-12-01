// The keymap (v1.70.1, DEC-031..033, DEC-049): every keyboard action of a run, its default keys and the player's own
// bindings, in one table. Pure (no DOM, no storage), so the mapping from a key event to an action is tested in Node.
//
// A key is named by keyName(event): the key's own value, lower case ('q', 'arrowleft', 'space', '?'), with 'ctrl+' / 'alt+'
// in front when those are held, and 'shift+' only in front of named keys ('shift+tab', 'shift+arrowleft') or with Ctrl/Alt
// ('ctrl+shift+z'): Shift on a letter or a symbol already changes the key itself. A lookup that finds nothing for 'shift+x' tries 'x', as 1.69 did.
//
// settings.keys holds only the actions the player has changed: { actionId: ['k', ...] }. An action left out uses its
// defaults, so a later release can change a default without touching anyone's save. An empty list unbinds the action.
import { t } from './i18n.js';
import { TOWERS, TOWER_ORDER } from '../data/balance.js';

// One per tower in TOWER_ORDER (1.69 HOTKEYS), and the six castle arts (ART_KEYS in balance.js).
export const TOWER_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', '-', '=', '[', ']', ';', "'", ',', '.'];
export const ART_DEFAULTS = ['q', 'e', 'z', 'x', 'c', 'v'];
export const MAX_KEYS = 3;   // keys one action may hold

// ctx: 'battle' answers in every run; 'warrior' is read first in Warrior mode and shadows the battle keys it shares.
// share: actions that may hold the same key in the same context (the first that applies wins, in table order).
const A = (id, ctx, keys, extra = {}) => ({ id, ctx, keys, ...extra });
export const ACTIONS = [
  ...ART_DEFAULTS.map((k, i) => A('art' + (i + 1), 'battle', [k], { group: 'arts', share: i === 5 ? ['view'] : undefined })),
  A('startWave', 'battle', ['space'], { group: 'battle', share: ['fire'] }),
  A('fire', 'battle', ['space'], { group: 'battle', share: ['startWave'] }),
  A('target', 'battle', ['tab'], { group: 'battle', share: ['nextTower'] }),
  A('up', 'battle', ['arrowup'], { group: 'cursor' }),
  A('down', 'battle', ['arrowdown'], { group: 'cursor' }),
  A('left', 'battle', ['arrowleft'], { group: 'cursor' }),
  A('right', 'battle', ['arrowright'], { group: 'cursor' }),
  A('confirm', 'battle', ['enter'], { group: 'cursor' }),
  A('upgrade', 'battle', ['u'], { group: 'cursor' }),
  A('sell', 'battle', ['s'], { group: 'cursor' }),
  A('repair', 'battle', ['r'], { group: 'cursor' }),
  A('max', 'battle', ['m'], { group: 'cursor' }),
  A('nextTower', 'battle', ['tab'], { group: 'cursor', share: ['target'] }),
  A('prevTower', 'battle', ['shift+tab'], { group: 'cursor' }),
  A('cancel', 'battle', ['escape'], { group: 'battle' }),
  A('pause', 'battle', ['p'], { group: 'battle' }),
  A('speed', 'battle', ['f'], { group: 'battle' }),
  A('auto', 'battle', ['a'], { group: 'battle' }),
  A('war', 'battle', ['w'], { group: 'battle' }),
  A('garrison', 'battle', ['g'], { group: 'battle' }),
  A('deploy', 'battle', ['d'], { group: 'battle' }),
  A('undo', 'battle', ['ctrl+z'], { group: 'battle' }),
  A('view', 'battle', ['v'], { group: 'view', share: ['art6'] }),
  A('turnLeft', 'battle', ['shift+arrowleft'], { group: 'view' }),
  A('turnRight', 'battle', ['shift+arrowright'], { group: 'view' }),
  A('turnReset', 'battle', ['shift+arrowup', 'shift+arrowdown'], { group: 'view' }),
  A('hero', 'battle', ['y'], { group: 'view' }),
  A('foeGuide', 'battle', ['b'], { group: 'view' }),
  A('help', 'battle', ['h', '?'], { group: 'view' }),
  A('mute', 'battle', ['n'], { group: 'view' }),
  ...TOWER_KEYS.map((k, i) => A('tower' + (i + 1), 'battle', [k], { group: 'towers' })),
  A('wUp', 'warrior', ['w', 'arrowup'], { group: 'warrior' }),
  A('wDown', 'warrior', ['s', 'arrowdown'], { group: 'warrior' }),
  A('wLeft', 'warrior', ['a', 'arrowleft'], { group: 'warrior' }),
  A('wRight', 'warrior', ['d', 'arrowright'], { group: 'warrior' }),
  A('wAttack', 'warrior', ['space', 'j'], { group: 'warrior' }),
  A('wSkill', 'warrior', ['k'], { group: 'warrior' }),
  A('wDodge', 'warrior', ['l', 'shift'], { group: 'warrior' }),
  A('wFury', 'warrior', ['i'], { group: 'warrior' }),
  A('wTurnLeft', 'warrior', ['q'], { group: 'warrior' }),
  A('wTurnRight', 'warrior', ['e'], { group: 'warrior' }),
];
export const ACTION_BY_ID = Object.fromEntries(ACTIONS.map((a) => [a.id, a]));
export const KEY_GROUPS = ['cursor', 'battle', 'arts', 'towers', 'view', 'warrior'];

const validKey = (k) => typeof k === 'string' && /^\S{1,24}$/.test(k) && k === k.toLowerCase();

// The name of the key a KeyboardEvent (or anything shaped like one) pressed.
export function keyName(e) {
  let k = e && typeof e.key === 'string' ? e.key : '';
  if (!k) return '';
  if (k === ' ' || k === 'Spacebar') k = 'space';
  k = k.toLowerCase();
  if (k === 'esc') k = 'escape';
  if (k === 'control' || k === 'meta' || k === 'os') return 'ctrl';
  if (k === 'alt' || k === 'shift' || k === 'altgraph') return k === 'altgraph' ? 'alt' : k;
  const mods = [];
  if (e.ctrlKey || e.metaKey) mods.push('ctrl');
  if (e.altKey) mods.push('alt');
  if (e.shiftKey && (k.length > 1 || mods.length)) mods.push('shift');   // Ctrl+Shift+Z is not Ctrl+Z
  return [...mods, k].join('+');
}
// The key without its modifiers ('shift+arrowup' → 'arrowup'): what a held key is filed under, so letting go of Shift first
// still releases it.
export const keyBase = (name) => { const s = String(name || ''); return s.endsWith('+') ? '+' : s.split('+').pop(); };

// The player's overrides, cleaned: known actions only, lists of at most MAX_KEYS valid, distinct key names.
export function normalizeKeys(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [id, list] of Object.entries(raw)) {
    if (!Object.prototype.hasOwnProperty.call(ACTION_BY_ID, id) || !Array.isArray(list)) continue;
    const keys = [...new Set(list.filter(validKey))].slice(0, MAX_KEYS);
    if (keys.length !== list.length && keys.length === 0 && list.length) continue;   // nothing usable: keep the defaults
    out[id] = keys;
  }
  return out;
}

// Every action → its keys, defaults with the overrides on top.
export function resolveKeymap(overrides = {}) {
  const o = normalizeKeys(overrides);
  return Object.fromEntries(ACTIONS.map((a) => [a.id, o[a.id] ? [...o[a.id]] : [...a.keys]]));
}

// key name → the actions it may trigger in a context, in table order. Cached per overrides object.
const cache = new WeakMap();
const EMPTY = {};
export function keyIndex(overrides, ctx) {
  const src = overrides && typeof overrides === 'object' ? overrides : EMPTY;
  let per = cache.get(src);
  if (!per) { per = {}; cache.set(src, per); }
  if (per[ctx]) return per[ctx];
  const map = resolveKeymap(src), idx = new Map();
  for (const a of ACTIONS) {
    if (a.ctx !== ctx) continue;
    for (const k of map[a.id]) { if (!idx.has(k)) idx.set(k, []); idx.get(k).push(a.id); }
  }
  return (per[ctx] = idx);
}

// The actions a key event may trigger, best first ([] when none). 'shift+x' with nothing bound falls back to 'x'.
export function actionsFor(e, overrides, ctx = 'battle') {
  const name = typeof e === 'string' ? e : keyName(e);
  if (!name) return [];
  const idx = keyIndex(overrides, ctx);
  if (idx.has(name)) return idx.get(name);
  if (name.startsWith('shift+')) return idx.get(name.slice(6)) || [];
  return [];
}
export const actionFor = (e, overrides, ctx = 'battle') => actionsFor(e, overrides, ctx)[0] || null;

const shares = (a, b) => !!(ACTION_BY_ID[a]?.share?.includes(b) || ACTION_BY_ID[b]?.share?.includes(a));
// Which other action of the same context already uses `key` (and may not share it), or null.
export function conflictOf(overrides, id, key) {
  const me = ACTION_BY_ID[id];
  if (!me) return null;
  const map = resolveKeymap(overrides);
  for (const a of ACTIONS) if (a.id !== id && a.ctx === me.ctx && map[a.id].includes(key) && !shares(a.id, id)) return a.id;
  return null;
}
// Every clash in a keymap: [[actionA, actionB, key], ...]. The defaults have none.
export function conflicts(overrides) {
  const map = resolveKeymap(overrides), out = [];
  for (let i = 0; i < ACTIONS.length; i++) for (let j = i + 1; j < ACTIONS.length; j++) {
    const a = ACTIONS[i], b = ACTIONS[j];
    if (a.ctx !== b.ctx || shares(a.id, b.id)) continue;
    for (const k of map[a.id]) if (map[b.id].includes(k)) out.push([a.id, b.id, k]);
  }
  return out;
}

// Puts `key` in slot `slot` of an action. Returns { ok, keys } with new overrides (the input is not changed), or
// { ok: false, conflict } naming the action that already holds the key. A list equal to the defaults is dropped.
export function rebind(overrides, id, slot, key) {
  if (!ACTION_BY_ID[id]) return { ok: false, error: 'unknown' };
  if (!validKey(key)) return { ok: false, error: 'badkey' };
  const clash = conflictOf(overrides, id, key);
  if (clash) return { ok: false, conflict: clash };
  const o = normalizeKeys(overrides), cur = resolveKeymap(o)[id];
  const next = [...cur];
  if (slot >= 0 && slot < next.length) next[slot] = key; else next.push(key);
  return { ok: true, keys: withList(o, id, [...new Set(next)].slice(0, MAX_KEYS)) };
}
// Takes the key out of slot `slot` (the action may be left with none).
export function unbind(overrides, id, slot) {
  if (!ACTION_BY_ID[id]) return normalizeKeys(overrides);
  const o = normalizeKeys(overrides), cur = resolveKeymap(o)[id];
  return withList(o, id, cur.filter((_, i) => i !== slot));
}
export function resetAction(overrides, id) { const o = normalizeKeys(overrides); delete o[id]; return o; }
function withList(o, id, list) {
  const def = ACTION_BY_ID[id].keys;
  const out = { ...o };
  if (list.length === def.length && list.every((k, i) => k === def[i])) delete out[id]; else out[id] = list;
  return out;
}

// How a key name is written on screen: 'Q', 'Space', '←', 'Ctrl+Z', 'Shift+Tab'.
const PRETTY = { space: 'Space', escape: 'Esc', enter: 'Enter', tab: 'Tab', shift: 'Shift', ctrl: 'Ctrl', alt: 'Alt', backspace: 'Backspace', delete: 'Del',
  arrowleft: '←', arrowright: '→', arrowup: '↑', arrowdown: '↓', home: 'Home', end: 'End', pageup: 'PgUp', pagedown: 'PgDn', insert: 'Ins' };
export function keyLabel(name) {
  if (!name) return '—';
  const parts = name === '+' ? ['+'] : name.split('+').filter(Boolean);
  if (name.endsWith('++')) parts.push('+');
  return parts.map((p) => PRETTY[p] || (p.length === 1 ? p.toUpperCase() : p[0].toUpperCase() + p.slice(1))).join('+');
}
// The key of castle-art slot i (0-based) as the player bound it, '' when unbound.
export function artKeyLabel(overrides, i) { const k = resolveKeymap(overrides)['art' + (i + 1)]; return k && k.length ? keyLabel(k[0]) : ''; }
export const keysLabel = (list, sep = ' / ') => (list && list.length ? list.map(keyLabel).join(sep) : '—');
export function actionLabel(id) {
  const m = /^tower(\d+)$/.exec(id);
  if (m) { const tid = TOWER_ORDER[Number(m[1]) - 1]; return t('key.tower', { n: m[1], name: TOWERS[tid]?.name || '—' }); }
  return t('key.' + id);
}

// Where a key press belongs to the page, not to the game: a text field, a select, or anything editable.
export function isTypingTarget(el) {
  if (!el || typeof el !== 'object') return false;
  const tag = String(el.tagName || '').toLowerCase();
  if (tag === 'textarea' || tag === 'select') return true;
  if (tag === 'input') { const ty = String(el.type || 'text').toLowerCase(); return !['button', 'checkbox', 'radio', 'range', 'submit', 'reset', 'color', 'file', 'image'].includes(ty); }
  return !!el.isContentEditable;
}
