// The Graphics setting (v1.70, DEC-016): Light, Balanced and Full, and what each one turns on.
// Every renderer asks qualityCaps() instead of comparing quality strings, so a new effect is gated in one place.
// December's new 3D extras gate on `decExtras`, which only Full gives (and never with Reduced motion or low-power mode).
import { decOn } from '../data/balance.js';

import { t } from '../ui/i18n.js';

export const QUALITY_STEPS = ['low', 'med', 'high'].map((id) => [id, t('graphics.' + id)]);
export const QUALITY_HINT = Object.fromEntries(['low', 'med', 'high'].map((id) => [id, t('graphics.' + id + '.hint')]));

export function qualityCaps(quality = 'high', { reduced = false, lowPower = false, flags } = {}) {
  const q = quality === 'low' || quality === 'med' ? quality : 'high';
  const full = q === 'high';
  return {
    quality: q,
    shadows: full && !reduced && !lowPower,          // 3D shadow maps
    weatherFx: full && !reduced,                     // 3D weather particles (snow, sand, embers, mist, twisters)
    weatherDensity: lowPower ? 0.35 : 1,
    detail: q !== 'low' && !lowPower,                // 3D grass tufts and small scenery
    ambient2D: q !== 'low' && !reduced,              // 2D drifting motes, leaves and the like
    lighting2D: full,                                // 2D sun and vignette pass
    particleCap: q === 'low' ? 140 : 420,
    particleScale: reduced ? 0.25 : 1,               // 3D particles kept under Reduced motion (DEC-071)
    cameraShake: !reduced,                           // Reduced motion: the camera never shakes (DEC-071)
    dayNight: full && !reduced,                      // no day/night sweep under Reduced motion (for B10's cycle; none runs yet)
    decExtras: full && !reduced && !lowPower && decOn('extras3d', flags),   // December 3D extras: Full only, and only once switched on
  };
}
