// Commander Mode (internally 'hero') and the Daily Siege: the set-up screens for the two modes played from the castle and in 3D.
import { h, fmt, modal } from './dom.js';
import { artKeyLabel } from './keys.js';
import { MAPS, MAP_ORDER, SEA_MAPS } from '../game/maps.js';
import { WEAPONS, ABILITIES, ART_KEYS, TOWERS, DIFFICULTY } from '../data/balance.js';
import { adaptiveStart } from '../meta/adaptive.js';
import { headStartPackage } from '../game/rules.js';
import { saveProfile, unlockedAbilities, unlockedWeapons, isMapUnlocked, loadRun } from '../meta/profile.js';
import { HERO, SIEGE, SIEGE_COST, SIEGE_MAX, siegeSetup, TRIALS } from '../game/modes.js';
import { realmDay, randomSeed } from '../core/rng.js';
import { mapThumb } from './screens.js';
import { Game } from '../game/engine.js';
import { siegeHistory, siegeStreakShield, siegeForecast, trialPar } from '../meta/recap.js';
import { endureSlots } from './modes.js';
import { COMMANDS, COMMAND_IDS, COMMANDER, DOCTRINES, DOCTRINE_IDS, ULTS, cleanDeck, commandValue, recommendDeck, cleanDecks, addDeck } from '../game/commander.js';

const back = (app) => h('button', { class: 'btn small ghost', onclick: () => app.showHome(), 'aria-label': 'Back' }, '← Back');

// ---------- Commander Mode ----------
export function heroBestLine(p) {
  const H = p.hero;
  return H?.runs ? `Best wave ${H.wave} · ${fmt(H.kills)} kills by hand${H.bestLv ? ` · Commander level ${H.bestLv}` : ''}` : 'New · first person in 3D';
}

