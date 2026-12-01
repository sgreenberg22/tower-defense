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
  'settings.keys': 'Keyboard: Space starts the wave, P pauses, V changes the view, B opens the foe guide, H or ? lists every key. Arrows move a plot cursor, Enter builds there.',
  'graphics.low': 'Light',
  'graphics.med': 'Balanced',
  'graphics.high': 'Full',
  'graphics.low.hint': 'Fastest. Fewer particles, no shadows, no 3D weather.',
  'graphics.med.hint': 'Scenery detail and ambient effects, but no shadows, sunlight pass or 3D weather.',
  'graphics.high.hint': 'Everything: shadows, 3D weather and the newest effects.',
  // v1.70.1 (B02): keyboard actions, the rebind screen, the plot cursor and the gamepad
  'key.art1': 'Castle art 1', 'key.art2': 'Castle art 2', 'key.art3': 'Castle art 3', 'key.art4': 'Castle art 4', 'key.art5': 'Castle art 5', 'key.art6': 'Castle art 6',
  'key.startWave': 'Start the next wave early (bonus gold)',
  'key.fire': 'Fire at the target during a wave (hold to charge)',
  'key.target': 'Target the foe nearest the gate (again: the next one)',
  'key.up': 'Plot cursor up (look up in the wall view)', 'key.down': 'Plot cursor down (look down in the wall view)',
  'key.left': 'Plot cursor left (look left in the wall view)', 'key.right': 'Plot cursor right (look right in the wall view)',
  'key.confirm': 'Build at the cursor, or open what is there',
  'key.upgrade': 'Upgrade the tower at the cursor (or the selected one)', 'key.sell': 'Sell the tower at the cursor (or the selected one)',
  'key.repair': 'Repair the selected tower, or the wall and towers', 'key.max': 'Buy as many Mastery stars as you can afford',
  'key.nextTower': 'While placing: next tower', 'key.prevTower': 'While placing: previous tower',
  'key.cancel': 'Cancel / close a panel', 'key.pause': 'Pause', 'key.speed': 'Cycle game speed (1× to 4×)', 'key.auto': 'Auto-start waves on or off',
  'key.war': 'Open the War Room', 'key.garrison': 'Open the Garrison', 'key.deploy': 'Send the garrison out, or call it home',
  'key.undo': 'Undo the last build, sale or upgrade', 'key.view': 'Change the view (2D, 3D angles)',
  'key.turnLeft': 'Turn the 3D view left', 'key.turnRight': 'Turn the 3D view right', 'key.turnReset': 'Turn the 3D view back to north',
  'key.hero': 'Hero view on or off', 'key.foeGuide': 'Foe guide', 'key.help': 'Show the keys', 'key.mute': 'Mute or unmute',
  'key.tower': 'Pick tower {n}: {name}',
  'key.wUp': 'Warrior: move forward', 'key.wDown': 'Warrior: move back', 'key.wLeft': 'Warrior: move left', 'key.wRight': 'Warrior: move right',
  'key.wAttack': 'Warrior: attack', 'key.wSkill': 'Warrior: skill', 'key.wDodge': 'Warrior: dodge', 'key.wFury': 'Warrior: fury',
  'key.wTurnLeft': 'Warrior: turn the camera left', 'key.wTurnRight': 'Warrior: turn the camera right',
  'keys.group.cursor': 'Plot cursor and towers', 'keys.group.battle': 'Battle', 'keys.group.arts': 'Castle arts', 'keys.group.towers': 'Tower picks',
  'keys.group.view': 'View and help', 'keys.group.warrior': 'Warrior mode',
  'keys.title': 'Keyboard',
  'keys.intro': 'Tap a key to change it, then press the new key. Esc cancels, Backspace clears it. Text boxes always keep their keys.',
  'keys.press': 'Press a key…',
  'keys.add': '+ key',
  'keys.none': 'none',
  'keys.conflict': '{key} is already used by “{other}”. Pick another key, or change that one first.',
  'keys.saved': '{action}: {keys}',
  'keys.cleared': '{action}: no key',
  'keys.reset': 'Reset all keys',
  'keys.resetDone': 'Every key is back to its default.',
  'keys.resetOne': 'Default',
  'keys.slot': '{action}, key {n}: {key}. Press to change.',
  'keys.slotEmpty': '{action}: add a key',
  'pad.title': 'Gamepad',
  'pad.help': 'Plug in a controller and press any button. D-pad: plot cursor · A: build or open · B: back · X: upgrade · Y: sell · Start: pause · Back/View: start the wave · LB/RB: slower/faster · LT/RT: change tower. In menus the D-pad moves, A presses and B goes back.',
  'pad.hello': '🎮 Controller ready: the D-pad moves the plot cursor, A builds.',
  'pad.lost': '🎮 Controller disconnected: the battle is paused. Reconnect it, or carry on with touch or keys.',
  'cursor.hint': 'Arrows move the cursor · {confirm} builds · {upgrade} upgrades · {sell} sells',
  'cursor.menu': 'Build here: arrows pick a tower, Enter chooses, Esc closes',
  'cursor.placing': '{name}: arrows move, Enter places, Tab changes tower',
  'cursor.noTarget': 'No foe in sight',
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
