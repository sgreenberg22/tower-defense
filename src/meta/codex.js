// The Codex (encyclopedia): plain-data entries for every tower, foe, boss, weapon, castle art, boon, threat, battlefield and modifier.
// Pure data built from src/data/balance.js, so the screen, the tests and the game can never disagree about a number.
import { counterLine } from './metarecap.js';
import { WARLORDS, WARLORD_FAVOR, CHAMPION, ENCOUNTERS, ENCOUNTER_IDS, ENCOUNTER, WONDER } from '../game/living.js';
import { plural } from '../core/plural.js';
import { DEC_BIOMES, SKY, FOUNDRY, FLOOD, TOWERS, TOWER_ORDER, TROOPS, TROOP_ORDER, ENEMIES, BOSSES, BOSS_DESC, WEAPONS, ABILITIES, BOONS, THREATS, MODIFIERS, KEEP, MASTERY_PERKS, PERK_STARS, ARMORY, COMBO, ASCENSION, DIFFICULTY, BIOMES, ART_KEYS } from '../data/balance.js';
import { MAPS, MAP_ORDER, SLICK_FAST, MUD_SLOW, SEA_MAPS } from '../game/maps.js';
import { towerRole } from './unlockinfo.js';

const TARGETS = { g: 'Ground only', a: 'Flyers only', ga: 'Ground and flyers' };
const DMG_TYPE = { physical: 'Physical', magic: 'Magic', fire: 'Fire' };
const num = (n) => (Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100));
const pct = (n) => Math.round(n * 100) + '%';

export const CODEX_TABS = [
  { id: 'towers',   label: 'Emplacements', icon: '🏰' },
  { id: 'troops',   label: 'Garrison',     icon: '⚔' },
  { id: 'foes',     label: 'Foes',         icon: '👹' },
  { id: 'bosses',   label: 'Bosses',       icon: '🐉' },
  { id: 'weapons',  label: 'Weapons',      icon: '🏹' },
  { id: 'arts',     label: 'Castle Arts',  icon: '✨' },
  { id: 'boons',    label: 'Boons',        icon: '📜' },
  { id: 'threats',  label: 'Threats',      icon: '⚠' },
  { id: 'warlords', label: 'Warlords',     icon: '⚔' },
  { id: 'lands',    label: 'Lands',        icon: '🗺' },
  { id: 'rules',    label: 'Rules',        icon: '📖' },
];

// Where a tower comes from, in plain words.
function towerUnlock(id) {
  const t = TOWERS[id];
  if (!t.keep) return `Available from the start (wave ${t.unlockWave})`;
  const node = KEEP.find((k) => k.id === t.keep);
  return `Unlock in The Keep for ✦ ${node ? node.cost[0] : '?'} Renown · appears from wave ${t.unlockWave}`;
}

export function towerEntry(id) {
  const d = TOWERS[id];
  const facts = [['Role', towerRole(d)], ['Cost', `⛁ ${d.cost}`], ['Unlock', towerUnlock(id)]];
  if (d.targets) facts.push(['Hits', TARGETS[d.targets]]);
  if (d.type) facts.push(['Damage type', DMG_TYPE[d.type] || d.type]);
  if (d.dmg) facts.push(['Damage', `${d.dmg}${d.chain ? ` · chains ×${d.chain}` : ''}${d.splash ? ` · splash ${d.splash}` : ''}${d.pierce ? ` · pierces ${d.pierce}` : ''}`]);
  if (d.dps) facts.push(['Beam', `${d.dps} damage/s, ramps ×${d.rampMax}`]);
  if (d.rate) facts.push(['Fire rate', `${d.rate}/s`]);
  if (d.range) facts.push(['Range', num(d.range) + (d.minRange ? ` (not closer than ${d.minRange})` : '')]);
  if (d.income) facts.push(['Income', `⛁ ${d.income} per wave`]);
  if (d.aura) facts.push(['Aura', `radius ${d.aura}`]);
  if (d.soldiers) facts.push(['Soldiers', `${d.soldiers}, respawn ${d.respawn}s`]);
  if (d.burn) facts.push(['Burn', `${d.burn}/s for ${d.burnTime}s`]);
  if (d.poison) facts.push(['Poison', `${d.poison}/s for ${d.poisonTime}s, stacks to ${d.poisonCap}`]);
  if (d.slow) facts.push(['Slow', `${pct(d.slow)} for ${d.slowTime}s`]);
  if (d.trap) facts.push(['Placement', 'On the road, three traps at most']);
  facts.push(['Health', String(d.hp)]);
  return {
    id, kind: 'tower', name: d.name, blurb: d.desc, tip: d.tip || null, facts,
    specs: Object.values(d.specs || {}).map((s) => ({ name: s.name, desc: s.desc })),
    perks: (MASTERY_PERKS[id] || []).map((p, i) => ({ stars: PERK_STARS[i], name: p.name, desc: p.desc })),
    search: [d.name, d.desc, towerRole(d)].join(' ').toLowerCase(),
  };
}