export function heroScreen(app) {
  const p = app.profile, screen = document.getElementById('screen');
  const saved = loadRun('hero');
  const pick = p.modePicks?.hero || {};
  const maps = MAP_ORDER.filter((id) => MAPS[id] && !MAPS[id].hidden && id !== 'frontier');
  const st = { seaPlus: !!pick.seaPlus, map: maps.includes(pick.map) && isMapUnlocked(p, pick.map) ? pick.map : 'meadow', weapon: unlockedWeapons(p).includes(pick.weapon) ? pick.weapon : unlockedWeapons(p).includes(p.weapon) ? p.weapon : 'longbow', loadout: [], diff: pick.diff || 'adaptive',
    doctrine: DOCTRINES[pick.doctrine] ? pick.doctrine : 'marksman', deck: cleanDeck(pick.deck) };
  const save = () => { (p.modePicks ||= {}).hero = { map: st.map, weapon: st.weapon, diff: st.diff, doctrine: st.doctrine, deck: st.deck }; saveProfile(p); };
  const render = () => {
    const keepY = screen.scrollTop, keepX = screen.querySelector('.map-cards')?.scrollLeft || 0, keepD = screen.querySelector('.diff-cards')?.scrollLeft || 0;
    const ownW = unlockedWeapons(p), ownA = unlockedAbilities(p), slots = endureSlots(p);
    const mapCards = maps.map((mid) => {
      const m = MAPS[mid], open = isMapUnlocked(p, mid);
      return h('button', { class: 'plaque map-card' + (st.map === mid ? ' sel' : '') + (open ? '' : ' locked'), disabled: !open, 'aria-pressed': String(st.map === mid), onclick: () => { st.map = mid; save(); render(); } },
        mapThumb(mid, 'preview', 300), h('b', {}, m.name), h('span', { class: 'muted' }, open ? m.desc : '🔒 ' + (m.unlock?.label || 'Locked')));
    });
    const weapons = Object.entries(WEAPONS).filter(([wid]) => ownW.includes(wid)).map(([wid, w]) =>
      h('button', { class: 'opt', 'aria-pressed': String(st.weapon === wid), onclick: () => { st.weapon = wid; save(); render(); } },
        h('span', { class: 'box' }, st.weapon === wid ? '✓' : ''), h('span', {}, h('b', {}, w.name), h('small', {}, w.desc)), h('span', {})));
    const arts = Object.entries(ABILITIES).filter(([aid]) => ownA.has(aid)).map(([aid, A]) => {
      const on = st.loadout.includes(aid);
      return h('button', { class: 'opt', 'aria-pressed': String(on), disabled: !on && st.loadout.length >= slots,
        onclick: () => { st.loadout = on ? st.loadout.filter((x) => x !== aid) : [...st.loadout, aid]; render(); } },
      h('span', { class: 'box' }, on ? '✓' : ''), h('span', {}, h('b', {}, `${A.icon} ${A.name}`), h('small', {}, `${A.desc} Recharge ${A.cd}s.`)), h('span', {}, on ? artKeyLabel(p.settings?.keys, st.loadout.indexOf(aid)) : ''));
    });
    // Where the siege begins: Adaptive tunes itself to your recent Hero runs; the fixed starts are the same as a classic run's.
    const ad = adaptiveStart(p, st.map, 'hero');
    const startOf = (id) => (id === 'adaptive' ? ad.start : (DIFFICULTY.find((d) => d.id === id) || DIFFICULTY[0]).wave);
    const diffCards = [{ id: 'adaptive', name: '🎯 Adaptive', wave: ad.start, desc: ad.why }, ...DIFFICULTY].map((d) =>
      h('button', { class: 'plaque diff-card' + (st.diff === d.id ? ' sel' : ''), 'aria-pressed': String(st.diff === d.id), onclick: () => { st.diff = d.id; save(); render(); } },
        h('b', {}, d.name), h('span', { class: 'diff-wave' }, d.wave === 1 ? 'Wave 1' : 'Wave ' + d.wave), h('small', { class: 'muted' }, d.desc)));
    const sw = startOf(st.diff), pk = headStartPackage(sw);
    const diffNote = sw > 1 ? `Starts on wave ${sw}. Your commander gets the head start (about ${fmt(pk.gold)} gold and ${pk.plots} extra plots) and builds with it at once; head-start waves count at a discount toward your Hero best.` : 'The full climb from wave 1.';
    const go = () => { save(); app.startRun({ mode: 'hero', mapId: st.map, seed: randomSeed(), weapon: st.weapon, loadout: [...st.loadout], modifiers: [], ascension: 0, startWave: sw, adaptive: st.diff === 'adaptive' && sw > 1, commander: { doctrine: st.doctrine, deck: [...st.deck] } }); };
    // your doctrine (a passive and an Ultimate) and your deck of four commands
    const doctrines = DOCTRINE_IDS.map((id) => {
      const D = DOCTRINES[id], U = ULTS[D.ult];
      return h('button', { class: 'plaque diff-card cm-doc' + (st.doctrine === id ? ' sel' : ''), 'aria-pressed': String(st.doctrine === id), onclick: () => { st.doctrine = id; save(); render(); } },
        h('b', {}, `${D.icon} ${D.name}`), h('span', { class: 'diff-wave' }, `${U.icon} ${U.name}`), h('small', { class: 'muted' }, `${D.blurb} Ultimate: ${U.blurb}`));
    });
    const deck = COMMAND_IDS.map((id) => {
      const C = COMMANDS[id], on = st.deck.includes(id);
      return h('button', { class: 'opt', 'aria-pressed': String(on), disabled: !on && st.deck.length >= COMMANDER.deckSize,
        onclick: () => { st.deck = on ? st.deck.filter((x) => x !== id) : [...st.deck, id]; save(); render(); } },
      h('span', { class: 'box' }, on ? '✓' : ''), h('span', {}, h('b', {}, `${C.icon} ${C.name} · ⚡${C.cost}`), h('small', {}, `${C.blurb} ${commandValue(id).line}.`)), h('span', {}, on ? String(st.deck.indexOf(id) + 1) : ''));
    });
    // a recommended deck for the doctrine, and up to four saved decks of your own
    const rec = recommendDeck(st.doctrine), saved4 = cleanDecks(p.cmdDecks);
    const saveAs = () => {
      let m; const input = h('input', { type: 'text', maxlength: '24', value: `Deck ${saved4.length + 1}`, 'aria-label': 'Deck name' });
      const ok = () => { p.cmdDecks = addDeck(p.cmdDecks, input.value, st.doctrine, st.deck); saveProfile(p); m.close(); render(); };
      m = modal([h('h2', {}, 'Save this deck'), h('p', { class: 'muted' }, `Keeps the doctrine and the four commands. You can hold ${COMMANDER.decks}; using a name again replaces that deck.`), input,
        h('div', { class: 'row', style: { justifyContent: 'flex-end', marginTop: '.6rem' } }, h('button', { class: 'btn ghost', onclick: () => m.close() }, 'Cancel'), h('button', { class: 'btn gold', onclick: ok }, 'Save'))]);
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') ok(); }); setTimeout(() => input.select(), 50);
    };
    const deckTools = h('div', { class: 'cm-decks' },
      h('p', { class: 'muted' }, h('b', {}, '💡 Suggested for ' + DOCTRINES[st.doctrine].name + ': '), rec.deck.map((id) => COMMANDS[id].name).join(', ') + '. ' + rec.why),
      h('div', { class: 'row', style: { gap: '.4rem', flexWrap: 'wrap' } },
        h('button', { class: 'btn small', onclick: () => { st.deck = [...rec.deck]; save(); render(); } }, 'Use the suggested deck'),
        h('button', { class: 'btn small', disabled: st.deck.length < COMMANDER.deckSize, onclick: saveAs }, '💾 Save this deck'),
        saved4.map((d) => h('span', { class: 'cm-deckchip' },
          h('button', { class: 'btn small', title: `${DOCTRINES[d.doctrine].name}: ${d.deck.map((id) => COMMANDS[id].name).join(', ')}`, onclick: () => { st.doctrine = d.doctrine; st.deck = [...d.deck]; save(); render(); } }, d.name),
          h('button', { class: 'btn small ghost', 'aria-label': `Delete the deck ${d.name}`, onclick: () => { p.cmdDecks = saved4.filter((x) => x.name !== d.name); saveProfile(p); render(); } }, '✕')))));
    screen.replaceChildren(h('div', { class: 'screen-inner setup-screen settled' },
      h('div', { class: 'screen-head' }, back(app), h('h2', {}, '🎖 Commander Mode')),
      h('p', { class: 'muted' }, 'You command from the castle wall, in first person, and win by working your buttons hard and choosing well when to press them. Your engineers read every coming wave and build, upgrade and mend the towers for you; you fight with your own weapon and a deck of commands.'),
      h('ul', { class: 'mode-rules' },
        h('li', {}, 'Drag to look, hold 🎯 to fire at the locked foe. Every hit, headshot and kill fills your ⚡ Command Points: spend them on the four commands round FIRE (each with a short recharge).'),
        h('li', {}, 'Out of shots? Tap FIRE when the needle crosses the gold window for a perfect reload: a full quiver and +25% damage. Tap too early and it jams. Keep a combo of 20 for Fever: every shot free for 8 seconds.'),
        h('li', {}, 'Hand damage charges your Ultimate. Slay foes by hand to level up and pick a perk. Shoot the weak points on bosses, take down the 💰 bounty each wave and finish the wave’s quest for gold.'),
        h('li', {}, `Your weapon hits ${Math.round((HERO.weaponMult - 1) * 100)}% harder than in a classic run, and towers ${Math.round((1 - HERO.towerMult) * 100)}% softer. Waves come by themselves, ${HERO.buildTime} seconds apart. Give your engineers orders (arm me, towers, walls) with the 🛠 line.`)),
      saved ? h('div', { class: 'plaque trim' }, `A Commander Mode run is saved at wave ${saved.wave}. `, h('button', { class: 'btn small gold', onclick: () => app.resumeRun(saved) }, '▶ Continue')) : null,
      h('h3', {}, 'Battlefield'), h('div', { class: 'map-cards' }, mapCards),
      h('h3', { style: { marginTop: '1.2rem' } }, 'Difficulty'), h('div', { class: 'diff-cards' }, diffCards), h('p', { class: 'muted diff-note' }, diffNote),
      h('h3', { style: { marginTop: '1.2rem' } }, 'Doctrine'), h('div', { class: 'diff-cards cm-docs' }, doctrines),
      h('h3', { style: { marginTop: '1.2rem' } }, `Command deck · ${st.deck.length}/${COMMANDER.deckSize}`),
      h('p', { class: 'muted' }, 'Four commands, paid in ⚡. Keys 1–4 on a keyboard.'),
      deckTools,
      h('div', { class: 'opt-list' }, deck),
      h('h3', { style: { marginTop: '1.2rem' } }, 'Your weapon'), h('div', { class: 'opt-list' }, weapons),
      h('h3', { style: { marginTop: '1.2rem' } }, `Castle arts · ${st.loadout.length}/${slots} slots`),
      h('p', { class: 'muted' }, 'Choose the arts you will use from the wall.'),
      h('div', { class: 'loadout' }, arts),
      h('div', { class: 'setup-foot' }, h('small', { class: 'muted' }, 'Needs 3D (WebGL). Without it the run plays in the classic view.'), h('span', { class: 'spacer' }),
        h('button', { class: 'btn gold big', disabled: !st.loadout.length || st.deck.length < COMMANDER.deckSize, onclick: go }, !st.loadout.length ? 'Choose at least one art' : st.deck.length < COMMANDER.deckSize ? `Choose ${COMMANDER.deckSize - st.deck.length} more command${COMMANDER.deckSize - st.deck.length === 1 ? '' : 's'}` : 'Take command'))));
    const rail = screen.querySelector('.map-cards'); if (rail) rail.scrollLeft = keepX;
    const drail = screen.querySelector('.diff-cards'); if (drail) drail.scrollLeft = keepD;
    screen.scrollTop = keepY;
  };
  render();
  screen.scrollTop = 0;
}

