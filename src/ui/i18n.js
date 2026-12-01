// One door for player-facing text (v1.70, DEC-030). Nothing is translated yet: the English lives here, keyed, so a later
// translation only adds a table. New December UI strings go through t(); older screens move over as they are touched.
// t('key', { n: 3 }) fills {n}. An unknown key comes back as the key itself, which a test catches.
export const EN = {
  'settings.tabs': 'Settings sections',
  'settings.tab.sound': 'Sound',
  'settings.tab.display': 'Display',
  'settings.tab.controls': 'Controls',
  'settings.tab.access': 'Accessibility',
  'settings.tab.account': 'Account',
  'settings.keys': 'Keyboard: Space starts the wave, P pauses, V changes the view, B opens the foe guide, H or ? lists every key.',
  'graphics.low': 'Light',
  'graphics.med': 'Balanced',
  'graphics.high': 'Full',
  'graphics.low.hint': 'Fastest. Fewer particles, no shadows, no 3D weather.',
  'graphics.med.hint': 'Scenery detail and ambient effects, but no shadows, sunlight pass or 3D weather.',
  'graphics.high.hint': 'Everything: shadows, 3D weather and the newest effects.',
  'run.discarded': 'A saved run from a newer version of the game could not be opened here, so it was cleared.',
};
let table = EN;
export function t(key, vars) {
  let s = Object.prototype.hasOwnProperty.call(table, key) ? table[key] : Object.prototype.hasOwnProperty.call(EN, key) ? EN[key] : key;
  if (vars) s = s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] != null ? String(vars[k]) : m));
  return s;
}
// For a future language pack (and for tests): swap the table; missing keys fall back to English.
export function useStrings(next) { table = next && typeof next === 'object' ? next : EN; }
