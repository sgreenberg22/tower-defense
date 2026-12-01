// Settings › Controls: the key rebinding screen (v1.70.1, DEC-032). Every action of the keymap (src/ui/keys.js), grouped,
// with its keys as buttons. Tap a key (or focus it and press Enter), then press the new key. A key another action of the
// same section already uses is refused with a note saying which; Esc cancels, Backspace or Delete clears the key.
import { h, toast } from './dom.js';
import { t } from './i18n.js';
import { ACTIONS, KEY_GROUPS, MAX_KEYS, resolveKeymap, rebind, unbind, resetAction, keyName, keyLabel, actionLabel, normalizeKeys } from './keys.js';

// What a key pressed while capturing means. Pure.
//  escape → cancel · backspace/delete → clear · a bare modifier → wait (Shift alone counts when let go) · else the key.
export function captureDecision(name) {
  if (!name) return { wait: true };
  if (name === 'escape') return { cancel: true };
  if (name === 'backspace' || name === 'delete') return { clear: true };
  if (name === 'ctrl' || name === 'alt' || name === 'shift') return { wait: true, mod: name };
  return { key: name };
}

export function keyBindingsSection(app) {
  const s = app.profile.settings;
  const status = h('p', { class: 'muted keys-status', role: 'status', 'aria-live': 'polite' });
  let capture = null;   // { id, slot, btn, mod }
  const say = (text, bad = false) => { status.textContent = text; status.classList.toggle('bad', bad); };
  const save = (keys) => { s.keys = normalizeKeys(keys); app.applySettings?.(); };

  const stop = () => {
    if (!capture) return;
    window.removeEventListener('keydown', onDown, true); window.removeEventListener('keyup', onUp, true);
    const c = capture; capture = null;
    if (c.row.isConnected) { const fresh = row(c.id); c.row.replaceWith(fresh); fresh.after(status); }
  };
  const commit = (name) => {
    const c = capture, d = captureDecision(name);
    if (d.wait) return;
    if (d.cancel) { stop(); say(''); return; }
    if (d.clear) { save(unbind(s.keys, c.id, c.slot)); stop(); say(t('keys.cleared', { action: actionLabel(c.id) })); return; }
    const r = rebind(s.keys, c.id, c.slot, d.key);
    if (!r.ok) { say(r.conflict ? t('keys.conflict', { key: keyLabel(d.key), other: actionLabel(r.conflict) }) : t('keys.press'), true); return; }   // still listening: try another key
    save(r.keys); stop();
    say(t('keys.saved', { action: actionLabel(c.id), keys: resolveKeymap(s.keys)[c.id].map(keyLabel).join(' / ') }));
  };
  // Caught before anything else on the page (the dialog's own Esc, the battle's keys).
  function onDown(e) {
    if (!capture) return;
    if (!wrap.isConnected) { stop(); return; }   // the dialog went away mid-capture: let the key through
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.repeat) return;
    const name = keyName(e), d = captureDecision(name);
    if (d.mod) { capture.mod = d.mod; return; }
    capture.mod = null; commit(name);
  }
  function onUp(e) {
    if (!capture) return;
    if (!wrap.isConnected) { stop(); return; }
    e.preventDefault(); e.stopImmediatePropagation();
    const name = keyName(e);
    if (capture.mod && capture.mod === name) { capture.mod = null; commit(name === 'shift' ? 'shift' : name); }   // Shift (or Ctrl, Alt) pressed alone
  }
  function listen(id, slot, btn, rowEl) {
    if (capture) stop();
    capture = { id, slot, btn, row: rowEl, mod: null };
    btn.textContent = t('keys.press'); btn.classList.add('listening'); btn.setAttribute('aria-pressed', 'true');
    rowEl.after(status);   // the note sits under the key being changed, where the eye is
    say(t('keys.intro'));
    window.addEventListener('keydown', onDown, true); window.addEventListener('keyup', onUp, true);
  }

  function row(id) {
    const keys = resolveKeymap(s.keys)[id], own = Object.prototype.hasOwnProperty.call(normalizeKeys(s.keys), id);
    const label = actionLabel(id);
    const el = h('div', { class: 'keyrow' + (own ? ' own' : ''), 'data-id': id }, h('span', { class: 'keyrow-name' }, label));
    const btns = h('span', { class: 'keyrow-keys' });
    keys.forEach((k, i) => btns.append(h('button', { type: 'button', class: 'keycap', 'aria-label': t('keys.slot', { action: label, n: i + 1, key: keyLabel(k) }), onclick: (e) => listen(id, i, e.currentTarget, el) }, keyLabel(k))));
    if (keys.length < MAX_KEYS) btns.append(h('button', { type: 'button', class: 'keycap add', 'aria-label': t('keys.slotEmpty', { action: label }), onclick: (e) => listen(id, keys.length, e.currentTarget, el) }, keys.length ? t('keys.add') : t('keys.none')));
    if (own) btns.append(h('button', { type: 'button', class: 'keycap reset', onclick: () => { stop(); save(resetAction(s.keys, id)); el.replaceWith(row(id)); say(t('keys.saved', { action: label, keys: resolveKeymap(s.keys)[id].map(keyLabel).join(' / ') })); } }, t('keys.resetOne')));
    el.append(btns);
    return el;
  }

  const groups = KEY_GROUPS.map((g) => h('details', { class: 'keygroup' },
    h('summary', {}, t('keys.group.' + g)),
    ACTIONS.filter((a) => a.group === g).map((a) => row(a.id))));
  const wrap = h('div', { class: 'keybinds' },
    h('h3', {}, t('keys.title')),
    h('p', { class: 'muted small-print' }, t('keys.intro')),
    groups, status,
    h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn small', onclick: () => { stop(); save({}); rebuild(); say(t('keys.resetDone')); toast(t('keys.resetDone')); } }, t('keys.reset'))),
    h('h3', {}, t('pad.title')),
    h('p', { class: 'muted small-print' }, t('pad.help')));
  function rebuild() {
    for (const r of wrap.querySelectorAll('.keyrow[data-id]')) r.replaceWith(row(r.dataset.id));
  }
  // Leaving the tab (or closing Settings) ends a capture that is still listening.
  wrap.stopCapture = stop;
  return wrap;
}