// ---------- The Daily Siege ----------
export const siegeToday = () => siegeSetup(realmDay());
export function siegeBestLine(p) {
  const d = p.siege?.days?.[realmDay()];
  return d ? `Today: ${fmt(d.score)} pts${d.win ? ' · held' : ''}` : 'Not tried today · optional';
}
// Days in a row (ending today or yesterday) with a held siege. One missed day is forgiven now and then (see siegeStreakShield).
export function siegeStreak(p, today = realmDay()) { return siegeStreakShield(p.siege?.days || {}, today).n; }

const forecastChips = (S) => {
  let list = [];
  try { list = siegeForecast(new Game({ seed: S.seed, mapId: S.map, mode: 'siege' })); } catch { /* the forecast is a courtesy */ }
  return h('div', { class: 'forecast' }, list.map((f) => h('span', { class: 'chip' + (f.boss ? ' warn' : ''), title: f.air ? 'Flies' : f.armour ? 'Heavily armoured' : '' }, `${f.name} ×${f.count}${f.air ? ' ✈' : f.armour ? ' 🛡' : ''}`)));
};
const historyStrip = (p) => {
  const days = siegeHistory(p.siege?.days || {}, realmDay(), 14);
  return h('div', { class: 'siege-history', role: 'img', 'aria-label': `Last 14 days: ${days.filter((d) => d.win).length} held, ${days.filter((d) => d.tried && !d.win).length} fallen, ${days.filter((d) => !d.tried).length} not tried` },
    days.map((d) => h('span', { class: 'sh ' + (d.win ? 'won' : d.tried ? 'lost' : 'none'), title: `${d.day}: ${d.win ? 'held, ' + fmt(d.score) + ' pts' : d.tried ? 'fell, ' + fmt(d.score) + ' pts' : 'not tried'}` }, d.win ? '✓' : d.tried ? '✗' : '·')));
};