export function troopEntry(id) {
  const d = TROOPS[id];
  const node = d.keep ? KEEP.find((k) => k.id === d.keep) : null;
  const facts = [['Role', d.role], ['Cost', `⛁ ${d.cost}${d.valor ? ` · ⚜ ${d.valor} Valor` : ''}`], ['Training', `${d.train}s · ${d.slots} slot${d.slots > 1 ? 's' : ''}`],
    ['Unlock', node ? `The Keep (Garrison) for ✦ ${node.cost[0]} Renown · trainable from wave ${d.unlockWave}` : `Trainable from wave ${d.unlockWave}`],
    ['Health', String(d.hp)], ['Armor', String(d.armor || 0)]];
  if (d.dmg) facts.push(['Damage', `${d.dmg} · ${num(d.rate)}/s${d.pierce ? ` · ignores ${d.pierce} armor` : ''}`]);
  facts.push(['Reach', d.range ? `Range ${num(d.range)}` : 'Melee']);
  const traits = [];
  if (d.air) traits.push('Can hit flyers');
  if (d.holds) traits.push('Holds a foe in place so towers hit it harder');
  if (d.antiFast) traits.push(`×${d.antiFast} damage to fast foes`);
  if (d.antiBoss) traits.push('Seeks out the toughest foes');
  if (d.charge) traits.push(`First strike on each foe hits ×${d.charge}`);
  if (d.hunter) traits.push('Hunts thieves, archers, healers and casters');
  if (d.repair) traits.push(`Repairs ${pct(d.repair)} of a tower's health per second, even raising ruined towers, in the middle of a wave`, 'Rank: +35% repair speed and +12% pace per rank; Elite patches the wall; Legend mends two towers and clears sabotage');
  if (d.heal) traits.push(`Mends the most wounded troop for ${pct(d.heal)} every ${d.healCd}s`);
  if (d.flies) traits.push('Flies: crosses the walls and the road');
  return { id, kind: 'troop', name: d.name, blurb: d.desc, tip: null, facts, traits, icon: d.icon,
    search: [d.name, d.desc, d.role].join(' ').toLowerCase() };
}

export function foeEntry(id) {
  const d = ENEMIES[id];
  const facts = [['Health', String(d.hp)], ['Speed', String(d.speed)], ['Armor', String(d.armor || 0)], ['Magic resist', String(d.mr || 0)], ['Bounty', `⛁ ${d.bounty}`],
    ['First seen', d.unlock && d.unlock < 999 ? `wave ${d.unlock}` : 'Spawned by other foes']];
  const traits = [];
  if (d.air) traits.push('Flying: skips the road and the wall');
  if (d.flock) traits.push('Arrives in flocks');
  if (d.armored) traits.push('Heavily armored');
  if (d.shoots) traits.push(`Shoots towers from ${d.shoots.range} tiles`);
  if (d.heal) traits.push(`Heals nearby foes ${pct(d.heal.pct)} every ${d.heal.cd}s`);
  if (d.split) traits.push(`Splits into ${d.split.n} spiderlings when it dies`);
  if (d.blast) traits.push('Explodes when it dies, stunning nearby towers');
  if (d.steal) traits.push('Steals gold instead of hitting the wall');
  if (d.sabotage) traits.push('Switches nearby towers off');
  if (d.aura) traits.push('Buffs the speed and armor of nearby foes');
  if (d.burrow) traits.push('Burrows: cannot be targeted underground');
  if (d.ward) traits.push('Shields nearby foes with magic');
  if (d.regen) traits.push('Regenerates unless burning or poisoned');
  if (d.blink) traits.push('Blinks forward along the road');
  if (d.wallMult) traits.push(`×${d.wallMult} damage to the wall`);
  return { id, kind: 'foe', name: d.name, blurb: d.desc, facts, traits, killKey: id, search: [d.name, d.desc, ...traits].join(' ').toLowerCase() };
}

