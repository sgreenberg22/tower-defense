// The Accessibility settings in one place (v1.70.2, B03): text size, high contrast, the colourblind palette, reduced
// motion and the Hints level, and how each reaches the page. Pure helpers plus applyA11y(), which App.applySettings calls.
import { cbMode } from './palette.js';

// Text size (DEC-067): scales the text of the HUD, the dock, panels, notices and menus, separately from Interface size
// (which scales everything). CSS multiplies every rem font size by --text-scale.
export const TEXT_SIZES = { normal: 1, large: 1.15, larger: 1.3 };
export const textScale = (v) => TEXT_SIZES[v] || 1;

// Hints (DEC-091), shared by every hint in the game, December's included:
//   'all'  (default, as 1.70.1): everything below;
//   'some' : only the marks on the field (road arrows between waves, the gold arrow over a tower you can upgrade);
//   'off'  : no hints at all.
// kind 'field' = a mark on the field; kind 'tip' = a tip notice or a tip line in the wave preview.
export const HINT_LEVELS = ['off', 'some', 'all'];
export function hintOn(settings, kind = 'tip') {
  const v = HINT_LEVELS.includes(settings?.hints) ? settings.hints : 'all';
  if (v === 'off') return false;
  return v === 'all' || kind === 'field';
}

// Reduced motion (DEC-069): the setting, or the device asking for less motion. Every animation in JS asks this.
export function motionReduced(settings, win = globalThis) {
  if (settings?.reducedMotion) return true;
  try { return !!(win && typeof win.matchMedia === 'function' && win.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch { return false; }
}

// Mirrors the settings onto <html> for CSS: data-colorblind (palette id), data-contrast, data-text-size, data-reduced-motion.
export function applyA11y(root, s, win = globalThis) {
  root.dataset.colorblind = cbMode(s.colorblind);
  root.dataset.contrast = s.highContrast ? 'high' : 'normal';
  root.dataset.textSize = TEXT_SIZES[s.textSize] ? s.textSize : 'normal';
  root.style.setProperty('--text-scale', String(textScale(s.textSize)));
  root.dataset.reducedMotion = String(motionReduced(s, win));
}