export function siegeScreen(app) {
  const p = app.profile, screen = document.getElementById('screen');
  const S = siegeToday(), today = p.siege?.days?.[S.day], saved = loadRun('siege');
  const board = h('div', { class: 'list siege-board' }, h('div', { class: 'empty' }, 'Loading today’s board…'));
  const roster = S.roster.map((id) => h('div', { class: 'siege-unit' }, h('b', {}, TOWERS[id].name), h('span', { class: 'chip' }, `${SIEGE_COST[id]} pt${SIEGE_COST[id] === 1 ? '' : 's'}`), h('small', { class: 'muted' }, TOWERS[id].desc)));
  const thumb = mapThumb(S.map, S.seed, 360);
  screen.replaceChildren(h('div', { class: 'screen-inner setup-screen settled' },
    h('div', { class: 'screen-head' }, back(app), h('h2', {}, '🏰 Daily Siege')),
    h('p', { class: 'muted' }, 'A small puzzle for each day, the same for everyone, and entirely optional. It does not touch your other runs.'),
    h('div', { class: 'plaque siege-card' },
      h('div', { class: 'siege-map' }, thumb, h('b', {}, `${MAPS[S.map].name} · ${S.day}`)),
      h('ul', { class: 'mode-rules' },
        h('li', {}, `Spend ${SIEGE.points} supply points on towers from today’s roster. Every tower stands at tier ${SIEGE.tier}; nothing can be upgraded, and there is no gold.`),
        h('li', {}, `Height is the puzzle: towers on hills get ${SIEGE.hillMult}× the usual high-ground bonus to range and damage. The 3D view shows the hills best.`),
        h('li', {}, `Press Start and watch: ${SIEGE.waves} waves roll in one after another, with a boss in the second. No weapon, no castle arts.`),
        h('li', {}, `Score: 100 per wave held. Hold all ${SIEGE.waves} and add up to 500 for the keep, 200 for the wall and 40 for each point you did not spend (best possible ${fmt(SIEGE_MAX)}). Retry as often as you like; your best counts.`))),
    h('h3', {}, 'Today’s roster'), h('div', { class: 'siege-roster' }, roster),
    h('h3', {}, 'What is coming'), h('p', { class: 'muted' }, 'Every foe in the siege, added up. Flyers ignore the road; armoured foes shrug off arrows.'),
    forecastChips(S), 
    h('h3', {}, 'The last two weeks'), historyStrip(p),
    h('div', { class: 'row', style: { margin: '.8rem 0', gap: '.5rem', flexWrap: 'wrap' } },
      h('span', { class: 'chip' }, today ? `Your best today: ${fmt(today.score)}` : 'Not tried today'),
      siegeStreak(p) ? h('span', { class: 'chip good' }, `🔥 ${siegeStreak(p)}-day streak`) : null,
      p.siege?.wins ? h('span', { class: 'chip' }, `${p.siege.wins} siege${p.siege.wins === 1 ? '' : 's'} held`) : null),
    h('h3', {}, 'Today’s board'), board,
    h('div', { class: 'setup-foot' },
      saved ? h('button', { class: 'btn', onclick: () => app.resumeRun(saved) }, '▶ Continue') : null, h('span', { class: 'spacer' }),
      h('button', { class: 'btn gold big', onclick: () => app.startRun({ mode: 'siege', mapId: S.map, seed: S.seed, modifiers: [], ascension: 0, weapon: p.weapon }) }, today ? 'Try again' : 'Plan the siege'))));
  screen.scrollTop = 0;
  (async () => {
    try {
      if (!(await app.api.health())) throw new Error('offline');
      await app.api.ensureAccount();
      const r = await app.api.leaderboard('siege', 'global', 'week');
      const rows = (r.rows || []).slice(0, 10).map((row, i) => h('div', { class: 'lrow' + (row.id === p.online?.id ? ' me' : '') },
        h('span', { class: 'rank' + (i < 3 ? ' top' : '') }, i < 3 ? ['🥇', '🥈', '🥉'][i] : row.rank || i + 1),
        h('span', { class: 'who' }, row.name), h('span', { class: 'val' }, `${fmt(row.value)} pts`)));
      board.replaceChildren(...(rows.length ? rows : [h('div', { class: 'empty' }, 'No one has held today’s siege yet. Be the first!')]), r.me ? h('div', { class: 'muted' }, `You: #${r.me.rank} · ${fmt(r.me.value)} pts`) : '');
    } catch { board.replaceChildren(h('div', { class: 'empty' }, 'The board needs the game server. Your best is kept on this device.')); }
  })();
}