export function bossEntry(b) {
  const facts = [['Health', String(b.hp)], ['Speed', String(b.speed)], ['Armor', String(b.armor)], ['Magic resist', String(b.mr)], ['Bounty', `⛁ ${b.bounty}`], ['Arrives', 'every 10th wave']];
  const traits = [];
  if (b.summon) traits.push(`Calls ${b.summon.n} ${plural(ENEMIES[b.summon.type].name)} every ${b.summon.cd}s`);
  if (b.stomp) traits.push('Stomps: damages and stuns towers nearby');
  if (b.breath) traits.push('Flies along the road and breathes fire on towers');
  if (b.raise) traits.push(`Raises ${b.raise.n} fallen foes every ${b.raise.cd}s`);
  if (b.spit) traits.push('Spits acid that damages and jams towers');
  if (b.regen) traits.push('Regenerates unless burning or poisoned');
  return { id: b.id, kind: 'boss', name: b.name, blurb: b.desc || BOSS_DESC[b.id] || '', facts, traits, killKey: b.id, search: [b.name, BOSS_DESC[b.id] || '', ...traits].join(' ').toLowerCase() };
}

export function weaponEntry(id) {
  const w = WEAPONS[id];
  const facts = [['Damage', String(w.dmg)], ['Reload', `${w.reload}s`], ['Quiver', String(w.ammo)], ['Crit chance', pct(w.crit)], ['Damage type', DMG_TYPE[w.type] || w.type]];
  if (w.pierce) facts.push(['Pierces', `${w.pierce} foes`]);
  if (w.splash) facts.push(['Splash', String(w.splash)]);
  if (w.chain) facts.push(['Chains', `${w.chain} more foes`]);
  if (w.burn) facts.push(['Burn', `${w.burn}/s`]);
  if (w.bossPct) facts.push(['Vs bosses', `${Math.round(w.bossPct * 100)}% of max health per bolt (${Math.round(w.bossPct * 140)}% fully charged)`]);
  const node = w.keep ? KEEP.find((k) => k.id === w.keep) : null;
  facts.push(['Unlock', node ? `The Keep · ✦ ${node.cost[0]} Renown` : 'Available from the start']);
  return { id, kind: 'weapon', name: w.name, blurb: w.desc, facts, search: [w.name, w.desc].join(' ').toLowerCase() };
}

export function artEntry(id) {
  const A = ABILITIES[id];
  const facts = [['Recharge', `${A.cd}s`]];
  if (A.duration) facts.push(['Lasts', `${A.duration}s`]);
  if (A.radius) facts.push(['Area', `radius ${A.radius}`]);
  if (A.range) facts.push(['Reach', `${A.range} tiles`]);
  facts.push(['Use', A.aim ? 'Press, then tap the field' : 'Press once']);
  const node = A.keep ? KEEP.find((k) => k.id === A.keep) : null;
  facts.push(['Unlock', node ? `The Keep · ✦ ${node.cost[0]} Renown` : 'Known from the start']);
  return { id, kind: 'art', icon: A.icon, name: A.name, blurb: A.desc, facts, extras: A.up ? [`Keep upgrade: ${A.up.name} (${A.up.desc})`] : [], search: [A.name, A.desc].join(' ').toLowerCase() };
}

