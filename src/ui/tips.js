// Tooltips for icon-only controls (v1.70.2, DEC-075). Any control whose visible text has no word in it (❚❚, ⟲, ✕, 🔇, a
// tower icon with its price) shows its name in a small bubble:
//   · keyboard: when it takes the focus by Tab (:focus-visible), until the focus moves on or Esc;
//   · touch: press and hold it for half a second (the press then does not also press the button);
//   · tap: an element marked data-tip that is not a button (the gold counter, the ammo gauge) shows its tip on a tap.
// Mouse users keep the browser's own title tooltip. One shared bubble (#tip, role="tooltip"), tied to the control by
// aria-describedby while it shows. installTips() is called once by the app.
export const TIPS = { holdMs: 450, showMs: 2200, moveSlop: 10 };

// True when the words a control shows carry no name: no run of two letters in any script.
export function iconOnly(text) { return !/\p{L}{2,}/u.test(String(text || '')); }
const visibleText = (el) => (el.textContent || '').trim();
// The tip for an element, or null: its data-tip, else (for an icon-only control) its aria-label or title.
export function tipText(el) {
  if (!el || !el.getAttribute) return null;
  const own = el.getAttribute('data-tip');
  if (own) return own;
  const tag = (el.tagName || '').toLowerCase();
  const control = tag === 'button' || el.getAttribute('role') === 'button' || el.getAttribute('role') === 'menuitem' || el.getAttribute('role') === 'tab';
  if (!control || !iconOnly(visibleText(el))) return null;
  return el.getAttribute('aria-label') || el.getAttribute('title') || null;
}
const CANDIDATE = 'button, [role="button"], [role="menuitem"], [role="tab"], [data-tip]';

export function installTips(doc = document) {
  if (doc.__tips) return doc.__tips;
  const bubble = doc.createElement('div');
  bubble.id = 'tip'; bubble.className = 'tip-bubble'; bubble.setAttribute('role', 'tooltip'); bubble.hidden = true;
  doc.body.append(bubble);
  let owner = null, hold = null, start = null, swallow = false, hideT = null;
  const hide = () => {
    clearTimeout(hideT); hideT = null;
    if (owner) { const ids = (owner.getAttribute('aria-describedby') || '').split(/\s+/).filter((x) => x && x !== 'tip'); if (ids.length) owner.setAttribute('aria-describedby', ids.join(' ')); else owner.removeAttribute('aria-describedby'); }
    owner = null; bubble.hidden = true;
  };
  const show = (el, text, ms = 0) => {
    if (!text) return;
    clearTimeout(hideT);
    if (owner && owner !== el) hide();
    owner = el; bubble.textContent = text; bubble.hidden = false;
    const ids = (el.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean);
    if (!ids.includes('tip')) el.setAttribute('aria-describedby', [...ids, 'tip'].join(' '));
    const r = el.getBoundingClientRect(), vw = doc.documentElement.clientWidth || 360;
    const bw = bubble.offsetWidth, bh = bubble.offsetHeight;
    const left = Math.max(6, Math.min(vw - bw - 6, r.left + r.width / 2 - bw / 2));
    const top = r.top - bh - 8 >= 6 ? r.top - bh - 8 : r.bottom + 8;
    bubble.style.left = left + 'px'; bubble.style.top = top + 'px';
    if (ms) hideT = setTimeout(hide, ms);
  };
  const find = (t) => (t && t.closest ? t.closest(CANDIDATE) : null);
  doc.addEventListener('focusin', (e) => {
    const el = find(e.target);
    let kb = false; try { kb = !!el?.matches(':focus-visible'); } catch { kb = false; }
    if (el && kb) show(el, tipText(el)); else if (owner) hide();
  });
  doc.addEventListener('focusout', (e) => { if (owner && find(e.target) === owner) hide(); });
  doc.addEventListener('keydown', (e) => { if (e.key === 'Escape' && owner) hide(); }, true);
  doc.addEventListener('pointerdown', (e) => {
    clearTimeout(hold); hold = null; swallow = false;
    if (e.pointerType === 'mouse') return;
    const el = find(e.target), text = tipText(el);
    if (!text) return;
    start = { x: e.clientX, y: e.clientY };
    hold = setTimeout(() => { hold = null; swallow = true; show(el, text, TIPS.showMs); }, TIPS.holdMs);
  }, true);
  doc.addEventListener('pointermove', (e) => { if (hold && start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > TIPS.moveSlop) { clearTimeout(hold); hold = null; } }, true);
  for (const k of ['pointerup', 'pointercancel']) doc.addEventListener(k, () => { clearTimeout(hold); hold = null; }, true);
  doc.addEventListener('click', (e) => {
    if (swallow) { swallow = false; e.preventDefault(); e.stopPropagation(); return; }   // a long press showed the tip: it was not a press
    const el = find(e.target);
    if (el && el.hasAttribute('data-tip') && !el.matches('button, [role="button"], a, input, select')) {   // tap to show
      if (owner === el) hide(); else show(el, el.getAttribute('data-tip'), TIPS.showMs);
    } else if (owner && el !== owner) hide();
  }, true);
  doc.__tips = { show, hide, bubble };
  return doc.__tips;
}