// ---------- More modes: Boss Rush, Draft, Night Siege, Duo Siege and the Siege Trials ----------
export const EXTRA = {
  bossrush: { icon: '👑', name: 'Boss Rush', short: 'One boss after another', blurb: 'Every fight is a boss (the Warlord, the Titan, the Dragon and on) with a thin escort. Short breaks, a boon after every boss and a heavy purse. How many can you fell? A weekly board ranks bosses felled.', rules: ['Fights come as waves 10, 20, 30…: a boss and a few followers each time.', '14 seconds between fights, a boon after each one, and two and a half times the usual wave gold.', 'Your score is the number of bosses you fell.'] },
  draft: { icon: '🂠', name: 'Draft', short: 'Pick a tower card each wave', blurb: 'Towers come only from cards. Before every wave you draft one of three tower cards; each card builds one tower of that kind, free. Gold goes on upgrades, plots, repairs and troops instead.', rules: ['You start with two cards in hand and draft one more before each wave.', 'A card builds its tower free: the build bar shows how many of each you hold.', 'Offers lean towards what you have least of, so every run plays differently.'] },
  night: { icon: '🌙', name: 'Night Siege', short: 'Towers see only what is lit', blurb: 'Night falls on the field. Towers can only shoot what is lit: the castle, every tower’s torch, and much further around glowing towers (Mage, Tesla, Frost, Obelisk, Sanctum, Void Well and fire traps). Burning foes, foes you have marked with your bow and bosses show themselves. Score ×1.4.', rules: ['Light sets what towers can see: plan glowing towers along the road.', 'Your own shots mark foes, so every tower can see them for a moment.', 'Fire lights foes up: Fire Traps and burning weapons are worth more at night.'] },
  seasiege: { icon: '⚓', name: 'Sea Siege', short: 'Hold the coast against a fleet', blurb: 'The horde comes by sea. Longships, war cogs and fire galleys sail in to land their crews on your beaches, war carracks anchor off the coast to shell your towers and walls, and the boss arrives on the Horde Flagship. Sink a ship before it lands and its whole crew drowns.', rules: ['Ships sail the sea lanes and never touch the road: troops cannot reach them, but every tower in range can. Cannons, catapults and ballistas smash hulls; arrows barely scratch them; fire eats them.', 'A ship that reaches its beach lands its crew, who march on the keep by the roads. Fire galleys shoot your towers as they row past.', 'War carracks (from wave 8) anchor and shell your towers, and the keep itself on Cliffwatch, until you sink them. Flyers come in over the water.'] },
  sudden: { icon: '💀', name: 'Sudden Death', short: 'One breach and it is over', blurb: 'There is no wall and the keep cannot take a hit: the first foe through the gate ends the run. A heavier purse pays for the defence that takes. Nothing can be repaired, so nothing may get past.', rules: ['Any foe that reaches the keep ends the run. Gold Thieves only steal, as usual.', 'Aegis turns every breach while it is up, and a Second Wind boon buys one more life. Second Wind from your Keep does not count here.', 'You start with 150 extra gold and every cleared wave pays half as much again.'] },
  boonstorm: { icon: '🌩', name: 'Boonstorm', short: 'A boon after every wave', blurb: 'Pick a boon after every single wave, and two after each boss. The horde knows it: foes have 60% more health and come in greater numbers. Build the wildest stack of boons you can before they overrun you.', rules: ['A boon pick after every wave instead of every third, and two picks after a boss.', 'Foes have 60% more health and there are 20% more of them.', 'If every boon is already at its limit, the pick pays gold instead.'] },
  duo: { icon: '🤝', name: 'Duo Siege', short: 'Two players, one device', blurb: 'For two people and one phone or tablet. One of you is the builder between waves; when a wave starts the view jumps to the castle wall for the hero, then back for the builder after it. The game tells you when to pass the device.', rules: ['Between waves (30 seconds): the builder builds, upgrades and trains.', 'During each wave: the hero fights from the wall in first person.', 'A normal economy and your Keep upgrades; Duo keeps its own records.'] },
};