export function boonEntry(b) {
  return { id: b.id, kind: 'boon', name: b.name, blurb: b.desc, rarity: b.rarity, facts: [['Rarity', b.rarity[0].toUpperCase() + b.rarity.slice(1)], ['Stacks', `up to ${b.stack}`], ...(b.minWave ? [['Offered from', `wave ${b.minWave}`]] : [])], search: [b.name, b.desc, b.rarity].join(' ').toLowerCase() };
}

export function threatEntry(id) {
  const t = THREATS[id];
  const facts = [['Announced from', `wave ${t.unlock}`], ['Leans on', t.types.map((x) => ENEMIES[x].name).join(', ')]];
  if (t.count) facts.push(['Numbers', `×${t.count}`]);
  if (t.speed) facts.push(['Speed', `×${t.speed}`]);
  if (t.hp) facts.push(['Health', `×${t.hp}`]);
  if (t.armor) facts.push(['Extra armor', `+${t.armor}`]);
  if (t.mr) facts.push(['Extra magic resist', `+${t.mr}`]);
  return { id, kind: 'threat', icon: t.icon, name: t.name, blurb: t.tip, facts, search: [t.name, t.tip, ...t.types].join(' ').toLowerCase() };
}

export function landEntry(id) {
  const m = MAPS[id];
  const facts = [['Roads', String(m.paths ? m.paths.length : '—')]];
  if (m.slick?.length) facts.push(['Slick road', `${m.slick.length} tiles: foes ×${SLICK_FAST} speed`]);
  if (m.mud?.length) facts.push(['Mud', `${m.mud.length} tiles: walkers ×${MUD_SLOW} speed`]);
  const B = m.biome ? DEC_BIOMES[m.biome] : null;   // v1.70.6 (B07, DEC-197): the field's biome and its hazard
  if (B) {
    facts.push(['Biome', `${B.name}: ${B.rule}`]);
    facts.push(['Hazard', m.biome === 'sky' ? `A gust every ${SKY.gustEvery} s from wave ${SKY.gustFrom}, announced ${SKY.gustWarn} s ahead, throws flyers back ${SKY.push} tile. Flyers weigh ×${SKY.flyBoost} in the horde.`
      : m.biome === 'foundry' ? `Plating worth ${Math.round(FOUNDRY.shield * 100)}% of a foe's health from wave ${FOUNDRY.from}, re-knitting ${Math.round(FOUNDRY.rate * 100)}% a second after ${FOUNDRY.delay} s unhit.`
      : `From wave ${FLOOD.every + 1} the flood moves every ${FLOOD.every} waves${m.flood === 'roads' ? ': one road is closed and plots beside it go silent' : `: ${FLOOD.flights} of the causeway flights drown (foes ×${FLOOD.slow} speed) and the landings beside them go silent`}. Shown one wave early.`]);
    facts.push(['Advice', B.tip]);
  }
  if (m.unlock) facts.push(['Unlock', m.unlock.label]);
  if (m.choke) facts.push(['Hold', m.choke]);
  if (m.lanes) facts.push(['Sea lanes', `${m.lanes.length}: played in Sea Siege`]);
  return { id, kind: 'land', name: m.name, blurb: m.desc, facts, search: [m.name, m.desc].join(' ').toLowerCase() };
}

// The horde's warlords (one leads each week) and the offers that turn up at the gate (src/game/living.js).
export function warlordEntry(wl) {
  const names = wl.favor.map((id) => ENEMIES[id]?.name).filter(Boolean);
  return { id: wl.id, kind: 'warlord', icon: wl.icon, name: `${wl.name}, ${wl.title}`, blurb: wl.blurb,
    facts: [['Twist', wl.twistText], ['Favored foes', names.join(', ')], ['Answer', wl.counter]],
    extras: [`Their favored foes march ${WARLORD_FAVOR.boost}× as often and are ${pct(WARLORD_FAVOR.hp)} tougher. A Champion (×${CHAMPION.hp} health, a crown and a ×${CHAMPION.bounty} bounty) marches every ${CHAMPION.every} waves from wave ${CHAMPION.from}. In the Warfront all of it is doubled and a Champion marches every ${CHAMPION.furyEvery} waves.`],
    search: [`${wl.name}, ${wl.title}`, wl.blurb, wl.twistText, ...names].join(' ').toLowerCase() };
}
export function encounterEntry(id) {
  const E = ENCOUNTERS[id], c = '⛁';
  const label = (x) => (typeof x === 'function' ? x(c) : x).replace(/⛁ ⛁/g, '⛁');
  return { id, kind: 'encounter', icon: E.icon, name: E.name, blurb: E.text, facts: [['Take it', label(E.a)], ['Or', label(E.b)]], search: [E.name, E.text].join(' ').toLowerCase() };
}

