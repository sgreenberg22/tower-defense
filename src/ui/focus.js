// Focus-trap helper for dialogs. Pure (no DOM access) so it can be tested in Node.
// Given the dialog's focusable elements in tab order, the currently focused element and whether Shift is held, returns the element
// that Tab should wrap to, or null when the browser's own movement is fine (the focus stays inside the dialog).
export function trapTarget(list, active, shift) {
  if (!list.length) return null;
  const i = list.indexOf(active);
  if (i === -1) return shift ? list[list.length - 1] : list[0];   // focus is outside the dialog: bring it back in
  if (shift && i === 0) return list[list.length - 1];             // Shift+Tab off the first control wraps to the last
  if (!shift && i === list.length - 1) return list[0];            // Tab off the last control wraps to the first
  return null;
}

export const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

// v1.70.1 (DEC-039): where focus goes when a dialog closes. The control that opened it, if it is still on the page; else the
// next candidate (the dialog now on top, then a fallback the caller names). Pure: candidates are plain objects in tests.
export function returnTarget(candidates) {
  for (const c of candidates || []) if (c && c.isConnected !== false && !c.disabled && typeof c.focus === 'function' && !c.hidden) return c;
  return null;
}

// v1.70.1 (DEC-038): in a dialog of choices (boons, draft, encounters), 1–9 move to the matching choice; Enter then takes
// it, like any focused button. The index for a key, or null.
export function pickIndex(key, n) {
  if (typeof key !== 'string' || !/^[1-9]$/.test(key)) return null;
  const i = Number(key) - 1;
  return i < n ? i : null;
}