export function extraBestLine(p, id) {
  if (id === 'trials') { const s = Object.values(p.trials || {}); return s.length ? `${s.filter((x) => x >= 1).length}/${TRIALS.length} held · ${s.reduce((a, b) => a + b, 0)}★` : 'New · ten puzzles'; }
  const R = p.local?.[id];
  if (!R?.runs) return 'Not played yet';
  return id === 'bossrush' ? `Best: ${R.best} boss${R.best === 1 ? '' : 'es'} felled` : `Best wave ${R.best}`;
}

export function moreModesScreen(app) {
  const p = app.profile, screen = document.getElementById('screen');
  const card = (id, M, go) => h('div', { class: 'plaque mode-card', 'data-mode': id },
    h('div', { class: 'mode-top' }, h('span', { class: 'mode-ico', 'aria-hidden': 'true' }, M.icon), h('div', {}, h('h3', { style: { margin: 0 } }, M.name), h('small', { class: 'muted' }, M.short))),
    h('p', { class: 'muted', style: { margin: '.4rem 0' } }, M.blurb),
    h('div', { class: 'row' }, h('span', { class: 'chip' }, extraBestLine(p, id)), h('span', { class: 'spacer' }),
      loadRun(id) ? h('button', { class: 'btn small', onclick: () => app.resumeRun(loadRun(id)) }, '▶ Continue') : null,
      h('button', { class: 'btn gold', onclick: go }, 'Play')));
  screen.replaceChildren(h('div', { class: 'screen-inner' },
    h('div', { class: 'screen-head' }, back(app), h('h2', {}, '🎲 More modes')),
    h('p', { class: 'muted' }, 'Eight more ways to play. They keep their own records and achievements, feed the Realm like any run, and never touch your classic bests.'),
    ...Object.entries(EXTRA).map(([id, M]) => card(id, M, () => extraSetup(app, id))),
    card('trials', { icon: '🧩', name: 'Siege Trials', short: 'Ten hand-made puzzles', blurb: 'A ladder of puzzles on the Daily Siege rules: a few supply points, a set roster and a set map, then you watch. Earn up to three stars on each; holding a trial opens the next.' }, () => trialsScreen(app))));
  screen.scrollTop = 0;
}