export function modifierEntry(id) {
  const m = MODIFIERS[id];
  return { id, kind: 'modifier', name: m.name, blurb: m.desc, facts: [['Score', (m.score >= 0 ? '+' : '') + pct(m.score)]], search: [m.name, m.desc].join(' ').toLowerCase() };
}

// Short rules of the game, each a titled paragraph with the real numbers in it.
export function ruleEntries() {
  return [
    { id: 'tiers', name: 'Tiers and Mastery', blurb: 'Every emplacement upgrades to tier 4, then you choose one of two specializations (tier 5). After that you can buy Mastery stars forever: each star adds 16% damage, and special perks unlock at ★' + PERK_STARS.join(', ★') + '.' },
    { id: 'combo', name: 'Combos and charged shots', blurb: `Each hit adds ${pct(COMBO.perStep)} damage to your next shot, up to ${COMBO.cap} hits. A miss breaks it, and it fades after ${COMBO.decay}s. Headshots deal ×${COMBO.headshotMult}; holding a shot for ${COMBO.chargeTime}s charges a piercing ×${COMBO.chargeMult} blast.` },
    { id: 'armory', name: 'Weapon upgrades', blurb: 'Between waves, spend gold in the War Room: ' + Object.values(ARMORY).map((a) => `${a.name} (${a.desc})`).join(', ') + '.' },
    { id: 'ascension', name: 'Ascension', blurb: `Each Ascension level (up to ${ASCENSION.max}) makes foes ${pct(ASCENSION.hp)} tougher and ${pct(ASCENSION.speed)} faster, and your score ${pct(ASCENSION.score)} more valuable. Reach wave 20 plus 5 per level to unlock the next one.` },
    { id: 'difficulty', name: 'Starting waves', blurb: DIFFICULTY.map((d) => `${d.name} (wave ${d.wave})`).join(' · ') + '. Higher starts give you a head start of gold, plots and boons.' },
    { id: 'biomes', name: 'The five lands', blurb: 'The land changes every 25 waves: ' + BIOMES.map((b) => b.name).join(', ') + '. Dunes bring sandstorms (tower range −28%), the Frostlands blizzards (foes slowed, towers −20% rate), the Ashlands meteors (they scorch foes, troops and towers) and the Shadowfen shadows (most foes hide from towers). Each spell is announced a moment ahead and shown at the top of the screen.' },
    { id: 'keys', name: 'Keyboard', blurb: `1–9 select towers · ${ART_KEYS.join(' ')} castle arts · Space start wave · U upgrade · S sell · R repair · W war room · A auto-start · M buy max Mastery · F speed · P pause.` },
    { id: 'mark', name: 'Marked foes', blurb: 'A foe you shoot yourself is Marked for 5 seconds: your troops focus it first and everything hits it 20% harder. Towers and troops do the work, but you decide where it counts.' },
    { id: 'adapt', name: 'Foes learn your Keep', blurb: 'The stronger your Keep upgrades make you, the tougher the foes grow from about wave 5, reaching full effect around wave 25. Upgrades always still help, but the middle waves never become a walk.' },
    { id: 'prestige', name: 'Prestige', blurb: 'Once you have earned enough Renown in a Dynasty you may ascend: the Keep\'s stat upgrades reset, but you gain permanent power, a Legacy perk of your choice, exclusive cosmetics and a royal endowment. Unlocks, cosmetics and titles are kept.' },
    { id: 'living', name: 'The living world', blurb: `Each week a named warlord leads the horde in ordinary runs: their favored foes march more often, their twist bends every wave and their Champions march from wave ${CHAMPION.from}. Every ${ENCOUNTER.every} waves or so (from wave ${ENCOUNTER.from}) someone may turn up at the gate with an offer; take it or leave it before you call the wave. The Warfront mode faces the week's warlord at full fury.` },
    { id: 'decrees', name: 'Royal Decrees', blurb: 'Three shared tasks for the whole Realm every week, counted from every citizen\'s runs. Each one fulfilled pays its contributors Renown and blesses every run the following week.' },
    { id: 'wonders', name: 'Wonders of the Realm', blurb: `The Realm raises seven Wonders together. Every wave held lays ${WONDER.perWave} stones, and Renown can be given (a stone each). Each Wonder that stands blesses every run for good.` },
    { id: 'harden', name: 'Hardening', blurb: 'At Mastery ★5, ★10 and ★15 an emplacement hardens: +20% health and 5% less damage taken each time.' },
    { id: 'g_armor', name: 'Glossary: Armour', blurb: 'A percentage of physical and fire damage that never lands (fire counts half as much). A foe with 40 armour takes 60% of an arrow. Capped at 80. Mages and Venom are not stopped by it.' },
    { id: 'g_mr', name: 'Glossary: Magic resist', blurb: 'The same idea for magic damage. Arrows ignore it; Mage and Tesla shots lose that share of their damage. A negative value means the foe takes extra.' },
    { id: 'g_splash', name: 'Glossary: Splash', blurb: 'Damage that also hits foes standing near the target. Great against packs, wasted on a single big foe. Cannons, Catapults, Bombards and Mages splash.' },
    { id: 'g_pierce', name: 'Glossary: Pierce', blurb: 'A shot that cuts through armour: it removes that many points of armour from the foe before the hit. Your own weapon can gain pierce from upgrades and boons.' },
    { id: 'g_dot', name: 'Glossary: Damage over time', blurb: 'Burning, Venom and poison tick for a few seconds after the hit. They do not stop a foe at once, but Venom ignores armour and magic resist, and the ticks add up on tough foes.' },
    { id: 'g_crit', name: 'Glossary: Critical hit', blurb: 'A lucky shot that deals extra damage (double by default). Crit chance comes from your weapon, the Armory and boons. With the Vital boon, crits also skip armour and resistance.' },
    { id: 'medals', name: 'Codex medals', blurb: 'Defeat foes and build emplacements to earn bronze, silver and gold medals. Each pays Renown once, and completing a quarter, half, three quarters and all of the codex earns a title and +1% Renown each.' },
  ];
}