// Set-up for Boss Rush, Draft, Night Siege and Duo: battlefield, weapon and castle arts.
export function extraSetup(app, id) {
  const p = app.profile, screen = document.getElementById('screen'), M = EXTRA[id];
  const pick = p.modePicks?.[id] || {};
  const maps = id === 'seasiege' ? SEA_MAPS : MAP_ORDER.filter((m) => MAPS[m] && !MAPS[m].hidden && m !== 'frontier');   // Sea Siege: the coastal fields
  const st = { seaPlus: !!pick.seaPlus, map: maps.includes(pick.map) && isMapUnlocked(p, pick.map) ? pick.map : maps[0], weapon: unlockedWeapons(p).includes(pick.weapon) ? pick.weapon : unlockedWeapons(p).includes(p.weapon) ? p.weapon : 'longbow', loadout: [] };
  const save = () => { (p.modePicks ||= {})[id] = { map: st.map, weapon: st.weapon, seaPlus: id === 'seasiege' ? st.seaPlus : undefined }; saveProfile(p); };
  const render = () => {
    const keepY = screen.scrollTop, keepX = screen.querySelector('.map-cards')?.scrollLeft || 0;
    const ownW = unlockedWeapons(p), ownA = unlockedAbilities(p), slots = endureSlots(p);
    const mapCards = maps.map((mid) => {
      const m = MAPS[mid], open = isMapUnlocked(p, mid);
      return h('button', { class: 'plaque map-card' + (st.map === mid ? ' sel' : '') + (open ? '' : ' locked'), disabled: !open, 'aria-pressed': String(st.map === mid), onclick: () => { st.map = mid; save(); render(); } },
        mapThumb(mid, 'preview', 300), h('b', {}, m.name), h('span', { class: 'muted' }, open ? m.desc : '🔒 ' + (m.unlock?.label || 'Locked')));
    });
    const weapons = Object.entries(WEAPONS).filter(([wid]) => ownW.includes(wid)).map(([wid, w]) =>
      h('button', { class: 'opt', 'aria-pressed': String(st.weapon === wid), onclick: () => { st.weapon = wid; save(); render(); } },
        h('span', { class: 'box' }, st.weapon === wid ? '✓' : ''), h('span', {}, h('b', {}, w.name), h('small', {}, w.desc)), h('span', {})));
    const arts = Object.entries(ABILITIES).filter(([aid]) => ownA.has(aid)).map(([aid, A]) => {
      const on = st.loadout.includes(aid);
      return h('button', { class: 'opt', 'aria-pressed': String(on), disabled: !on && st.loadout.length >= slots,
        onclick: () => { st.loadout = on ? st.loadout.filter((x) => x !== aid) : [...st.loadout, aid]; render(); } },
      h('span', { class: 'box' }, on ? '✓' : ''), h('span', {}, h('b', {}, `${A.icon} ${A.name}`), h('small', {}, `${A.desc} Recharge ${A.cd}s.`)), h('span', {}, on ? artKeyLabel(p.settings?.keys, st.loadout.indexOf(aid)) : ''));
    });
    const go = () => { save(); app.startRun({ mode: id, mapId: st.map, seed: randomSeed(), weapon: st.weapon, loadout: [...st.loadout], modifiers: [], ascension: 0, seaPlus: id === 'seasiege' && st.seaPlus }); };
    screen.replaceChildren(h('div', { class: 'screen-inner setup-screen settled' },
      h('div', { class: 'screen-head' }, h('button', { class: 'btn small ghost', onclick: () => moreModesScreen(app), 'aria-label': 'Back' }, '← Back'), h('h2', {}, `${M.icon} ${M.name}`)),
      h('p', { class: 'muted' }, M.blurb), h('ul', { class: 'mode-rules' }, M.rules.map((r) => h('li', {}, r))),
      h('h3', {}, 'Battlefield'), h('div', { class: 'map-cards' }, mapCards),
      h('h3', { style: { marginTop: '1.2rem' } }, 'Your weapon'), h('div', { class: 'opt-list' }, weapons),
      id === 'seasiege' ? h('div', { class: 'opt-list' }, h('button', { class: 'opt', 'aria-pressed': String(st.seaPlus), onclick: () => { st.seaPlus = !st.seaPlus; save(); render(); } }, h('span', { class: 'box' }, st.seaPlus ? '✓' : ''), h('span', {}, h('b', {}, '🌊 Rough seas'), h('small', {}, 'Optional. From wave 10, iron-prowed ram ships crash into your keep. Harder; your best waves still count.')), h('span', {}))) : null,
      h('h3', { style: { marginTop: '1.2rem' } }, `Castle arts · ${st.loadout.length}/${slots} slots`), h('div', { class: 'loadout' }, arts),
      h('div', { class: 'setup-foot' }, h('span', { class: 'spacer' }),
        h('button', { class: 'btn gold big', disabled: !st.loadout.length, onclick: go }, st.loadout.length ? `Start ${M.name}` : 'Choose at least one art'))));
    const rail = screen.querySelector('.map-cards'); if (rail) rail.scrollLeft = keepX;
    screen.scrollTop = keepY;
  };
  render();
  screen.scrollTop = 0;
}