// Every tab's entries, in display order.
export function codexEntries(tab) {
  switch (tab) {
    case 'towers': return TOWER_ORDER.map(towerEntry);
    case 'troops': return TROOP_ORDER.map(troopEntry);
    case 'foes': return Object.keys(ENEMIES).filter((id) => id !== 'spider').map(foeEntry).concat([foeEntry('spider')]).map((e) => { const c = counterLine(ENEMIES[e.id]); return c ? { ...e, extras: [...(e.extras || []), c] } : e; });
    case 'bosses': return BOSSES.map(bossEntry);
    case 'weapons': return Object.keys(WEAPONS).map(weaponEntry);
    case 'arts': return Object.keys(ABILITIES).map(artEntry);
    case 'boons': return [...BOONS].sort((a, b) => ({ epic: 0, rare: 1, common: 2 })[a.rarity] - ({ epic: 0, rare: 1, common: 2 })[b.rarity]).map(boonEntry);
    case 'threats': return Object.keys(THREATS).map(threatEntry);
    case 'warlords': return [...WARLORDS.map(warlordEntry), ...ENCOUNTER_IDS.map(encounterEntry)];
    case 'lands': return [...MAP_ORDER, ...SEA_MAPS, 'forge'].map(landEntry);
    case 'rules': return ruleEntries().map((r) => ({ ...r, kind: 'rule', facts: [], search: (r.name + ' ' + r.blurb).toLowerCase() })).concat(Object.keys(MODIFIERS).map(modifierEntry));
    default: return [];
  }
}