// The Siege Trials ladder.
export function trialsScreen(app) {
  const p = app.profile, screen = document.getElementById('screen'), got = p.trials || {};
  const firstOpen = TRIALS.findIndex((t, i) => !(got[t.id] || 0) && (i === 0 || (got[TRIALS[i - 1].id] || 0) >= 1));
  const rows = TRIALS.map((t, i) => {
    const stars = got[t.id] || 0, open = i === 0 || (got[TRIALS[i - 1].id] || 0) >= 1;
    return h('div', { class: 'plaque trial-row' + (open ? '' : ' locked') },
      h('div', { class: 'trial-num' }, String(i + 1)),
      h('div', { class: 'trial-body' }, h('b', {}, t.name), h('small', { class: 'muted' }, `${MAPS[t.map]?.name || t.map} · ${t.points} points · waves ${t.start}–${t.start + t.waves - 1} · par ${fmt(trialPar(t))}`),
        h('small', {}, t.roster.map((r) => `${TOWERS[r].name} (${SIEGE_COST[r]})`).join(' · ')), h('small', { class: 'muted' }, '💡 ' + t.tip)),
      h('div', { class: 'trial-side' }, h('span', { class: 'stars', 'aria-label': `${stars} of 3 stars` }, '★'.repeat(stars) + '☆'.repeat(3 - stars)),
        h('button', { class: 'btn small gold', disabled: !open, onclick: () => app.startRun({ mode: 'trials', trial: t.id, mapId: t.map, seed: 'trial-' + t.id, modifiers: [], ascension: 0, weapon: p.weapon }) }, open ? (stars ? 'Replay' : 'Play') : '🔒')));
  });
  screen.replaceChildren(h('div', { class: 'screen-inner' },
    h('div', { class: 'screen-head' }, h('button', { class: 'btn small ghost', onclick: () => moreModesScreen(app), 'aria-label': 'Back' }, '← Back'), h('h2', {}, '🧩 Siege Trials')),
    h('p', { class: 'muted' }, `The Daily Siege rules on hand-made boards: spend the supply points, press Start and watch. ★ hold every wave · ★★ keep at least 60% of the keep · ★★★ keep 90% and half the wall. Holding a trial opens the next.`),
    firstOpen >= 0 ? h('div', { class: 'row', style: { margin: '.4rem 0' } }, h('button', { class: 'btn gold', onclick: () => { const t = TRIALS[firstOpen]; app.startRun({ mode: 'trials', trial: t.id, mapId: t.map, seed: 'trial-' + t.id, modifiers: [], ascension: 0, weapon: p.weapon }); } }, `Next unsolved: ${TRIALS[firstOpen].name}`)) : h('p', { class: 'muted' }, 'Every trial has at least a star. Chase the three-star scores.'),
    ...rows));
  screen.scrollTop = 0;
}
