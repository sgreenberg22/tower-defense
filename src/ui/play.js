// A running game: loop, HUD, dock, panels, input, and engine→FX/audio wiring.
import { navalHullNote, fleetForecast } from '../meta/dominionrecap.js';
import { randomSeed } from '../core/rng.js';
import { DRAFT_SPECIALS } from '../game/modes.js';
import { ENCOUNTERS, CHAMPION, isChampionWave } from '../game/living.js';
import { swapKitBox } from './loadout.js';
import { plural } from '../core/plural.js';
import { Game } from '../game/engine.js';
import { Renderer, drawIcon } from '../game/render.js';
import { Renderer3D, loadThree, TILTS } from '../game/render3d.js';
import { FX, KILL_FX, impactKind } from '../game/fx.js';
import { audio } from '../game/audio.js';
import { currentTheme } from '../meta/events.js';
import { TOWERS, TOWER_ORDER, TROOPS, TROOP_ORDER, GARRISON, ENEMIES, BOSSES, BOSS_DESC, BOONS, ARMORY, WEAPONS, GAME, WEATHER, COMBO, TIER, THREATS, ABILITIES, ART_KEYS, PLOTS, MASTERY_PERKS, UNDO, RECAP, PERK_STARS, hardening, DEC_BIOMES, FOUNDRY, SKY } from '../data/balance.js';
import { floodLine } from '../game/biomes.js';
import { previewTypes, biomeFor } from '../game/waves.js';
import { adviceFor, foeDef } from '../game/counters.js';
import * as eco from '../game/economy.js';
import { isBuildable } from '../game/maps.js';
import { h, fmt, clockText, toast, modal, confirmBox, bar, kbd } from './dom.js';
import { MODES, SPRINT, SIEGE, sprintLevel } from '../game/modes.js';
import { threatProfile, threatWords } from '../game/autobuild.js';
import { MAPS } from '../game/maps.js';
import { saveRun, clearRun, runSlot, checkAchievements, saveProfile, clanPerkLevel, checkpointRun } from '../meta/profile.js';
import { fillText } from '../meta/quests.js';
import { Tutorial } from './tutorial.js';
import { buzz } from './haptics.js';
import { waveStrip, planProfile, firstRunGoal, nextStageInfo, stageUnlocks, splitDelta, repairIn, clockShort } from '../meta/recap.js';

import { blessingRows } from './blessings.js';
import { HeroControls } from './herocontrols.js';
import { CommanderControls } from './commander.js';
import { WarriorControls, wireWarrior } from './warrior.js';
import { actionsFor, keyName, keyBase, isTypingTarget, keyLabel, keysLabel, actionLabel, resolveKeymap, ACTIONS, TOWER_KEYS } from './keys.js';
import { runAction, isDir, aimPoint } from './cursor.js';
import { PadReader, pauseOnPadLoss, rumble, focusStep } from './input.js';
import { setRumble } from './haptics.js';
import { FOCUSABLE } from './focus.js';
import { t } from './i18n.js';
import { motionReduced, hintOn } from './a11y.js';
import { DMG_STYLE, dmgKind } from './palette.js';
import { Announcer, castleStep, castleLine, bossLine } from './announce.js';
import { FlashGuard } from '../game/fx.js';
const BOON_BY_ID = Object.fromEntries(BOONS.map((b) => [b.id, b]));
const AUTO_DELAY = 4;
const TARGET_MODES = [['first', 'First'], ['last', 'Last'], ['strong', 'Strong'], ['close', 'Close']];

// What each spell changes, as icon + direction + whether it helps you (good) — shown as a green or red arrow on phones.
const WEATHER_FX = {
  sandstorm: [['🎯', -1, 0], ['⚡', -1, 0], ['🏹', -1, 0]],
  blizzard: [['👹', -1, 1], ['⚡', -1, 0], ['🎯', -1, 0], ['🛡', -1, 0]],
  meteors: [['👹', -1, 1], ['🛡', -1, 0], ['🗼', -1, 0]],
  stealth: [['👻', 1, 0], ['🗼', -1, 0]],
};
const WEATHER_ICON = { sandstorm: '🌪', blizzard: '❄', meteors: '☄', stealth: '👁' };
// Touch tuning. A fingertip is wide: TOUCH_PICK is how far from a foe a press may land and still start a shot, TAP_REACH how far
// a quick tap will reach for the nearest foe, and HOLD_MS how long to hold a tower to open its menu in the middle of a wave.
const TOUCH_PICK = 1.3, TAP_REACH = 2.4, HOLD_MS = 380, RUIN_HOLD_MS = 900;   // unclaimed land needs a deliberate long press mid-wave, so a shooting tap never opens its menu

// A controller moving the focus marks the element too: a window without system focus (or a browser that decides the focus
// came from a pointer) would otherwise show no ring at all.
function padFocus(el) {
  if (!el) return;
  document.querySelectorAll('[data-pad-focus]').forEach((o) => o.removeAttribute('data-pad-focus'));
  el.setAttribute('data-pad-focus', '');
  el.focus({ preventScroll: true, focusVisible: true });
  el.addEventListener('blur', () => el.removeAttribute('data-pad-focus'), { once: true });
}

// Pointer capture throws for pointers the browser no longer tracks (and for synthetic ones): never let that break a tap.
const safeCapture = (el, id) => { try { el.setPointerCapture?.(id); } catch { /* not capturable */ } };

const fmtTimeShort = (sec) => { const t = Math.max(0, Math.round(sec)); return t >= 60 ? `${Math.floor(t / 60)}m ${String(t % 60).padStart(2, '0')}s` : `${t}s`; };
const KIND_WORD = { boss: 'boss', air: 'flyers', armour: 'armoured', ground: 'ground foes' };
const DMG_SIZE = { small: 0.8, medium: 1, large: 1.3 };   // the Damage number size setting (DEC-080)

export class PlaySession {
  constructor(app, opts) {
    this.app = app;
    this.p = app.profile;
    this.opts = opts;
    this.view = document.getElementById('game-view');
    this.canvas = document.getElementById('board');
    this.wrap = document.getElementById('board-wrap');
    this.speed = app.profile.settings.rememberSpeed ? Math.max(1, Math.min(4, app.profile.settings.speed || 1)) : 1;
    this.paused = false;
    this.placing = null;
    this.selected = null;
    this.panelMode = null; // 'tower' | 'war' | 'plot' | 'garrison' | null
    this.iconCache = {};
    this.selPlot = null;
    this.aiming = null;    // castle ability waiting for a target tap
    this.hitStop = 0;
    this.acc = 0;
    this.cache = {};
    this.touchGhost = null;
    this.alive = true;
    this.ks = { cursor: null, target: null };   // v1.70.1: the keyboard/gamepad plot cursor and the foe Tab targeted
  }

  // The current label of an action's first key (the player may have rebound it), '' when it has none.
  k(id) { const keys = resolveKeymap(this.p.settings.keys)[id]; return keys?.length ? keyLabel(keys[0]) : ''; }
  artKey(id) { const i = this.game.loadout.indexOf(id); return i < 0 ? '' : this.k('art' + (i + 1)); }

  start() {
    document.getElementById('screen').replaceChildren();
    this.view.hidden = false;
    const r = this.wrap.getBoundingClientRect();
    const portrait = this.opts.save ? this.opts.save.portrait : r.height > r.width * 1.05;
    const s = this.p.settings;
    this.game = new Game({ ...this.opts, portrait, bonus: this.app.runBonus(this.opts.dominion?.perks || this.opts.save?.dominion?.perks), save: this.opts.save });
    this.game.wallClockBuild = true; // the break between waves runs on the clock, not on game speed (see Game.tickBuild)
    // The record to chase: this map's best wave before the run began (classic, daily and march runs; the other modes keep their own boards).
    this.best0 = this.game.special || this.opts.tutorial ? 0 : (this.p.best?.wave?.[this.game.mapId] || 0);
    this.recordShown = !!this.opts.save?.recordShown || (this.opts.save && this.opts.save.wave > this.best0 + 1);
    this.renderer = new Renderer(this.canvas);
    this.renderer.cosmetics = { castle: this.p.equip.castle, trail: this.p.equip.trail, towerSkin: this.p.equip.skin, hero: this.p.equip.hero };
    this.renderer.theme = currentTheme(this.p);
    this.renderer.colorblind = s.colorblind; this.renderer.hints = s.hints;
    this.renderer.noWeatherFx = window.matchMedia('(max-width: 700px), (max-height: 520px)').matches; this.renderer.quality = s.quality; this.renderer.reduced = motionReduced(s); this.renderer.highContrast = !!s.highContrast;
    this.renderer.onLootExpire = (l) => this.collectLoot(l, 1);
    this.streak = { n: 0, t: 0 };
    this.renderer.clanBanner = this.app.clan && clanPerkLevel(this.app.clan) >= 3 ? this.app.clan.color : null;
    this.fx = new FX();
    this.fx.setQuality(s.quality, s.impactFx); this.fx.reduced = motionReduced(s); this.fx.shakeOn = s.shake; this.fx.pal = this.renderer.pal;   // v1.70.4: impact effects and the palette for their colours
    this.sr = new Announcer(document.getElementById('sr-alerts'));   // keep health and boss arrivals for screen readers (DEC-073)
    this.vigGuard = new FlashGuard();                               // the red edge pulse: at most three a second (DEC-082)
    this.killFx = KILL_FX[this.p.equip.kill] || KILL_FX.poof;
    this.buildHud(); this.buildDock(); this.buildOverlay();
    this.wire();
    this.bindInput();
    this.heroCtl = new HeroControls(this);   // FIRE button, aim assist and auto-look for the first-person wall view
    if (this.game.cmdr) this.cmdCtl = new CommanderControls(this);   // Commander Mode: the deck, ⚡, the Ultimate, the active reload
    if (this.game.champ) { this.warCtl = new WarriorControls(this); document.body.classList.add('warrior-mode'); }   // Warrior mode: stick, attack, skill, dodge, fury
    document.body.classList.toggle('puzzle-mode', !!this.game.puzzle);   // the Daily Siege has no weapon or arts
    document.body.classList.toggle('auto-mode', !!this.game.auto);
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(this.wrap);
    this.resize();
    audio.init(); audio.startMusic(this.game.biome.id); this.moodT = 0;
    this.last = performance.now();
    this.raf = requestAnimationFrame((t) => this.frame(t));
    if (!this.opts.save) this.save();
    if (this.opts.tutorial) this.tutorial = new Tutorial(this);
    else if (this.game.champ) {
      this.viewBack = s.view3d | 0; this.setView3d(2);
      if (!this.opts.save) setTimeout(() => this.alive && toast(h('div', {}, h('b', {}, `${this.game.champ.cls.icon} ${this.game.champ.cls.name}`), h('div', { class: 'muted' }, 'Drag on the left to move: the camera follows you and your warrior strikes what is in reach by itself (🖐 turns that off). Skill, dodge and fury sit on the right. Waves run on with hardly a pause, and the commander builds as you fight.')), { ms: 6500, key: 'warintro', icon: '⚔' }), 1000);
    }
    else if (this.game.hero) { this.viewBack = s.view3d | 0; this.setView3d(TILTS.length); if (!this.opts.save) setTimeout(() => toast(this.game.cmdr ? h('div', {}, h('b', {}, `${this.game.cmdr.D.icon} Commander Mode · ${this.game.cmdr.D.name}`), h('div', { class: 'muted' }, 'Drag to look, hold 🎯 to fire. Hits fill your ⚡: spend it on the commands round FIRE. Empty? Tap FIRE in the gold window for a perfect reload. Fill the ring for your Ultimate.')) : this.game.auto ? 'Drag to look, hold 🎯 to fire at the locked foe (or tap a foe). Arts land where you aim.' : 'Hero view: drag to look, tap a foe to shoot, hold to charge.', { ms: this.game.cmdr ? 7000 : 5000, key: 'heroIntro' }), 1200); }
    else if (this.game.duo) { this.viewBack = s.view3d | 0; this.setView3d(2); setTimeout(() => toast('Duo Siege: one of you builds between waves, the other fights each wave from the wall. The phone switches view for you.', { ms: 6000 }), 1200); }
    else if (this.game.puzzle && (!(s.view3d | 0) || s.view3d === TILTS.length)) { this.viewBack = s.view3d | 0; this.setView3d(2); }
    if (this.game.sudden && !this.opts.save) setTimeout(() => this.alive && toast(h('div', {}, h('b', {}, '💀 Sudden Death'), h('div', { class: 'muted' }, 'No wall, and the keep cannot take a hit: the first foe through the gate ends the run. Aegis turns a breach while it is up.')), { ms: 8000, key: 'modeintro', icon: '💀' }), 900);
    if (this.game.boonstorm && !this.opts.save) setTimeout(() => this.alive && toast(h('div', {}, h('b', {}, '🌩 Boonstorm'), h('div', { class: 'muted' }, 'A boon after every wave and two after a boss. Foes are tougher and there are more of them.')), { ms: 8000, key: 'modeintro', icon: '🌩' }), 900);
    if (this.game.puzzle && !this.opts.save) setTimeout(() => toast(`${this.game.trial ? 'Siege Trial · ' + this.game.trial.name : 'Daily Siege'}: spend ${this.game.siegeCfg.points} supply points on towers (hills count double), then press Start and watch.${this.game.trial?.tip ? ' Tip: ' + this.game.trial.tip : ''}`, { ms: 7000 }), 900);
    else if (s.view3d) this.setView3d(s.view3d | 0);
    if (this.game.special && !this.opts.save) setTimeout(() => this.modeIntro(), 1900);
    this.banner(this.game.special ? MODES[this.game.mode].name : `Wave ${this.game.wave}`, this.game.special && !this.opts.save ? MODES[this.game.mode].short : this.opts.save ? 'Welcome back, commander' : this.game.dominion ? `${this.game.dominion.kind === 'defend' ? 'Defend' : 'Take'} ${this.game.dominion.name}: hold ${this.game.dominion.waves} waves` : this.game.march ? `March on ${this.game.march.name}: its kills count double for the Rally` : this.game.start > 1 ? 'Your head start is ready: choose your boons' : this.game.biome.name, '', this.game.march ? 2600 : 1800);
    if (this.game.boonOffer) setTimeout(() => this.showBoons(), 1200);
    else if (this.game.encounter) setTimeout(() => this.showEncounter(), 1400);
    else if (this.game.draft?.offer) setTimeout(() => this.showDraft(), 1200);
    if (!this.opts.tutorial && !this.opts.save && (!this.game.special || this.game.warfront)) setTimeout(() => this.announceBlessings(), 2400);
    // One-time announcement for players who have not met the Garrison yet.
    if (!this.opts.tutorial && !this.p.seenGarrisonNews && !this.p.seenGarrison) {
      setTimeout(() => {
        if (!this.alive || this.p.seenGarrison) return;
        this.p.seenGarrisonNews = true; saveProfile(this.p);
        const body = h('div', { onclick: () => { if (this.alive && this.panelMode !== 'garrison') this.togglePanel('garrison'); } }, h('b', {}, '⚔ New: The Garrison'), h('div', { class: 'muted' }, 'Train troops in your keep and send them out to hunt. Tap here or press G.'));
        toast(body, { ms: 12000, key: 'garnews', icon: '⚔' });
      }, 3500);
    }
    this.onVis = () => { if (document.hidden) { if (!this.paused) this.pause(true); this.save(); } };
    document.addEventListener('visibilitychange', this.onVis);
  }

  destroy() {
    this.closeQuick?.();
    this.zoomBtn?.remove(); this.wrap?.querySelector('.hurt-vig')?.remove();
    this.sr?.stop();
    this.alive = false;
    document.getElementById('toasts')?.replaceChildren();   // the battle's notices (new foes and the like) end with it
    cancelAnimationFrame(this.raf);
    this.ro?.disconnect();
    this.dockRo?.disconnect();
    document.documentElement.style.removeProperty('--toast-bottom'); document.documentElement.style.removeProperty('--dock-h');
    document.removeEventListener('visibilitychange', this.onVis);
    window.removeEventListener('keydown', this.onKey);
    this.inputAc?.abort();
    setRumble(null); this.pad = null; document.body.classList.remove('pad-nav');
    this.ovAc?.abort();
    document.getElementById('toolrow').replaceChildren(); document.getElementById('toolrow').hidden = true;
    document.documentElement.style.removeProperty('--map-top');
    this.tutorial?.destroy();
    this.heroCtl?.destroy(); this.heroCtl = null;
    this.cmdCtl?.destroy(); this.cmdCtl = null;
    this.warCtl?.destroy(); this.warCtl = null;
    document.body.classList.remove('puzzle-mode', 'auto-mode', 'warrior-mode');
    if (this.viewBack !== undefined) { this.p.settings.view3d = this.viewBack; saveProfile(this.p); }   // Hero Mode and the Siege pick their own view; the next run gets yours back
    if (this.renderer instanceof Renderer3D) { this.renderer.destroy(); document.getElementById('board3d').hidden = true; this.wrap.classList.remove('is3d', 'wall'); document.body.classList.remove('on3d'); }
    this.view.hidden = true;
    document.getElementById('panel').hidden = true;
    document.getElementById('board-overlay').replaceChildren();
    document.getElementById('wave-banner').replaceChildren();
  }

  // 3D view: 0 = classic top-down, 1..3 = camera presets (Horizon, Angled, High). Needs WebGL; falls back to the classic view without it.
  cycleView() { if (this.tutorial) return toast('3D view opens after the tutorial.'); if (this.game.champ) return toast('A Warrior fights in a view of its own, over the shoulder.', { key: 'warview' }); this.setView3d(((this.p.settings.view3d | 0) + 1) % (TILTS.length + 1), true); }

  // One tap into the first-person wall view (and back to whatever view you had), instead of cycling the 3D button.
  toggleHero() {
    if (this.tutorial) return toast('3D view opens after the tutorial.');
    if (this.game.champ) return toast('A Warrior fights in a view of its own, over the shoulder.', { key: 'warview' });
    const cur = this.p.settings.view3d | 0;
    if (cur === TILTS.length) { const back = this.heroBack; this.setView3d(back === undefined || back === TILTS.length ? 2 : back, true); return; }
    this.heroBack = cur;
    this.setView3d(TILTS.length, true);
  }

  async setView3d(mode, announce = false) {
    this.el.heroBtn?.classList.toggle('on', mode === TILTS.length);
    this.p.settings.view3d = mode; saveProfile(this.p);
    const cur = this.renderer;
    if (mode && !this.tutorial) {
      if (cur instanceof Renderer3D) { cur.setTilt(mode - 1, this.game); this.wrap.classList.toggle('wall', cur.isWall); if (announce) toast(`3D view · ${TILTS[mode - 1].name}`); return; }
      try { await loadThree(); } catch (err) { this.p.settings.view3d = 0; toast('3D view could not load. Staying with the classic view.'); return; }
      if (!this.alive || this.renderer !== cur) return;
      const old = document.getElementById('board3d'), gl = document.createElement('canvas');
      gl.id = 'board3d'; gl.setAttribute('aria-hidden', 'true'); old.replaceWith(gl);
      let r3;
      try { r3 = new Renderer3D(this.canvas, gl, mode - 1); } catch (err) { this.p.settings.view3d = 0; gl.hidden = true; toast('3D view needs WebGL, which this device does not offer.'); return; }
      for (const k of ['cosmetics', 'theme', 'colorblind', 'hints', 'noWeatherFx', 'quality', 'reduced', 'highContrast', 'onLootExpire', 'clanBanner', 'anim', 'loot', 'corpses', 'trails', 'heroAim', 'selected', 'ghost', 'hover']) r3[k] = cur[k];
      r3.onLost = () => this.on3dLost();
      if (this.game.champ) r3.setChase(true);   // Warrior mode: the camera rides over your shoulder
      this.renderer = r3; this.wrap.classList.add('is3d'); this.wrap.classList.toggle('wall', r3.isWall); document.body.classList.add('on3d'); gl.hidden = false;
      this.resize();
      if (announce) toast(`3D view · ${TILTS[mode - 1].name}`);
    } else if (cur instanceof Renderer3D) {
      const r2 = new Renderer(this.canvas);
      for (const k of ['cosmetics', 'theme', 'colorblind', 'hints', 'noWeatherFx', 'quality', 'reduced', 'highContrast', 'onLootExpire', 'clanBanner', 'anim', 'loot', 'corpses', 'trails', 'heroAim', 'selected', 'ghost', 'hover']) r2[k] = cur[k];
      cur.destroy(); document.getElementById('board3d').hidden = true; this.wrap.classList.remove('is3d'); document.body.classList.remove('on3d');
      this.renderer = r2; this.resize();
      if (announce) toast('Classic view');
    }
  }

  // The phone took the GPU back (memory pressure): save, drop to the classic view and carry on instead of freezing.
  on3dLost() {
    if (!this.alive || this._lostOnce) return;
    this._lostOnce = true;
    try { this.save(); } catch { /* ignore */ }
    setTimeout(() => {
      if (!this.alive) return;
      this.setView3d(0);
      toast('The 3D view ran out of graphics memory, so the battle switched to the classic view. Your run is safe.', { ms: 6000 });
    }, 0);
  }

  // Devices that cannot keep up get a lighter 3D view (no shadow maps, 1x resolution, no grass) rather than a stutter.
  watchPerf(dt) {
    const r = this.renderer;
    if (!(r instanceof Renderer3D) || r.lowPower || this.paused) return;
    const P = this.perf || (this.perf = { t: 0, slow: 0, warm: 4 });
    if (P.warm > 0) { P.warm -= dt; return; }
    P.t += dt; if (dt > 0.055) P.slow += dt;
    if (P.t < 6) return;
    if (P.slow / P.t > 0.55) {
      r.setLowPower(true, this.game); this.resize();
      toast('3D detail lowered to keep the battle smooth on this device.', { ms: 3500, key: 'lowpower' });
    }
    P.t = 0; P.slow = 0;
  }

  resize() {
    const r = this.wrap.getBoundingClientRect();
    // Tall phones in portrait: let the map widen up to 12% to fill the strips beside it.
    document.documentElement.style.setProperty('--map-top', Math.round(r.top) + 'px');
    this.renderer.maxStretch = window.matchMedia('(orientation: portrait) and (max-width: 700px)').matches ? 1.12 : 1;
    this.renderer.resize(r.width, r.height, Math.min(2, window.devicePixelRatio || 1), this.game);
  }

  // The first moments of Gauntlet, Last Stand and Sprint: what is different here, in a line or two.
  modeIntro() {
    if (!this.alive) return;
    const g = this.game;
    const line = g.mode === 'laststand' ? 'Everything is free and fully mastered. Tap a tower, then tap plots to raise it; open the Garrison to fill your troops. Press Begin when ready.'
      : g.mode === 'endurance' ? 'Everything is free and fully mastered. Place your towers and fill the garrison, then press Begin. After that nothing can be changed: foes pour in and keep getting stronger. Every boss and every 150 kills restores all your buildings.'
      : g.mode === 'gauntlet' ? 'Fell the boss on wave 10 to move on to a new map with a gold grant. Your towers stay behind.'
      : `Clear ${SPRINT.waves} waves as fast as you can (${sprintLevel(g.level).name} level). The clock starts when you call the first wave, so take your time setting up. Call waves early to save time.`;
    toast(h('div', {}, h('b', {}, `${MODES[g.mode].icon} ${MODES[g.mode].name}`), h('div', { class: 'muted' }, line)), { ms: 9000, key: 'modeintro', icon: MODES[g.mode].icon });
  }

  // Pay order and event progress for the waves held so far (see checkpointRun).
  checkpoint() {
    try {
      const g = this.game;
      g.stats.credited = g.stats.credited || {};
      const r = checkpointRun(this.p, g.summary(), g.stats.credited);
      for (const q of r.quests) toast(`${q.overtime ? '🚩 Overtime' : '📜 Order'} complete: ${fillText(q)} · +${q.reward} Renown${q.supply ? ` · +${q.supply} 📦 Supply` : ''}`, { key: 'order' + q.id, ms: 3500 });
      for (const x of r.event?.gained || []) toast(`🎁 Event reward: ${x.title ? 'Title ' + x.title : x.cosmetic ? 'a new look' : ''} +${x.renown} Renown`, { key: 'evr' + x.at, ms: 3500 });
    } catch (err) { console.error(err); }
  }

  save() { if (this.game.phase === 'build' && !this.game.over) saveRun(this.game.serialize()); }

  // Start the same run over: the same mode, map, weapon and arts. Shared seeds (the Daily, weekly modes) stay the same;
  // anything else rolls a fresh one. The abandoned attempt is not recorded.
  restart() {
    const g = this.game, o = { ...this.opts };
    delete o.save;
    Object.assign(o, { mode: g.mode, mapId: g.mode === 'gauntlet' ? undefined : g.mapId, weapon: g.weapon.id, loadout: [...g.loadout], modifiers: g.modifiers, ascension: g.ascension });
    if (!['daily', 'challenge', 'warfront', 'laststand', 'endurance', 'sprint', 'dominion'].includes(g.mode)) o.seed = randomSeed();
    if (g.start > 1 && !o.startWave) o.startWave = g.start;
    clearRun(runSlot(g.mode));
    this.destroy(); this.app.session = null;
    this.app.startRun(o);
  }

  // ---------------- loop ----------------
  frame(t) {
    if (!this.alive) return;
    try { this.tick(t); this.errN = 0; } catch (err) {
      // Never let one bad frame freeze the game; report once per message.
      const msg = String(err && err.message);
      if (this.lastErr !== msg) { this.lastErr = msg; console.error(err); }
      // A 3D view that keeps failing (a lost or exhausted GPU) falls back to the classic view rather than freezing the battle.
      if (++this.errN > 20 && this.renderer instanceof Renderer3D) { this.errN = 0; this._lostOnce = false; this.on3dLost(); }
    }
    this.raf = requestAnimationFrame((tt) => this.frame(tt));
  }

  tick(t) {
    const dt = Math.min(0.1, (t - this.last) / 1000);
    this.last = t;
    const g = this.game;
    if (!this.paused && !g.over) {
      if (this.hitStop > 0) this.hitStop -= dt;
      else {
        this.acc += dt * this.speed;
        let n = 0;
        while (this.acc >= GAME.step && n < 12) { g.update(GAME.step); this.acc -= GAME.step; n++; }
        if (n >= 12) this.acc = 0;
      }
      // The break between waves counts real seconds, whatever the game speed.
      g.tickBuild(dt);
    }
    this.fx.update(dt);
    this.moodT = (this.moodT || 0) - dt;
    if (this.moodT <= 0) { this.moodT = 0.3; this.updateMood(); }
    if (this.pad) for (const it of this.pad.poll(t)) this.padIntent(it);
    // the keyboard's charge follows its target; the cursor and the targeted foe are drawn as still rings
    const kt = this.ks.target;
    if (kt && (kt.dead || g.phase !== 'wave')) this.ks.target = null;
    if (this.charge?.kb && this.ks.target) { const p = aimPoint(this.ks.target); this.charge.x = p.x; this.charge.y = p.y; }
    this.renderer.cursor = this.ks.cursor && !this.renderer.isWall && !g.champ && !g.over ? this.ks.cursor : null;
    this.renderer.mark = this.ks.target;
    if (this.charge) this.renderer.charge = { x: this.charge.x, y: this.charge.y, amount: this.chargeAmount() };
    else this.renderer.charge = null;
    this.renderer.selected = this.selected;
    this.heroCtl?.tick(dt);
    this.cmdCtl?.tick(dt);
    this.warCtl?.tick(dt);
    this.watchPerf(dt);
    // in the wall view coins and gems fly to you by themselves (tapping them in first person is fiddly)
    if ((this.renderer.isWall || this.game.champ) && this.renderer.loot?.length) for (const l of [...this.renderer.loot]) if (l.t > 0.9) { this.renderer.loot.splice(this.renderer.loot.indexOf(l), 1); this.collectLoot(l, this.game.hero ? 2 : 1); }
    this.renderer.draw(g, this.fx, dt, { placing: this.placing });
    this.placeQuick();
    // zoomed in: a small button brings the whole field back
    const zoomed = (this.renderer.zoom || 1) > 1 && !this.renderer.isWall && !this.renderer.chaseOn;
    if (zoomed !== !!this.zoomBtn?.isConnected) {
      if (zoomed) { this.zoomBtn = this.zoomBtn || h('button', { class: 'zoom-reset', type: 'button', title: 'Show the whole field', 'aria-label': 'Zoom out to the whole field', onclick: (e) => { e.stopPropagation(); this.renderer.resetZoom?.(this.game); } }, '⤢'); this.wrap.append(this.zoomBtn); }
      else this.zoomBtn?.remove();
    }
    this.updateHud();
    this.tutorial?.tick(dt);
  }

  // Tell the music how hot the fight is: calm while building, drums and strings as the field fills, brass for bosses.
  updateMood() {
    const g = this.game;
    let alive = 0, boss = false;
    for (const e of g.enemies) if (!e.dead) { alive++; if (e.boss) boss = true; }
    const out = g.garrison.units.reduce((a, u) => a + (u.state === 'out' ? 1 : 0), 0);
    const danger = 1 - Math.min(g.castle.hp / g.castle.maxHp, 0.4 + 0.6 * (g.wall.hp / Math.max(1, g.wall.maxHp)));
    const fight = g.phase === 'wave' && !g.over;
    audio.setMood({ phase: fight ? 'wave' : 'build', intensity: fight ? Math.min(1, alive / (7 + g.wave * 0.5) + (boss ? 0.3 : 0) + out * 0.01) : 0, boss: fight && boss, danger: fight ? Math.max(0, danger) : 0, biome: g.biome.id });
    audio.weather(fight && g.hazard.active > 0 ? g.hazard.kind : null);
  }

  chargeAmount() {
    if (!this.charge) return 0;
    const held = (performance.now() - this.charge.t0) / 1000;
    return held < 0.18 ? 0 : Math.min(1, (held - 0.18) / (COMBO.chargeTime * this.game.bonus.chargeTime));
  }

  // ---------------- HUD ----------------
  buildHud() {
    const hud = document.getElementById('hud');
    this.el = {};
    const e = this.el;
    e.wave = h('b'); e.biome = h('span');
    e.castleBar = bar(1, 'moss'); e.wallBar = bar(1, 'gold');
    // Screen readers: the bars are meters with their numbers, the counters are named groups (DEC-072).
    for (const [b, key] of [[e.castleBar, 'sr.keepBar'], [e.wallBar, 'sr.wallBar']]) { b.setAttribute('role', 'meter'); b.setAttribute('aria-label', t(key)); b.setAttribute('aria-valuemin', '0'); b.setAttribute('aria-valuemax', '100'); b.setAttribute('aria-valuenow', '100'); }
    e.gold = h('span'); e.score = h('span'); e.clock = h('span');
    e.speed = h('span', {}, '1×');
    e.speedBtn = h('button', { class: 'btn small', title: `Game speed (${this.k('speed')})`, onclick: () => this.cycleSpeed() }, e.speed, kbd(this.k('speed')));
    hud.replaceChildren(
      h('button', { class: 'btn small ghost', 'aria-label': 'Pause menu', title: `Pause (${this.k('pause')})`, onclick: () => this.pause() }, '❚❚', kbd(this.k('pause'))),
      h('button', { class: 'btn small ghost view-btn', 'aria-label': 'Change view: classic, or 3D at three camera angles', title: 'View (V)', onclick: () => this.cycleView() }, '🌄 3D'),
      e.heroBtn = h('button', { class: 'btn small ghost hero-view-btn', 'aria-label': this.game.cmdr ? 'Wall: your place on the castle wall, in first person' : 'Hero: first-person view from the castle wall', title: this.game.cmdr ? 'Your place on the wall, in first person (Y)' : 'First-person Hero view (Y)', onclick: () => this.toggleHero() }, this.game.cmdr ? '🎖' : '🏹', h('span', { class: 'vw' }, this.game.cmdr ? ' Wall' : ' Hero')),
      h('button', { class: 'btn small ghost rot-btn', 'aria-label': 'Rotate the 3D view left', title: 'Rotate view (← →, middle-drag, or two fingers; ↑ resets)', onclick: () => this.renderer.setYaw?.((this.renderer.yaw || 0) - 0.3, this.game) }, '⟲'),
      h('button', { class: 'btn small ghost rot-btn', 'aria-label': 'Rotate the 3D view right', title: 'Rotate view (← →, middle-drag, or two fingers; ↑ resets)', onclick: () => this.renderer.setYaw?.((this.renderer.yaw || 0) + 0.3, this.game) }, '⟳'),
      e.waveBox = h('div', { class: 'hud-wave', role: 'group', 'aria-label': t('sr.wave', { wave: '', where: '' }) }, e.wave, e.biome),
      h('div', { class: 'hud-bars' }, h('span', {}, 'Keep'), e.castleBar, h('span', {}, 'Wall'), e.wallBar),
      e.goldBox = h('div', { class: 'hud-stat gold', title: 'Gold', role: 'group', 'aria-label': t('sr.gold', { n: 0 }), 'data-tip': t('tip.gold'), tabindex: '0' }, h('span', { 'aria-hidden': 'true' }, '⛁ '), e.gold),
      e.clockBox = h('div', { class: 'hud-stat clock', title: 'Time on the clock', hidden: !this.game.special }, h('span', { class: 'lbl' }, 'TIME'), e.clock),
      h('div', { class: 'hud-stat', title: 'Score' }, h('span', { class: 'lbl' }, 'SCORE'), e.score),
      h('div', { class: 'hud-right' }, this.app.muteButton('ghost'), h('button', { class: 'btn small ghost keys-btn', title: `Controls (${keysLabel(resolveKeymap(this.p.settings.keys).help, ' or ')})`, onclick: () => this.showHelp() }, '⌨ Keys', kbd(this.k('help'))), e.speedBtn),
      // Phones: a fixed-height second line for the next-wave preview, the foes left and any weather, so nothing floats over the map
      // and the bar never changes height.
      e.strip = h('div', { class: 'hud-strip' }, e.left = h('span', { class: 'left' })),
      // A thin strip along the bottom of the bar: how much of the current wave is already beaten.
      e.waveBar = h('div', { class: 'wave-progress', role: 'progressbar', 'aria-label': 'Wave progress', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': '0' }, e.waveFill = h('i'), e.waveCount = h('span', { class: 'wave-count' })),
    );
    e.heroBtn.classList.toggle('on', (this.p.settings.view3d | 0) === TILTS.length);
  }

  // The castle-art buttons for the current loadout (rebuilt when the Quartermaster swaps arts).
  abilButtons() {
    const e = this.el;
    e.abil = {};
    this.el.abilBar?.classList.toggle('many', this.game.loadout.length > 4);
    return this.game.loadout.map((id) => {
      const A = ABILITIES[id], key = this.artKey(id);
      const b = h('button', { class: 'abil', title: `${A.name} (${key}) — ${A.desc}`, 'aria-label': `${A.name} (${key}). ${A.desc}`, onclick: (ev) => { ev.stopPropagation(); this.triggerAbility(id); } },
        h('span', { class: 'ic' }, A.icon), h('span', { class: 'nm' }, A.name), h('span', { class: 'key', 'data-k': key }), h('i', { class: 'cd' }), h('i', { class: 'on' }));
      e.abil[id] = b;
      return b;
    });
  }
  refreshKit() { const e = this.el; e.abilBar.replaceChildren(...this.abilButtons()); e.abilBar.classList.toggle('many', this.game.loadout.length > 4); this.renderPanel(); }

  buildOverlay() {
    const ov = document.getElementById('board-overlay');
    const e = this.el;
    e.next = h('div', { class: 'next-chip' });
    e.ammo = h('div', { class: 'ammo', role: 'img', 'aria-label': 'Ammo' });
    e.combo = h('div', { class: 'combo dead' }, '×1.0');
    e.hazard = h('div', { class: 'hazard-chip', hidden: true });
    const abBar = e.abilBar = h('div', { class: 'abil-bar', role: 'toolbar', 'aria-label': 'Castle abilities' }, this.abilButtons());
    e.heroHud = h('div', { class: 'hero-hud' }, e.ammo, e.combo);
    ov.replaceChildren(e.next, e.heroHud, e.hazard, abBar);
    // On portrait phones the next-wave chip lives in the top bar so it never covers the map (or where enemies enter).
    const mq = window.matchMedia('(orientation: portrait) and (max-width: 700px)');
    const hudEl = document.getElementById('hud'), clockAnchor = e.clockBox.nextSibling;
    // The clock (Sprint, Last Stand, Gauntlet) sits at the head of the status line on portrait phones, where there is room for it.
    const place = () => {
      (mq.matches ? e.strip : ov).append(e.next);
      // Portrait phones: the abilities get their own row between the map and the dock (ammo and combo go up in the status strip), so nothing sits on the castle.
      const row = document.getElementById('toolrow');
      // Ammo and combo ride the empty right end of the wave-progress bar; the abilities fill the whole row.
      if (mq.matches) { row.hidden = false; row.replaceChildren(abBar); e.waveBar.append(e.heroHud);  /* replaceChildren: bars left by earlier runs must not pile up in the row */ } else { row.hidden = true; row.replaceChildren(); ov.append(abBar, e.heroHud); }
      window.dispatchEvent(new Event('resize'));
      if (mq.matches) e.strip.prepend(e.clockBox); else hudEl.insertBefore(e.clockBox, clockAnchor);
    };
    place();
    // Listeners die with this session; otherwise an old run's layout code re-adds its dead ability bar when the phone rotates.
    const sig = { signal: (this.ovAc = new AbortController()).signal };
    mq.addEventListener?.('change', place, sig);
    // Weather notices follow the same rule on every phone (portrait or landscape): the small chip sits in the top bar, never over
    // the battlefield, because that is exactly where foes enter and where a sandstorm banner would hide them.
    const phone = window.matchMedia('(max-width: 700px), (max-height: 520px)');
    const placeHz = () => (mq.matches ? e.strip : phone.matches ? document.getElementById('hud') : ov).append(e.hazard);
    placeHz();
    phone.addEventListener?.('change', placeHz, sig);
    mq.addEventListener?.('change', placeHz, sig);
  }

  buildDock() {
    const dock = document.getElementById('dock');
    const e = this.el;
    e.towerBar = h('div', { class: 'tower-bar', role: 'toolbar', 'aria-label': 'Towers' });
    e.tbtns = {};
    TOWER_ORDER.forEach((id, i) => {
      const def = TOWERS[id];
      const cv = h('canvas');
      drawIcon(cv, 'tower', id, { size: 44 });
      const b = h('button', { class: 'tbtn', 'aria-label': def.name, title: `${def.name} — ${def.desc}${this.game?.seaSiege && navalHullNote(id) ? ' · ' + navalHullNote(id) : ''}`, onclick: () => this.selectBuild(id) },
        h('span', { class: 'k', 'data-k': this.k('tower' + (i + 1)) }), cv, h('span', { class: 'c' }));
      e.tbtns[id] = b;
      e.towerBar.append(b);
    });
    e.war = h('button', { class: 'btn small blue', title: `Repairs & Armory (${this.k('war')})`, onclick: () => this.togglePanel('war') }, '⚒ War Room', kbd(this.k('war')));
    e.garLbl = h('span', {}, '0/4');
    e.gar = h('button', { class: 'btn small blue gar-btn', title: `Garrison: train troops and send them out (${this.k('garrison')})`, onclick: () => this.togglePanel('garrison') }, '⚔', h('span', { class: 'gar-word' }, ' Garrison'), ' ', e.garLbl, kbd(this.k('garrison')));
    e.start = h('button', { class: 'btn gold start-btn', title: `Start the wave (${this.k('startWave')})`, onclick: () => this.startWave() }, h('span', {}, 'Start wave'), h('small', {}), kbd(this.k('startWave')));
    e.auto = h('button', { class: 'btn small auto-btn', 'aria-pressed': String(!!this.p.settings.autoWave), title: `Auto-start: the next wave starts by itself a few seconds after each clear (${this.k('auto')})`, onclick: () => this.toggleAuto(), 'aria-label': 'Auto-start waves' }, '⏩', h('span', { class: 'lbl' }, ' Auto'), kbd(this.k('auto')));
    e.cmd = this.game.cmdr   // Commander Mode: you command; your engineers build (tap for their orders)
      ? h('button', { class: 'cmd-line', type: 'button', hidden: true, title: 'Your engineers build and mend by themselves. Tap to give them orders (O).', onclick: () => this.cmdCtl?.showOrders() }, h('b', {}, '🛠 Engineers'), h('span', {}, 'Reading the first wave…'))
      : h('div', { class: 'cmd-line', role: 'status', hidden: true }, h('b', {}, '🎖 Commander'), h('span', {}, 'Reading the first wave…'));
    dock.replaceChildren(e.towerBar, e.cmd, h('div', { class: 'dock-actions' }, e.gar, e.war, e.auto, e.start));
    // Notices live at the bottom of the screen, above the dock, so they never sit over the top of the map where foes enter.
    const syncToasts = () => {
      const r = dock.getBoundingClientRect(), tr = document.getElementById('toolrow'), trh = tr && !tr.hidden ? tr.getBoundingClientRect().height : 0;
      document.documentElement.style.setProperty('--dock-h', Math.round(r.height + trh) + 'px');
      document.documentElement.style.setProperty('--toast-bottom', (r.top > window.innerHeight / 2 ? window.innerHeight - r.top : 0) + 'px');
    };
    syncToasts();
    this.dockRo?.disconnect();
    if (typeof ResizeObserver !== 'undefined') { this.dockRo = new ResizeObserver(syncToasts); this.dockRo.observe(dock); }
  }

  set(key, val, fn) { if (this.cache[key] !== val) { this.cache[key] = val; fn(val); } }

  updateHud() {
    const g = this.game, e = this.el, c = this.cache;
    this.set('waveName', e.wave.textContent + '|' + e.biome.textContent, () => e.waveBox.setAttribute('aria-label', t('sr.wave', { wave: e.wave.textContent, where: e.biome.textContent })));
    this.set('wave', g.wave + '|' + g.stage + '|' + (g.started ? 1 : 0), (v) => { e.wave.textContent = g.mode === 'sprint' ? `Wave ${Math.min(g.wave, SPRINT.waves)}/${SPRINT.waves}` : g.dominion ? `Wave ${Math.min(g.dominion.waves, g.wave - g.start + 1)}/${g.dominion.waves}` : g.mode === 'gauntlet' ? `Stage ${g.stage} · Wave ${g.wave}` : g.mode === 'endurance' ? (g.started ? 'Threat ' + g.wave : 'Ready') : g.puzzle ? `Wave ${Math.min(g.siegeCfg.waves, g.wave - g.siegeCfg.start + 1)}/${g.siegeCfg.waves}` : g.bossRush ? `Boss ${g.wave / 10}` : 'Wave ' + g.wave; });
    const practice = ['warfront', 'endurance', 'laststand', 'sprint'].includes(g.mode) && String(g.seed).includes(':');   // a weekly mode on any map but the weekly one (see modeSeedFor)
    this.set('biome', (g.march ? g.march.name : g.mode === 'gauntlet' || g.seaSiege ? MAPS[g.mapId].name : g.biome.name) + (g.mode === 'daily' ? ' · Daily' : g.march ? ' · March' : g.special ? ' · ' + MODES[g.mode].name : '') + (practice ? ' · Practice' : ''), (v) => { e.biome.textContent = v; e.biome.classList.toggle('practice-tag', practice); e.biome.title = practice ? 'Not on the weekly board: this is a practice map' : ''; });
    if (g.special) {
      const rep = g.mode === 'endurance' && g.started ? repairIn(g.stats) : -1;   // foes still to defeat before the next free repair
      this.set('clock', Math.floor(g.clock) + '|' + rep, () => { e.clock.textContent = clockText(Math.floor(g.clock)) + (rep >= 0 ? ` · 🔧 ${rep}` : ''); if (rep >= 0) e.clock.title = `${rep} more foes defeated and every building is repaired (a boss does it too)`; });
      const locked = g.locked();
      this.set('lsLock', g.mode + '|' + locked + '|' + g.freeSetup(), () => {
        e.goldBox.hidden = g.free;
        e.towerBar.hidden = locked; e.war.hidden = g.free; e.auto.hidden = g.free;
        e.start.hidden = locked;
        e.abilBar.classList.toggle('setup', g.freeSetup());   // phones hide the (unusable) arts while you place towers
        if (g.mode === 'laststand' && this.panelMode && (locked || this.panelMode === 'war')) this.softRenderPanel();
      });
    }
    this.set('castle', Math.ceil(g.castle.hp) + '/' + g.castle.maxHp, () => {
      const f = Math.max(0, g.castle.hp / g.castle.maxHp);
      e.castleBar.firstChild.style.width = (100 * f) + '%'; e.castleBar.title = `Keep ${Math.ceil(g.castle.hp)} / ${Math.round(g.castle.maxHp)}`;
      e.castleBar.setAttribute('aria-valuenow', String(Math.round(f * 100))); e.castleBar.setAttribute('aria-valuetext', t('sr.hpOf', { n: Math.ceil(g.castle.hp), max: Math.round(g.castle.maxHp) }));
      const step = castleStep(this.castleSeen ?? 1, f); this.castleSeen = f;   // 75, 50 and 25 percent are read out (DEC-073)
      if (step) this.sr.say(castleLine(step), 1);
    });
    this.set('wall', Math.ceil(g.wall.hp) + '/' + g.wall.maxHp, () => {
      e.wallBar.firstChild.style.width = (100 * g.wall.hp / g.wall.maxHp) + '%'; e.wallBar.title = `Wall ${Math.ceil(g.wall.hp)} / ${Math.round(g.wall.maxHp)}`;
      e.wallBar.setAttribute('aria-valuenow', String(Math.round(100 * Math.max(0, g.wall.hp / g.wall.maxHp)))); e.wallBar.setAttribute('aria-valuetext', t('sr.hpOf', { n: Math.ceil(g.wall.hp), max: Math.round(g.wall.maxHp) }));
    });
    this.set('gold', g.puzzle ? 'p' + g.points : Math.floor(g.gold), (v) => {
      if (g.puzzle) { e.goldBox.firstChild.textContent = '✦ '; e.goldBox.title = 'Supply points left'; e.gold.textContent = `${g.points}/${g.siegeCfg.points} pts`; this.refreshAfford(); return; }
      // The purse gives a little hop when gold comes in (at most a few times a second, so a stream of kills stays calm).
      if (v > (this.goldSeen ?? v) && performance.now() - (this.goldHop || 0) > 280) { this.goldHop = performance.now(); e.goldBox.classList.remove('hop'); void e.goldBox.offsetWidth; e.goldBox.classList.add('hop'); }
      this.goldSeen = v;
      e.gold.textContent = fmt(v); e.goldBox.setAttribute('aria-label', t('sr.gold', { n: fmt(v) })); this.refreshAfford();
    });
    this.set('score', g.score, (v) => { e.score.textContent = fmt(v); });
    this.set('speed', this.speed, (v) => { e.speed.textContent = v + '×'; });
    // Start button
    const label = g.phase === 'build' ? (g.boonOffer ? 'Choose a boon' : g.draft?.offer ? 'Draft a tower' : g.freeSetup() && !g.started ? (g.mode === 'endurance' ? 'Begin Endurance' : 'Begin Last Stand') : 'Start wave') : `Wave ${g.wave}`;
    const sub = g.phase === 'build'
      ? (Number.isFinite(g.buildTimer) ? (g.free ? `${Math.ceil(g.buildTimer)}s` : `${Math.ceil(g.buildTimer)}s · +${fmt(this.earlyBonus())} early`) : g.freeSetup() ? `${g.towers.length} towers · ${g.troopSlotsUsed()} troops` : 'Ready')
      : `${g.enemies.length + g.spawnQueue.length} left`;
    this.set('startLabel', label + '|' + sub + '|' + g.phase, () => {
      e.start.querySelector('span').textContent = label; e.start.querySelector('small').textContent = sub;
      e.start.disabled = g.phase !== 'build' || (!!g.boonOffer && false);
    });
    const foes = g.phase === 'wave' ? g.enemies.length + g.spawnQueue.length : -1;
    this.set('left', foes, (v) => { e.waveCount.textContent = v < 0 ? '' : `⚔ ${v}`; e.strip.classList.toggle('wave', v >= 0); });
    this.set('phase', g.phase, () => { e.war.disabled = false; this.renderNext(); if (this.panelMode) this.softRenderPanel(); });
    // Wave progress: foes beaten out of every foe in the wave (hidden between waves and in Endurance, which has no waves).
    const wp = g.waveProgress();
    this.set('wprog', wp === null ? 'off' : Math.round(wp * 100) + (g.plan?.boss ? 'b' : ''), () => {
      e.waveBar.classList.toggle('on', wp !== null);
      e.waveBar.classList.toggle('boss', !!g.plan?.boss);
      if (wp !== null) { e.waveFill.style.width = (wp * 100) + '%'; e.waveBar.setAttribute('aria-valuenow', String(Math.round(wp * 100))); }
    });
    // Ammo
    const W = g.weaponStats();
    const reloadFrac = g.weapon.reloadT > 0 ? 1 - g.weapon.reloadT / W.reload : 0;
    this.set('ammo', g.weapon.ammo + '|' + W.ammo + '|' + Math.round(reloadFrac * 8), () => {
      e.ammo.setAttribute('aria-label', `Ammo: ${g.weapon.ammo} of ${W.ammo}`);
      e.ammo.replaceChildren(...Array.from({ length: W.ammo }, (_, i) => {
        if (i < g.weapon.ammo) return h('i');
        if (i === g.weapon.ammo) { const el = h('i', { class: 'loading' }); el.style.setProperty('--p', Math.round(reloadFrac * 100) + '%'); return el; }
        return h('i', { class: 'off' });
      }));
    });
    this.set('combo', g.combo, (v) => {
      e.combo.textContent = '×' + g.comboMult().toFixed(1) + (v ? ` · ${v} hits` : '');
      e.combo.classList.toggle('dead', v === 0);
      if (v) { e.combo.classList.remove('pop'); void e.combo.offsetWidth; e.combo.classList.add('pop'); }
    });
    for (const [id, b] of Object.entries(e.abil)) {
      const a = g.abilities[id], A = ABILITIES[id];
      const frac = a.cd > 0 ? a.cd / (a.max || A.cd) : 0;
      const act = g.abilityActive(id);
      const st = (g.phase === 'wave' ? (frac ? 'cd' : 'ready') : 'idle') + (this.aiming === id ? '-aim' : '');
      this.set('ab_' + id, st + '|' + Math.round(frac * 40) + '|' + Math.round(act * 20), () => {
        b.classList.toggle('active', act > 0);
        b.querySelector('.on').style.width = (act * 100) + '%';
        b.classList.toggle('ready', st.startsWith('ready'));
        b.classList.toggle('aiming', this.aiming === id);
        b.classList.toggle('idle', g.phase !== 'wave');
        b.querySelector('.cd').style.height = (frac * 100) + '%';
        b.disabled = g.phase !== 'wave';
      });
    }
    const hz = g.hazard.active > 0 && g.phase === 'wave' ? g.hazard.kind : '';
    const hl = hz ? Math.ceil(g.hazard.active) : 0;
    const bc = !hz && g.decBiome ? this.biomeChip(g) : null;   // v1.70.6 (B07): a December field's own status rides the weather chip's place
    if (bc) {
      this.set('hazard', 'b|' + bc.key, () => {
        e.hazard.hidden = false; e.hazard.className = 'hazard-chip biome ' + bc.cls; e.hazard.title = bc.title;
        e.hazard.replaceChildren(h('b', {}, bc.text), h('small', {}, bc.small));
      });
    } else this.set('hazard', hz + '|' + hl, () => {
      e.hazard.hidden = !hz;
      const W = hz && WEATHER.text[hz];
      e.hazard.className = 'hazard-chip ' + hz;
      e.hazard.title = W ? `${W[0]}: ${W[1]}` : '';
      e.hazard.replaceChildren(...(W ? [h('b', {}, `${WEATHER_ICON[hz]} `, h('span', { class: 'hz-name' }, `${W[0]} · `), `${hl}s`), h('span', { class: 'hz-fx' }, ...WEATHER_FX[hz].map(([ic, dir, good]) => h('span', { class: 'fx ' + (good ? 'good' : 'bad') }, ic, h('i', {}, dir > 0 ? '▲' : '▼')))), h('small', {}, W[1])] : []));
    });
    {
      const G = g.garrison, used = g.troopSlotsUsed(), max = g.troopSlotsMax();
      const idle = !G.units.length && !G.queue.length && g.canTrain('footman') && !this.p.seenGarrison;
      this.set('gar', used + '/' + max + '|' + Math.floor(G.valor) + '|' + (G.muster >= g.musterNeed() ? 1 : 0) + '|' + (idle ? 1 : 0), () => {
        e.garLbl.textContent = `${used}/${max}` + (G.valor >= 1 ? ` · ⚜${Math.floor(G.valor)}` : '');
        e.gar.classList.toggle('pulse', idle);
        e.gar.classList.toggle('full', G.muster >= g.musterNeed());
      });
    }
    // Never rebuild the panel while a button in it is being pressed or hovered mid-click: the click would be lost.
    // :active is unreliable on touch screens, so a finger-down flag (set in bindInput) is what really guards it.
    const panelEl = document.getElementById('panel');
    const panelBusy = !panelEl.hidden && (performance.now() < (this.panelPressUntil || 0) || panelEl.matches(':active'));
    if (this.panelMode && !panelBusy && performance.now() - (c.panelT || 0) > 250) {
      const key = [Math.floor(g.gold), g.phase, this.selected?.tier, this.selected?.mastery, Math.round(this.selected?.hp || 0), Math.round(g.wall.hp), Math.round(g.castle.hp), this.selected?.kills, g.repairKits, this.panelMode === 'garrison' ? this.garSig() : ''].join('|');
      c.panelT = performance.now();
      this.set('panelKey', key, () => this.renderPanel());
    }
  }

  // Exactly what calling the wave now would pay, Keep upgrades and Gold Rush included.
  earlyBonus() {
    const g = this.game;
    return Math.round(g.earlyCallValue() * g.goldMult());
  }

  refreshAfford() {
    const g = this.game;
    for (const [id, b] of Object.entries(this.el.tbtns)) {
      const unlocked = g.isTowerUnlocked(id);
      const known = !g.bonus.unlockedTowers || g.bonus.unlockedTowers.has(id);
      const cost = g.buildCost(id);
      b.classList.toggle('locked', !unlocked);
      b.classList.toggle('poor', unlocked && (g.drafting ? !(g.draft.hand[id] > 0) : g.puzzle ? g.points < g.siegeCost(id) : g.gold < cost));
      b.classList.toggle('sel', this.placing === id);
      b.classList.toggle('priced', unlocked && known && !g.drafting && !g.puzzle && !g.freeSetup() && !g.special);   // a coin beside the price
      const c = b.querySelector('.c');
      const cap = g.towerCap(id), full = unlocked && g.towerCapReached(id);
      b.classList.toggle('capped', full);
      c.textContent = g.drafting ? (unlocked ? `🂠 ${g.draft.hand[id] || 0}` : `Wave ${TOWERS[id].unlockWave}`) : g.puzzle ? `${g.siegeCost(id)} pt${g.siegeCost(id) === 1 ? '' : 's'}` : !known ? '🔒 Keep' : !unlocked ? `Wave ${TOWERS[id].unlockWave}` : Number.isFinite(cap) ? (g.freeSetup() || g.special ? `${g.towersOf(id)}/${cap}` : `${fmt(cost)} · ${g.towersOf(id)}/${cap}`) : g.freeSetup() ? 'Free' : fmt(cost);
      b.setAttribute('aria-label', `${TOWERS[id].name} (${b.querySelector('.k')?.dataset.k || ''}), ${c.textContent}`);   // the name holds every word you can see (WCAG 2.5.3)
      if (Number.isFinite(cap)) b.title = `${TOWERS[id].name} — ${TOWERS[id].desc} (${g.towersOf(id)} of ${cap} allowed in this mode)`;
      b.hidden = !known || (g.puzzle && !unlocked) || g.auto;   // towers you have not bought in The Keep stay out of the bar: less to look at
      if (unlocked && known && !g.special && !b.dataset.seen && g.wave === TOWERS[id].unlockWave && g.wave > 1) { b.classList.add('new'); b.dataset.seen = '1'; }
      if (g.wave > TOWERS[id].unlockWave + 2) b.classList.remove('new');
    }
    // Only tease the next two towers still waiting on a wave; the rest appear when they get close.
    const waiting = Object.keys(this.el.tbtns).filter((id) => !this.el.tbtns[id].hidden && !g.isTowerUnlocked(id)).sort((a, b) => TOWERS[a].unlockWave - TOWERS[b].unlockWave);
    waiting.slice(2).forEach((id) => { this.el.tbtns[id].hidden = true; });
    if (this.el.cmd) this.el.cmd.hidden = !g.auto;
  }

  // The line a December field keeps in the weather chip's place: what its rule is doing right now.
  biomeChip(g) {
    const B = DEC_BIOMES[g.decBiome];
    if (!B) return null;
    if (g.decBiome === 'sunken') {
      const st = g.flood(), names = floodLine(g.map, st, 'now');
      const ids = st.ids.map((id) => (id.startsWith('road') ? t('biome.road', { n: Number(id.slice(4)) + 1 }) : t('biome.flight', { n: Number(id.slice(6)) + 1 })));
      if (st.flooded.length) return { key: 'f|' + st.ids + '|' + st.warn, cls: st.warn ? 'flood warn' : 'flood', text: `≈ ${t('biome.flooded', { what: ids.join(' + ') })}`, small: st.warn ? t('biome.movesNext') : t('biome.leftWaves', { n: st.left }), title: names };
      return { key: 'd|' + st.left, cls: st.warn ? 'flood warn' : 'flood dry', text: st.warn ? `≈ ${t('biome.floodNext')}` : `${B.icon} ${t('biome.dry')}`, small: st.warn ? t('biome.floodNextSmall') : t('biome.floodIn', { n: st.left }), title: B.rule };
    }
    if (g.decBiome === 'foundry') return g.wave >= FOUNDRY.from ? { key: 'p|' + g.wave, cls: 'foundry', text: `${B.icon} ${t('biome.plated', { pct: Math.round(FOUNDRY.shield * 100) })}`, small: t('biome.platedSmall'), title: B.rule } : null;
    if (g.decBiome === 'sky') {
      const gl = g.phase === 'wave' && g.wave >= SKY.gustFrom ? Math.max(0, Math.ceil(g.sky.next - g.waveClock)) : -1;
      return { key: 's|' + gl, cls: 'sky' + (g.sky.warned ? ' warn' : ''), text: gl >= 0 ? `${B.icon} ${t('biome.gustIn', { n: gl })}` : `${B.icon} ${B.name}`, small: t('biome.skySmall'), title: B.rule };
    }
    return null;
  }
  // Chips for the next-wave panel, for the field's own rule.
  biomeNext(g, plan) {
    if (!g.decBiome) return [];
    const B = DEC_BIOMES[g.decBiome], out = [];
    if (g.decBiome === 'sunken') {
      const st = g.flood();
      if (st.warn && st.next.length) out.push(h('span', { class: 'warn flood-warn', title: floodLine(g.map, st, 'next') }, `≈ ${t('biome.floodNext')}`));
      else if (st.flooded.length) out.push(h('span', { class: 'threat flood', title: floodLine(g.map, st, 'now') }, `≈ ${t('biome.floodedNow')}`));
    } else if (g.decBiome === 'foundry' && g.wave >= FOUNDRY.from) out.push(h('span', { class: 'threat plated', title: B.rule }, `⚙ ${t('biome.plated', { pct: Math.round(FOUNDRY.shield * 100) })}`));
    else if (g.decBiome === 'sky') out.push(h('span', { class: 'threat sky', title: B.rule }, `☁ ${t('biome.flyersLead')}`));
    return out;
  }

  // The field's own events: the flood moving, the gusts, and one line about its rule the first time you meet it.
  wireBiome(g) {
    if (!g.decBiome) return;
    const B = DEC_BIOMES[g.decBiome], fx = this.fx;
    const later = (fn, ms) => setTimeout(() => this.alive && fn(), ms);
    if (!this.opts.save && !this.opts.tutorial) later(() => toast(`${B.icon} ${B.name}: ${B.rule}`, { key: 'biome-' + B.id, ms: 5200 }), 2600);
    if (g.decBiome === 'sunken') {
      // a run resumed in the middle of a flood says where the water stands
      if (this.opts.save && g.flood().flooded.length) later(() => this.sr.say(floodLine(g.map, g.flood(), 'now'), 1), 1500);
      g.on('floodWarn', ({ line }) => { later(() => this.banner(`🌊 ${t('biome.risingT')}`, t('biome.risingS'), 'warn', 2600), 1800); this.sr.say(line, 1); audio.play('weatherWarn'); this.renderNext(); });
      g.on('floodShift', ({ line }) => { later(() => this.banner(`≈ ${t('biome.shiftT')}`, t('biome.shiftS'), 'warn', 2600), 1800); this.sr.say(line, 1); audio.play('weatherWarn'); this.renderNext(); });
    }
    if (g.decBiome === 'sky') {
      g.on('gustWarn', () => { this.sr.say(t('biome.gustWarn'), 1); });
      g.on('gust', ({ n }) => {
        if (!n) return;
        toast(`☁ ${t('biome.gustToast')}`, { key: 'gust', ms: 1600 });
        for (const e of g.enemies) if (!e.dead && e.air && !e.boss && e.gustT > 0 && !motionReduced(this.p.settings)) fx.burst(e.x, e.y, 3, { color: ['#ffffff', '#cfe8f7'], speed: 2.2, life: 0.4, gravity: 0, size: 0.06, shape: 'circle' });
      });
    }
  }

  renderNext() {
    const g = this.game, e = this.el;
    if (g.phase !== 'build') { e.next.hidden = true; return; }
    e.next.hidden = false;
    const plan = g.nextPlan;
    const items = previewTypes(plan);
    const kids = [h('span', { class: 'lbl' }, g.mode === 'endurance' ? 'First foes' : `Next · wave ${g.wave}`)];
    if (this.best0 >= 5 && !this.recordShown) kids.push(h('span', { class: 'best-chip', title: `Your best on ${MAPS[g.mapId].name}` }, `🏆 ${this.best0}`));
    let air = false;
    for (const it of items.slice(0, 7)) {
      const boss = it.key.startsWith('boss:');
      const def = boss ? BOSSES.find((b) => b.id === it.key.slice(5)) : ENEMIES[it.key];
      if (def.air) air = true;
      const cv = h('canvas');
      drawIcon(cv, 'enemy', boss ? it.key : it.key, { def, size: 26, gear: plan.gear });
      const info = boss ? BOSS_DESC[it.key.slice(5)] : def.desc;
      kids.push(h('button', { class: 'ico', title: `${def.name}: ${info || ''}`, 'aria-label': `${def.name}${boss ? '' : ' ×' + it.count}. ${info || ''}`, onclick: () => toast(h('div', { class: 'foe-intro' }, (() => { const c = h('canvas'); drawIcon(c, 'enemy', it.key, { def, size: 36, gear: plan.gear }); return c; })(), h('div', {}, h('b', {}, def.name), h('div', { class: 'muted' }, info || ''))), { ms: 4500, key: 'foeinfo' }) }, cv, boss ? '' : '×' + it.count));
    }
    if (plan.boss) kids.push(h('span', { class: 'warn' }, 'BOSS'));
    kids.push(...this.biomeNext(g, plan));   // v1.70.6 (B07)
    if (g.living && isChampionWave(g.wave, g.fury)) kids.push(h('span', { class: 'warn champ', title: `One of ${g.warlord.name}'s Champions marches in this wave: far tougher than its kind, with a big bounty.` }, '🏆 Champion'));
    if (g.edict && g.edict.wave === g.wave) kids.push(h('span', { class: 'threat edict', title: 'The terms you accepted at the gate apply to this wave.' }, g.edict.text));
    if (g.encounter) kids.push(h('button', { class: 'threat offer', title: 'Someone is waiting at the gate', onclick: () => this.showEncounter(true) }, `${ENCOUNTERS[g.encounter.id].icon} Offer at the gate`));
    if (plan.threat) {
      const T = THREATS[plan.threat];
      kids.splice(1, 0, h('span', { class: 'threat', title: T.tip }, `${T.icon} ${T.name}`));
      if (hintOn(this.p.settings)) kids.push(h('span', { class: 'tip' }, T.tip));   // Hints: All (DEC-091)
    }
    const goal = firstRunGoal(this.p?.stats?.runs || 0, g);
    if (goal) kids.splice(1, 0, h('span', { class: 'threat goal' + (goal.done ? ' done' : ''), title: 'A first goal while you learn the game' }, `${goal.done ? '✓' : '🎯'} ${goal.text}`));
    const prof = planProfile(plan);
    if (!plan.boss && prof.armourShare >= RECAP.armourShare) kids.push(h('span', { class: 'warn', title: `About ${Math.round(prof.armourShare * 100)}% of this wave is heavily armoured. Cannons, Mages, Ballistas and Artillery cut through it; arrows barely scratch it.` }, 'Armoured wave'));
    if (g.seaSiege && !plan.boss) { const fl = fleetForecast(g.wave, prof.total - prof.air); if (fl.line) kids.push(h('span', { class: 'warn fleet', title: fl.line + ' Sink them at sea: the crew drowns with the ship.' }, '⚓ ' + fl.line.replace('Fleet: about ', ''))); }
    if (air) {
      const aa = g.towers.filter((t) => TOWERS[t.type].targets?.includes('a') && !t.ruined).length;
      if (aa < 3) kids.push(h('span', { class: 'warn', title: 'Flyers ignore the road and your wall. Archers, Mages, Flak, Tesla, Frost and the Obelisk can hit them.' }, 'Flyers! Need anti-air'));
    }
    if (g.wave > 1 || g.phase === 'build') {
      const strip = waveStrip(g).slice(1);
      if (strip.length) kids.push(h('span', { class: 'wave-strip', role: 'img', 'aria-label': 'Coming waves: ' + strip.map((x) => `${x.wave} ${KIND_WORD[x.kind]}${x.flood ? ', ' + t('biome.stripFlood') : ''}`).join(', ') },
        strip.map((x) => h('i', { class: 'ws ' + x.kind + (x.flood ? ' flood' : ''), title: `Wave ${x.wave}: ${KIND_WORD[x.kind]}${x.threat ? ' · ' + THREATS[x.threat].name : ''}${x.flood ? ' · ' + t('biome.stripFlood') : ''}` }, (x.flood ? '≈' : '') + String(x.wave)))));
    }
    e.next.replaceChildren(...kids);
  }

  // ---------------- the record chase ----------------
  // Clearing the wave that ties this map's best gets a nudge; clearing past it gets a celebration (once a run).
  recordCheck(wave) {
    const best = this.best0, g = this.game;
    if (!best || best < 5 || this.recordShown) return;
    if (wave === best) {
      setTimeout(() => this.alive && toast(`🏆 You matched your best on ${MAPS[g.mapId].name}. One more wave sets a new record!`, { key: 'recordnear', ms: 3200 }), 1700);
      return;
    }
    if (wave <= best) return;
    this.recordShown = true;
    setTimeout(() => {
      if (!this.alive) return;
      this.banner('New record!', `Wave ${wave} on ${MAPS[g.mapId].name} · your best was ${best}`, 'record', 2800);
      audio.play('achievement'); buzz('record');
      const c = g.map.castle, colors = ['#f2b33d', '#ffffff', '#5aa7ff', '#d9473b', '#7fb24a'];
      for (let i = 0; i < 4; i++) setTimeout(() => this.alive && this.fx.burst(c.x + (Math.random() - 0.5) * 6, c.y - 2 - Math.random() * 3, 26, { color: colors, speed: 4.5, life: 1.3, size: 0.09, gravity: 3, shape: 'star' }), i * 260);
      this.fx.shake(0.15, 0.4);
    }, 1700);
  }

  // ---------------- banners ----------------
  banner(title, sub = '', cls = '', ms = 1600) {
    const root = document.getElementById('wave-banner');
    const el = h('div', { class: 'pennant ' + cls }, h('div', { class: 't' }, title), sub ? h('div', { class: 's' }, sub) : null);
    root.replaceChildren(el);
    clearTimeout(this.bannerT);
    this.bannerT = setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 420); }, ms);
  }

  // At the start of a run: say which permanent blessings (Keep, Dynasty, Realm gifts) are helping, so they are never invisible.
  announceBlessings() {
    if (this.game.over) return;
    const wl = this.game.warlord;
    if (wl && this.game.wave <= this.game.start && !this.game.started) setTimeout(() => this.alive && !this.game.over && toast(`${wl.icon} ${wl.name} leads the horde${this.game.fury > 1 ? ' at full fury' : ' this week'}: ${wl.twistText} Their Champions march from wave 12.`, { key: 'warlord', ms: 5200 }), 4200);
    const rows = blessingRows(this.game.bonus);
    if (!rows.length) return;
    const first = rows.slice(0, 2).map((r) => r.text).join(' · ');
    toast(`🎁 Blessings: ${first}${rows.length > 2 ? ` +${rows.length - 2} more in the War Room` : ''}`, { key: 'blessings', ms: 3600 });
  }

  pop(text) {
    const root = document.getElementById('board-overlay');
    const el = h('div', { class: 'streak-pop' }, text);
    root.appendChild(el);
    setTimeout(() => el.remove(), 1300);
  }

  collectLoot(l, mult) {
    const g = this.game, v = Math.round(l.value * mult * (1 + g.bonus.lootBonus));
    g.gold += v; g.stats.goldEarned += v; g.stats.peakGold = Math.max(g.stats.peakGold, g.gold); if (l.kind === 'gem') g.stats.gems = (g.stats.gems || 0) + 1;
    this.fx.text(l.x, l.y - 0.4, '+' + v, { color: l.kind === 'gem' ? '#7fe9ff' : '#f2b33d', size: 0.3, bold: mult > 1 });
    if (mult > 1) audio.play('coin');
    this.refreshAfford?.();
  }

  // Impact particles where a shot lands (v1.70.4, DEC-265/266): sparks, embers, motes, shards or drops by damage type.
  // The 2D view uses the pooled 2D particles; the 3D view its own instanced pools, on Full only (caps.decExtras).
  // Presentation only: it reads the event, never the game, and draws nothing from the simulation's random stream.
  impactFx({ x, y, kind, splash, type, tower, poison, crit }) {
    if (kind === 'hero' || kind === 'heroBlast' || kind === 'earrow' || kind === 'jav') return;
    const k = kind === 'meteor' ? 'fire' : impactKind({ type, tower, poison }), power = (crit ? 1.5 : 1) * (splash ? 1.25 : 1);
    const fx3 = this.renderer.fx3;
    if (fx3) { if (this.renderer.caps.decExtras) fx3.impact(x, y, k, power); return; }
    this.fx.impact(x, y - (splash ? 0 : 0.15), k, power);
    if (splash && (kind === 'ball' || kind === 'boulder' || kind === 'meteor') && !this.game.map.isSea?.(Math.floor(x), Math.floor(y))) this.fx.scorch(x, y, splash);
  }

  // ---------------- engine events ----------------
  wire() {
    const g = this.game, fx = this.fx, s = this.p.settings;
    const dmgMode = s.dmgNumbers;
    wireWarrior(this);   // Warrior mode's swings, slams and level-ups (does nothing in other modes)
    g.on('shoot', ({ tower, kind }) => {
      if (kind === 'ball' || kind === 'boulder') this.renderer.fx3?.muzzle(tower, kind);
      if (!this.renderer.fx3) fx.muzzle(tower.cx, tower.cy - 0.45, tower.aim ?? -Math.PI / 2, tower.type);   // DEC-279: a gun's flash in 2D (Gatling, Cannon, Artillery)
      if (kind === 'arrow' || kind === 'flak') audio.play('arrow');
      else if (kind === 'ball' || kind === 'boulder') { audio.play('cannon'); fx.burst(tower.cx, tower.cy - 0.35, 4, { color: ['#d9d9d9', '#aaa'], speed: 1, life: 0.4, gravity: -1, size: 0.08 }); }
      else if (kind === 'orb') audio.play('orb');
      else if (kind === 'bolt') audio.play('bolt');
      else if (kind === 'zap') audio.play('zap');
    });
    g.on('impact', (ev) => {
      const { x, y, kind, splash } = ev;
      if (kind === 'meteor') this.renderer.weather?.meteorStreak(x, y);
      this.impactFx(ev);
      const wet = g.map.isSea?.(Math.floor(x), Math.floor(y));   // a shot into the sea throws up spray instead of earth
      if (wet && (kind === 'ball' || kind === 'boulder' || kind === 'meteor' || (kind === 'hero' && splash))) { this.renderer.fx3?.splash(x, y, splash || 0.6); fx.burst(x, y, 10, { color: ['#ffffff', '#bfe6f5', '#7cc4f0'], speed: 2.2, life: 0.55, size: 0.08, gravity: 4, lift: 2 }); fx.ring(x, y, (splash || 0.6) * 0.8, 'rgba(255,255,255,0.8)', 0.6, 0.06); }
      else if ((kind === 'ball' || kind === 'boulder' || kind === 'meteor' || (kind === 'hero' && splash)) && this.renderer.fx3) this.renderer.fx3.boom(x, y, splash || 0.6, kind);
      if (kind === 'ball' || kind === 'boulder' || kind === 'meteor' || kind === 'heroBlast' || kind === 'hero') {
        audio.play('boom'); if (kind === 'meteor') audio.play('whistle');
        fx.flash(x, y, splash || 0.6, kind === 'meteor' ? '#ff7a3d' : '#ffe2a8');
        fx.burst(x, y, kind === 'meteor' ? 18 : 10, { color: ['#ffb347', '#ffdf8a', '#8a8a8a'], speed: 3, life: 0.5, size: 0.09, gravity: 3 });
        if (kind === 'boulder' || kind === 'meteor') fx.shake(0.12, 0.2);
      } else if (kind === 'flak') fx.burst(x, y, 5, { color: ['#ffb347', '#fff'], speed: 2, life: 0.3, size: 0.06, gravity: 0 });
      else if (kind === 'orb') fx.burst(x, y, 5, { color: ['#c79bff', '#fff'], speed: 1.6, life: 0.35, size: 0.06, gravity: 0 });
    });
    g.on('zap', ({ points, color }) => { fx.zap(points, color); const e = points[points.length - 1]; if (e) this.impactFx({ x: e.x, y: e.y, kind: 'zap', type: 'storm' }); });
    g.on('nova', ({ x, y, r }) => { fx.ring(x, y, r, '#c79bff', 0.45, 0.12); fx.ring(x, y, r * 0.5, '#f0d8ff', 0.35, 0.08); audio.play('orb'); });
    g.on('dispel', ({ enemy }) => { if (once('dspl', 700)) fx.text(enemy.x, enemy.y - 0.7, 'Dispelled!', { color: '#d9b8ff', size: 0.24 }); });
    // v1.39 foes and weapons
    const once = (key, gap = 1500) => { const now = performance.now(); if (now - (this['_t' + key] || 0) < gap) return false; this['_t' + key] = now; return true; };
    g.on('reflect', ({ enemy, tower }) => { fx.zap([{ x: enemy.x, y: enemy.y - 0.3 }, { x: tower.cx, y: tower.cy - 0.5 }], '#bff4ff'); if (once('refl', 800)) fx.text(tower.cx, tower.cy - 0.9, 'Reflected!', { color: '#bff4ff', size: 0.26 }); audio.play('zap'); });
    g.on('frostBreath', ({ x, y, r }) => { fx.ring(x, y, r, 'rgba(190,235,255,0.9)', 0.7, 0.12); this.renderer.fx3?.frostBreath(x, y, r); audio.play('frost'); });
    g.on('barricade', ({ enemy }) => { fx.burst(enemy.x, enemy.y, 8, { color: ['#8a6a3a', '#6a4a2a'], speed: 1.4, life: 0.5, gravity: 3, size: 0.07 }); if (once('barr', 4000)) fx.text(enemy.x, enemy.y - 0.7, 'Barricade!', { color: '#ffd666', size: 0.26 }); });
    g.on('grounded', ({ enemy }) => { if (once('grnd', 700)) fx.text(enemy.x, enemy.y - 0.7, 'Grounded!', { color: '#ffd666', size: 0.26 }); this.renderer.fx3?.dust(enemy.x, enemy.y, '#c8c0b0'); });
    g.on('bellToll', (o) => { audio.play('boom'); fx.shake(0.14, 0.25); this.renderer.fx3?.bell(o); for (let d = 1; d <= o.range; d += 1.5) fx.ring(o.ox + Math.cos(o.ang) * d, o.oy + Math.sin(o.ang) * d, 0.3 + d * Math.tan(o.arc), 'rgba(200,215,255,0.7)', 0.4, 0.06); });
    g.on('breakFree', ({ enemy }) => { const now = performance.now(); if (now - (this._bfT || 0) > 900) { this._bfT = now; fx.text(enemy.x, enemy.y - 0.6, 'Breaks free!', { color: '#ffb3a8', size: 0.24, life: 0.9 }); } });
    g.on('pulse', ({ x, y, r, tower }) => {
      if (tower && tower.type === 'voidwell') { fx.ring(x, y, r, '#c9a8ff', 0.5, 0.12); fx.ring(x, y, r * 0.5, '#7a4fd0', 0.4, 0.1); audio.play('orb'); } else { fx.ring(x, y, r, '#bfefff', 0.5, 0.1); audio.play('frost'); for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2 + fx.clock; this.impactFx({ x: x + Math.cos(a) * r * 0.6, y: y + Math.sin(a) * r * 0.45, kind: 'pulse', tower: 'frost' }); } }   // frost shards round the pulse (DEC-265)
    });
    g.on('hit', ({ enemy, dmg, crit, hero, headshot, type }) => {
      if (hero) this.heroCtl?.hit(crit || headshot);
      if (headshot) { fx.text(enemy.x, enemy.y - 0.9, 'HEADSHOT', { color: '#f2b33d', size: 0.3, bold: true }); audio.play('headshot'); this.hitStop = 0.05; }
      const show = dmgMode === 'all' || (dmgMode === 'hero' && (hero || crit) && !(g.champ && !crit));   // a Warrior lands many blows: only its crits get numbers
      if (show) {
        // Colourblind palettes: the number's colour comes from the palette and a glyph says its damage type (✦ magic, ▲ fire, ● poison).
        const P = this.renderer.pal, kind = dmgKind(type), z = DMG_SIZE[s.dmgSize] || 1;
        const col = crit ? P.dmg.crit : hero ? P.dmg.hero : P.cb ? P.dmg[kind] : P.dmg.physical;
        const glyph = P.cb && DMG_STYLE[kind].glyph ? DMG_STYLE[kind].glyph + ' ' : '';
        fx.text(enemy.x + (Math.random() - 0.5) * 0.3, enemy.y - 0.5, glyph + fmt(dmg) + (crit ? '!' : ''), { color: col, size: (crit ? 0.46 : 0.28) * z, bold: crit, life: crit ? 1.1 : undefined });
      }
      if (hero) { audio.play('heroHit', { combo: g.combo }); fx.burst(enemy.x, enemy.y - 0.3, 4, { color: ['#fff', '#f2b33d'], speed: 2, life: 0.25, size: 0.05, gravity: 0 }); }
      if (enemy.armor >= 20 && once('clang', 120)) this.renderer.fx3?.clang(enemy.x, enemy.y, enemy.air ? 0.75 : 0.35);   // sparks off plate
      else if (enemy.naval && once('hull', 150)) { this.renderer.fx3?.dust(enemy.x, enemy.y, '#8a6a44', false); fx.burst(enemy.x, enemy.y - 0.2, 4, { color: ['#8a6a44', '#c9a27a'], speed: 1.6, life: 0.45, size: 0.06, gravity: 4 }); }   // splinters off a hull
    });
    // ---- Sea Siege: the fleet ----
    g.on('shipSpawn', ({ enemy }) => { if (enemy.def.naval.bombard && once('carrack', 6000)) toast(`⚓ ${enemy.def.name} sighted — it will anchor and shell your towers`); else if (enemy.def.naval.shoots && once('galley', 9000)) toast(`🔥 ${enemy.def.name} sighted — it looses fire arrows as it rows past`); });
    g.on('shipLands', ({ enemy, n }) => { fx.text(enemy.x, enemy.y - 0.8, `⚓ ${n} ashore!`, { color: '#ffb3a8', size: 0.26, bold: true, life: 1.2 }); fx.ring(enemy.x, enemy.y, 0.9, 'rgba(255,255,255,0.8)', 0.6, 0.06); this.renderer.fx3?.splash(enemy.x, enemy.y, 0.5); });
    g.on('wadeAshore', ({ enemy }) => { if (Math.random() < 0.5) fx.burst(enemy.x, enemy.y, 4, { color: ['#ffffff', '#bfe6f5'], speed: 1.2, life: 0.4, size: 0.06, gravity: 4, lift: 1 }); });
    g.on('shipAnchors', ({ enemy }) => { fx.text(enemy.x, enemy.y - 1, 'Anchored!', { color: '#ffd666', size: 0.26, bold: true }); audio.play('clangHit'); });
    g.on('broadside', ({ enemy }) => { audio.play('cannon'); this.renderer.fx3?.splash?.(enemy.x + (Math.random() - 0.5) * 0.4, enemy.y + (Math.random() - 0.5) * 0.4, 0.25); fx.burst(enemy.x, enemy.y - 0.4, 8, { color: ['#d9d9d9', '#aaa', '#ffe2a8'], speed: 1.4, life: 0.6, gravity: -1, size: 0.1 }); });
    g.on('keepShelled', ({ target, dmg, wallDmg }) => {
      const c = g.map.castle;
      fx.text(c.x, c.y - 1.1, target === 'wall' ? `Shelled −${fmt(Math.round(wallDmg))} wall` : `Shelled −${fmt(Math.round(dmg + wallDmg))}`, { color: '#ff8a7a', size: 0.26, bold: true, life: 1.1 });
      fx.shake(0.12, 0.2); this.renderer.fx3?.boom(c.x + (Math.random() - 0.5) * 0.6, c.y + (Math.random() - 0.5) * 0.6, 0.5, 'ball');
      const barEl = target === 'wall' ? this.el.wallBar : this.el.castleBar; barEl.classList.remove('hud-flash'); void barEl.offsetWidth; barEl.classList.add('hud-flash');
      this.hurtFlash(target === 'wall' ? 0.3 : 0.55);
    });
    g.on('shipSunk', ({ enemy, drowned, gold }) => {
      this.renderer.fx3?.splash(enemy.x, enemy.y, 1); audio.play('boom'); fx.shake(0.12, 0.25);
      fx.text(enemy.x, enemy.y - 0.9, drowned ? `Sunk! ${drowned} drowned` : `${enemy.def.name} sunk!`, { color: '#9fe7ff', size: drowned >= 4 ? 0.38 : 0.3, bold: true, life: 1.5 });
      if (gold > 0) { fx.text(enemy.x, enemy.y - 0.5, '+' + fmt(gold), { color: '#f2b33d', size: 0.28, life: 1 }); this.flyCoin(enemy.x, enemy.y - 0.3, Math.min(4, 1 + Math.floor(drowned / 2))); }
      if (drowned >= 5 && once('bigsink', 4000)) this.pop('Davy Jones takes them all!');
    });
    g.on('shipLeaves', ({ enemy }) => { if (enemy.def.naval.bombard) fx.text(enemy.x, enemy.y - 0.8, 'Weighs anchor', { color: '#cfd8e0', size: 0.22 }); });
    g.on('bossSwims', ({ enemy }) => this.banner('The boss swims ashore!', 'Its flagship sank under it', 'boss', 1800));
    g.on('kill', ({ enemy, gold, hero }) => {
      this.renderer.addCorpse(enemy);
      if (hero) this.heroCtl?.kill();
      this.renderer.fx3?.dust(enemy.x, enemy.y, '#bfae90', enemy.air);
      const bounty = Math.max(1, gold || 1);
      if (enemy.boss) for (let i = 0; i < 6; i++) this.renderer.addLoot(enemy.x, enemy.y, bounty * 0.5, i % 3 ? 'coin' : 'gem');
      else if (enemy.def?.steal) { for (let i = 0; i < 5; i++) this.renderer.addLoot(enemy.x, enemy.y, bounty * 0.4, i % 2 ? 'coin' : 'gem'); fx.text(enemy.x, enemy.y - 0.7, 'Thief caught!', { color: '#ffd666', size: 0.3, bold: true }); }
      else if (Math.random() < (hero ? 0.12 : 0.03)) this.renderer.addLoot(enemy.x, enemy.y, bounty * 3, Math.random() < 0.5 ? 'gem' : 'coin');
      const now = performance.now();
      this.streak.n = now - this.streak.t < 1600 ? this.streak.n + 1 : 1; this.streak.t = now;
      const names = { 3: 'Triple kill!', 5: 'Rampage!', 8: 'Unstoppable!', 12: 'Godlike!', 20: 'LEGENDARY!' };
      if (names[this.streak.n]) this.pop(names[this.streak.n]);
      this.killFx(fx, enemy.x, enemy.y - 0.2 - (enemy.air ? 0.35 : 0), enemy.color);
      audio.play('kill');
      if (hero) { fx.text(enemy.x, enemy.y - 0.2, '+' + gold, { color: '#f2b33d', size: 0.3, life: 0.8 }); audio.play('coin'); }
      if (gold > 0) this.flyCoin(enemy.x, enemy.y - 0.3, enemy.boss ? 5 : hero || enemy.champion ? 2 : 1);
      if (enemy.boss) { fx.shake(0.3, 0.5); this.hitStop = 0.12; this.banner('Boss defeated!', enemy.name, 'clear', 1800); audio.play('clear'); buzz('bossDown'); fx.burst(enemy.x, enemy.y, 40, { color: ['#f2b33d', '#fff', '#d9473b'], speed: 5, life: 1.2, size: 0.1, gravity: 3 }); }
    });
    g.on('smiteHit', ({ x, y, big }) => {
      this.renderer.fx3?.lightning(x, y, big);
      audio.play('zap');
      fx.zap([{ x: x + (Math.random() - 0.5) * 0.6, y: y - 6 }, { x: x + (Math.random() - 0.5) * 0.4, y: y - 3 }, { x, y }], '#fff3a8');
      fx.flash(x, y, big ? 1.3 : 0.7, 'rgba(255,245,170,0.6)', 0.18);
      fx.burst(x, y, big ? 14 : 6, { color: ['#fff3a8', '#ffffff', '#9fd8ff'], speed: 3, life: 0.4, gravity: 2, size: 0.07 });
      if (big) fx.shake(0.15, 0.25);
    });
    g.on('ability', ({ id, x, y, r, ox, oy, ang, arc, range, hits }) => {
      buzz('art');
      this.renderer.fx3?.art(id, { x, y, r, ox, oy, ang, arc, range, hits }, g);
      const say = (txt, col = '#ffd666') => fx.text(g.map.castle.x, g.map.castle.y - 1.4, txt, { color: col, size: 0.34, life: 1.3 });
      if (id === 'grapeshot') {
        audio.play('cannon'); fx.shake(0.2, 0.3);
        for (let i = 0; i < 38; i++) { const a = ang + (Math.random() * 2 - 1) * arc, d = 1 + Math.random() * range; fx.burst(ox + Math.cos(a) * d, oy + Math.sin(a) * d, 1, { color: ['#ffd25e', '#e0632f', '#8a8a8a'], speed: 0.8, life: 0.45, gravity: 0, size: 0.09 }); }
        fx.flash(ox + Math.cos(ang) * 1.5, oy + Math.sin(ang) * 1.5, 1.6, 'rgba(255,200,90,0.5)', 0.2);
      } else if (id === 'mend') {
        audio.play('repair'); say('Field Repairs!', '#a8e6a1');
        for (const t of g.towers) fx.ring(t.cx, t.cy, 0.6, 'rgba(140,230,150,0.9)', 0.6, 0.07);
      } else if (id === 'caltrops' || id === 'plague') {
        audio.play(id === 'plague' ? 'frost' : 'arrow'); fx.ring(x, y, r, id === 'plague' ? 'rgba(160,235,100,0.9)' : 'rgba(230,220,200,0.9)', 0.6, 0.08);
      } else if (id === 'smite') { say('Smite!'); fx.shake(0.2, 0.35);
      } else if (id === 'tithe') { audio.play('coin'); say('Royal Tithe! Kills pay more', '#ffd666');
      } else if (id === 'aegis') { audio.play('boon'); say('Aegis!', '#9fd8ff'); fx.ring(g.map.castle.x, g.map.castle.y, 3, 'rgba(160,215,255,0.95)', 0.8, 0.14); fx.flash(g.map.castle.x, g.map.castle.y, 3, 'rgba(160,215,255,0.35)', 0.5);
      } else if (id === 'focus') { audio.play('boon'); say("Hunter's Focus!", '#ffb3a8');
      } else if (id === 'storm') { audio.play('boss'); say('Thunderstorm!', '#cfe8ff'); fx.shake(0.15, 0.4);
      } else if (id === 'stasis') { audio.play('frost'); say('Time Stop!', '#e6d7ff'); fx.flash(g.map.castle.x, g.map.castle.y, 16, 'rgba(210,190,255,0.28)', 0.6); fx.ring(g.map.castle.x, g.map.castle.y, 10, 'rgba(210,190,255,0.9)', 0.9, 0.12);
      } else if (id === 'meteor') { audio.play('boss'); say('Meteor incoming!', '#ffb36b');
      } else if (id === 'volley') {
        audio.play('volley');
        fx.ring(x, y, r, 'rgba(255,214,102,0.9)', 0.5, 0.06);
      } else if (id === 'oil') {
        audio.play('oil'); fx.shake(0.18, 0.4);
        fx.flash(x, y, r, 'rgba(255,140,40,0.55)', 0.35);
        fx.ring(x, y, r, 'rgba(255,170,60,0.95)', 0.6, 0.1);
        for (let i = 0; i < 26; i++) { const a = Math.random() * Math.PI * 2, d = Math.random() * r; fx.burst(x + Math.cos(a) * d, y + Math.sin(a) * d * 0.7, 2, { color: ['#3a2a1a', '#e0632f', '#ffb347'], speed: 1.2, life: 0.8, gravity: -1.5, size: 0.09 }); }
      } else if (id === 'nova') {
        audio.play('zap'); fx.shake(0.2, 0.5);
        for (const rr of [3, 6, 9, 12]) fx.ring(x, y, rr, 'rgba(160,225,255,0.9)', 0.9, 0.12);
        fx.flash(x, y, 14, 'rgba(190,235,255,0.35)', 0.5);
      } else if (id === 'skychains') {
        audio.play('zap'); say('Sky Chains!', '#cfd6e8');
        for (const p of (hits || [])) { fx.zap([{ x: p.x + 0.4, y: p.y - 5 }, { x: p.x + 0.1, y: p.y - 2.5 }, { x: p.x, y: p.y - 0.4 }], '#cfd6e8'); }
      } else if (id === 'gale') {
        audio.play('volley'); fx.shake(0.12, 0.3);
        for (const rr of [0.4, 0.8, 1.2]) fx.ring(x, y, r * rr, 'rgba(220,240,255,0.8)', 0.5, 0.06);
        for (let i = 0; i < 24; i++) { const a = Math.random() * Math.PI * 2, d = Math.random() * r; fx.burst(x + Math.cos(a) * d, y + Math.sin(a) * d, 1, { color: ['#ffffff', '#cfe6f5'], speed: 2.5, life: 0.5, gravity: 0, size: 0.05 }); }
      } else if (id === 'inferno') {
        audio.play('oil'); fx.shake(0.15, 0.3); fx.flash(x, y, r, 'rgba(255,120,30,0.5)', 0.3); fx.ring(x, y, r, 'rgba(255,170,60,0.95)', 0.6, 0.1);
      } else if (id === 'barrage') {
        audio.play('cannon'); say('Barrage!', '#ffd25e');
      } else if (id === 'quake') {
        audio.play('boom'); fx.shake(0.6, 0.8); fx.flash(x, y, r, 'rgba(160,120,80,0.4)', 0.4);
        for (const rr of [0.35, 0.7, 1]) fx.ring(x, y, r * rr, 'rgba(150,110,70,0.95)', 0.7, 0.12);
        for (let i = 0; i < 40; i++) { const a = Math.random() * Math.PI * 2, d = Math.random() * r; fx.burst(x + Math.cos(a) * d, y + Math.sin(a) * d, 1, { color: ['#6a5238', '#9a8466', '#3e3024'], speed: 1.5, life: 0.7, gravity: 6, size: 0.09 }); }
      } else if (id === 'hymn') {
        audio.play('boon'); say('Battle Hymn!', '#ffe9a8');
        for (const t of g.towers) fx.ring(t.cx, t.cy, 0.7, 'rgba(255,233,168,0.85)', 0.6, 0.06);
      } else if (id === 'horn') {
        audio.play('boon'); fx.ring(x, y, 2.5, 'rgba(255,214,102,0.95)', 0.7, 0.1);
        fx.text(x, y - 1.3, 'War Horn!', { color: '#ffd666', size: 0.34, life: 1.2 });
        for (const t of g.towers) fx.ring(t.cx, t.cy, 0.7, 'rgba(255,214,102,0.8)', 0.5, 0.06);
      }
    });
    g.on('artEcho', ({ id }) => fx.text(g.map.castle.x, g.map.castle.y - 1.9, `Echo! ${ABILITIES[id]?.name || ''} is ready again`, { color: '#d8c8ff', size: 0.28, life: 1.4 }));
    g.on('surfaced', ({ enemy }) => { this.renderer.fx3?.dust(enemy.x, enemy.y, '#8a7458'); if (once('surf', 700)) fx.text(enemy.x, enemy.y - 0.6, 'Unearthed!', { color: '#e0c890', size: 0.26 }); });
    g.on('ricochet', ({ x, y, tx, ty }) => { fx.zap([{ x, y: y - 0.3 }, { x: tx, y: ty - 0.3 }], '#ffe9a8'); this.renderer.fx3?.ricochet?.(x, y, tx, ty); });
    g.on('volleyHit', ({ x, y, r, meteor, shell }) => {
      if (shell) {
        this.renderer.fx3?.boom(x, y, r, 'ball');
        audio.play('boom'); fx.shake(0.12, 0.2); fx.flash(x, y, r, 'rgba(255,190,90,0.5)', 0.2); fx.ring(x, y, r, 'rgba(255,170,60,0.9)', 0.35, 0.08);
        for (let i = 0; i < 12; i++) { const a = Math.random() * Math.PI * 2; fx.burst(x + Math.cos(a) * r * 0.4, y + Math.sin(a) * r * 0.4, 1, { color: ['#3a2a1a', '#e0632f', '#8a8a8a'], speed: 2, life: 0.5, gravity: 3, size: 0.08 }); }
        return;
      }
      this.renderer.fx3?.volleyHit(x, y, r, meteor);
      if (meteor) {
        audio.play('boom'); fx.shake(0.5, 0.6); fx.flash(x, y, r * 1.4, 'rgba(255,170,70,0.6)', 0.4); fx.ring(x, y, r, 'rgba(255,140,40,0.95)', 0.6, 0.14);
        for (let i = 0; i < 40; i++) { const a = Math.random() * Math.PI * 2, d = Math.random() * r; fx.burst(x + Math.cos(a) * d, y + Math.sin(a) * d, 1, { color: ['#3a2a1a', '#e0632f', '#ffb347'], speed: 2, life: 0.8, gravity: 2, size: 0.1 }); }
        return;
      }
      audio.play('arrow');
      for (let i = 0; i < 14; i++) { const a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * r; fx.burst(x + Math.cos(a) * d, y + Math.sin(a) * d, 1, { color: ['#f1e4c3', '#8a5a32'], speed: 0.6, life: 0.3, gravity: 6, size: 0.06 }); }
      fx.ring(x, y, r * 0.9, 'rgba(255,255,255,0.5)', 0.25, 0.04);
    });
    g.on('claim', ({ x, y }) => {
      audio.play('claim');
      fx.burst(x + 0.5, y + 0.5, 16, { color: ['#d8ceb6', '#a69d8b', '#7d7466'], speed: 1.8, life: 0.6, gravity: 3, size: 0.08 });
      fx.ring(x + 0.5, y + 0.5, 0.6, '#ffd666', 0.5, 0.06);
    });
    g.on('heroShot', ({ x, y }) => { audio.play('bow'); this.renderer.onHeroShot(x, y, g.map.castle.x, g.map.castle.y - 0.66); });
    g.on('miss', () => audio.play('miss'));
    g.on('combo', ({ combo, broke }) => {
      if (broke) fx.text(g.map.castle.x, g.map.castle.y - 1.4, 'Combo lost', { color: '#a9b0d6', size: 0.28 });
      if ([10, 25, 50, 100].includes(combo)) { fx.text(g.map.castle.x, g.map.castle.y - 1.5, `${combo} combo!`, { color: '#f2b33d', size: 0.4, bold: true, life: 1.2 }); audio.play('combo', { n: combo / 5 }); }
    });
    g.on('leak', ({ enemy, target, dmg, wallDmg }) => {
      audio.play('leak'); fx.shake(enemy.boss ? 0.4 : 0.15, 0.3); buzz(enemy.boss ? 'boss' : 'leak', 350);
      const hit = target === 'wall' ? `−${fmt(Math.round(wallDmg))} wall` : target === 'castle' ? `−${fmt(Math.round(dmg))} castle` : `−${fmt(Math.round(wallDmg))} wall, −${fmt(Math.round(dmg))} castle`;
      fx.text(g.map.castle.x, g.map.castle.y - 1.1, `${enemy.def.name} broke through ${hit}`, { color: '#ff8a7a', size: enemy.boss ? 0.4 : 0.28, bold: true, life: enemy.boss ? 2 : 1.3 });
      if (enemy.boss) this.banner('BREACH!', `${enemy.def.name} reached your ${target}`, 'boss', 1800);
      fx.flash(g.map.castle.x, g.map.castle.y, 0.9, 'rgba(217,71,59,0.7)', 0.25);
      const barEl = target === 'wall' ? this.el.wallBar : this.el.castleBar;
      barEl.classList.remove('hud-flash'); void barEl.offsetWidth; barEl.classList.add('hud-flash');
      this.hurtFlash(enemy.boss ? 1 : target === 'wall' ? 0.45 : 0.75);
    });
    if (g.auto) {
      // Commander Mode (and Warrior): the builders say what they build and what they see coming.
      const say = (t) => { const sp = this.el.cmd?.lastChild; if (sp) sp.textContent = t; };
      say(`Next: ${threatWords(threatProfile(g))}`);
      g.on('build', ({ tower }) => { say(`Built ${/^[AEIOU]/.test(TOWERS[tower.type].name) ? 'an' : 'a'} ${TOWERS[tower.type].name}`); this.fx.text(tower.cx, tower.cy - 0.7, TOWERS[tower.type].name, { color: '#ffd666', size: 0.22, life: 1.3 }); });
      g.on('upgrade', ({ tower, spec }) => say(spec ? `${TOWERS[tower.type].name} trained as ${TOWERS[tower.type].specs[spec].name}` : `${TOWERS[tower.type].name} raised to tier ${tower.tier}`));
      g.on('armory', ({ stat }) => say(`Upgraded your weapon: ${stat === 'dmg' ? 'damage' : stat}`));
      g.on('buildPhase', () => say(`Next: ${threatWords(threatProfile(g))}`));
    }
    g.on('waveStart', ({ wave, boss }) => {
      fx.clearScorch(); this.renderer.fx3?.clearScorch?.();   // DEC-280: last wave's scorch marks go
      if (g.mode === 'endurance') {
        // No waves here, just a stream that hardens every few seconds: say so only for a boss or a foe never seen before.
        if (boss) { this.banner(boss.name, `Threat ${wave} · Boss`, 'boss', 2400); audio.play('boss'); fx.shake(0.15, 0.6); }
        this.introduceFoes(g.plan);
        return;
      }
      this.clearSelection();
      if (boss) { this.banner(boss.name, `Wave ${wave} · Boss${g.mode === 'gauntlet' ? ' · then ' + nextStageInfo(g.stage).name : ''}`, 'boss', 2400); audio.play('boss'); fx.shake(0.15, 0.6); buzz('boss'); }
      else this.banner(`Wave ${wave}`, waveSubtitle(g.plan), '', 1500);
      audio.play('horn');
      this.renderNext();
      this.introduceFoes(g.plan);
      this.tutorial?.event('waveStart');
    });
    g.on('waveClear', ({ wave, gold, mint, interest, flawless, boss }) => {
      this.checkpoint();
      setTimeout(() => this.app.syncRealm(g), 300);
      audio.play('clear');
      const bits = [`+${fmt(gold)} gold`];
      if (mint) bits.push(`${fmt(mint)} from mints`);
      if (interest) bits.push(`${fmt(interest)} interest`);
      if (g.mode === 'sprint') { const dl = splitDelta(g.stats.splits, this.app.profile.best?.modes?.sprint?.lv?.[g.level]?.splits, wave); if (dl) bits.push(`${clockShort(g.stats.splits[wave])} · ${dl.text}`); }
      this.banner(flawless ? 'Flawless!' : `Wave ${wave} cleared`, bits.join(' · '), 'clear', 1600);
      buzz('clear');
      this.recordCheck(wave);
      if (!g.march && biomeFor(wave + 1) !== biomeFor(wave)) setTimeout(() => this.banner(biomeFor(wave + 1).name, 'The land changes around you', '', 2200), 1700);
      this.liveAchievements();
      this.tutorial?.event('waveClear');
    });
    g.on('stageStart', ({ stage, map, grant, plots }) => {
      this.placing = null; this.renderer.ghost = null; this.touchGhost = null; this.selected = null; this.selPlot = null; this.aiming = null; this.renderer.aim = null;
      if (this.panelMode === 'tower' || this.panelMode === 'plot') this.panelMode = null;
      this.cache.panelKey = null;
      this.banner(`Stage ${stage}`, `${MAPS[map].name} · ${fmt(grant)} gold to build with`, 'clear', 3200);
      audio.play('achievement');
      const opened = stageUnlocks(TOWERS, stage).map((t) => t.name), ahead = nextStageInfo(stage);
      toast(`🗺 New ground: ${MAPS[map].name}. Your towers stay behind; build again with ${fmt(grant)} gold and ${plots} plots open.${opened.length ? ` Newly open: ${opened.join(', ')}.` : ''}${ahead.hard ? ` Hard ground ahead: stage ${stage + 1} is ${ahead.name}.` : ''}`, { ms: 8000, key: 'stage' });
      this.refreshAfford(); this.renderNext(); this.save();
    });
    g.on('hundred', () => { this.checkpoint(); setTimeout(() => this.app.syncRealm(g), 300); });
    g.on('freeRepair', ({ boss }) => {
      audio.play('repair');
      this.banner('Everything restored', boss ? 'A boss has fallen: every building is whole again' : '150 foes down: every building is whole again', 'clear', 2200);
      this.cache.panelKey = null; this.refreshAfford();
      if (this.panelMode === 'tower') this.softRenderPanel();
    });
    g.on('standBegin', () => {
      this.placing = null; this.renderer.ghost = null; this.touchGhost = null; this.selected = null; this.panelMode = null;
      this.cache.panelKey = null; document.getElementById('panel').hidden = true;
      this.banner(g.mode === 'endurance' ? 'The stream begins' : 'The stand begins', g.mode === 'endurance' ? 'Nothing can be changed now. Hold as long as you can.' : 'Nothing can be built or mended now. Hold as long as you can.', 'boss', 2600);
    });
    g.on('buildPhase', () => { this.autoRepair(); this.applyAuto(); this.save(); this.refreshAfford(); this.renderNext(); });
    g.on('boonOffer', () => setTimeout(() => this.showBoons(), 350));
    g.on('boonDry', ({ gold }) => { toast(gold ? `Every boon is at its limit: ${fmt(gold)} gold instead.` : 'Every boon is at its limit.', { icon: '✦', key: 'boondry' }); this.refreshAfford(); });
    g.on('encounter', () => setTimeout(() => this.showEncounter(), 900));
    g.on('encounterGone', () => { if (this.encModal) { this.encModal.close(); this.encModal = null; } });
    g.on('encounterDone', () => { if (this.encModal) { this.encModal.close(); this.encModal = null; } this.renderNext(); this.refreshAfford(); this.renderPanel?.(); });
    g.on('championSpawn', ({ enemy }) => {
      fx.ring(enemy.x, enemy.y, 1.6, '#ffd666', 0.8, 0.12); audio.play('roar');
      toast(`🏆 ${enemy.champion} marches: a ${enemy.def.name} with ${CHAMPION.hp}× health and a big bounty. Watch for the crown.`, { key: 'champion', ms: 4200 });
    });
    g.on('championSlain', ({ enemy, gold }) => {
      fx.text(enemy.x, enemy.y - 0.9, `Champion slain! +${fmt(gold)}`, { color: '#ffd666', size: 0.34, bold: true, life: 1.6 }); fx.ring(enemy.x, enemy.y, 1.4, '#ffd666', 0.6, 0.1);
      audio.play('rank'); buzz('record');
    });
    g.on('draftOffer', () => setTimeout(() => this.showDraft(), 450));
    if (g.duo) {
      // Duo Siege: the builder has the phone between waves, the hero during them.
      g.on('waveStart', () => { this.setView3d(TILTS.length); this.banner('Hero, take the phone!', 'Drag to look · hold 🎯 to fire', 'boss', 1600); });
      g.on('buildPhase', () => { this.setView3d(2); this.banner("Builder's turn", 'Pass the phone back and build', 'clear', 1600); });
    }
    g.on('build', ({ tower }) => { this.renderer.pop?.(tower, true); audio.play('build'); buzz('build'); fx.burst(tower.cx, tower.cy, 10, { color: ['#d8c7a8', '#a99a7c'], speed: 1.6, life: 0.5, gravity: 2, size: 0.09 }); this.tutorial?.event('build'); });
    g.on('upgrade', ({ tower }) => { this.renderer.pop?.(tower); audio.play('upgrade'); buzz('upgrade'); fx.ring(tower.cx, tower.cy - 0.2, 0.8, '#f2b33d', 0.5); fx.burst(tower.cx, tower.cy - 0.3, 10, { color: ['#f2b33d', '#fff'], speed: 2, life: 0.6, gravity: -1, size: 0.06, shape: 'star' }); });
    g.on('sell', ({ tower, value }) => { audio.play('sell'); fx.text(tower.cx, tower.cy - 0.4, '+' + value, { color: '#f2b33d' }); });
    // v1.61: take back the last build, sale or upgrade. A commander's engineers build by themselves, so they never offer it.
    for (const ev of ['build', 'upgrade', 'sell']) g.on(ev, () => this.offerUndo());
    g.on('repair', () => audio.play('repair'));
    g.on('earlyCall', ({ gold }) => { fx.text(g.map.castle.x, g.map.castle.y - 1.2, `+${gold} early call`, { color: '#f2b33d', size: 0.32 }); audio.play('coin'); });
    g.on('bossSpawn', ({ enemy }) => { fx.ring(enemy.x, enemy.y, 2, '#d9473b', 0.8, 0.12); audio.play('roar'); this.sr.say(bossLine(enemy.def?.name || enemy.name || 'Boss'), 2); });
    g.on('troopHit', ({ troop, enemy }) => audio.play(enemy.armor >= 20 || troop.armor >= 20 ? 'clangHit' : 'thud'));
    g.on('ambush', ({ x, y }) => { fx.ring(x, y, 0.9, 'rgba(255,179,71,0.9)', 0.5, 0.1); fx.burst(x, y, 6, { color: ['#c9a27a', '#8a6a44'], speed: 1.2, life: 0.5, gravity: 0, size: 0.08 }); });
    g.on('engineerWork', ({ troop, tower }) => { const x = tower ? tower.cx : troop.x, y = tower ? tower.cy - 0.3 : troop.y - 0.3; fx.burst(x, y, 3, { color: ['#ffe27a', '#f2c94c', '#ffffff'], speed: 1.1, life: 0.35, gravity: 1.5, size: 0.05 }); });
    g.on('towerRevived', ({ tower }) => { fx.text(tower.cx, tower.cy - 0.7, '🔧 Back up', { color: '#ffe27a', size: 0.26, life: 1.2 }); fx.ring(tower.cx, tower.cy, 0.8, 'rgba(255,226,122,0.9)', 0.5, 0.08); });
    g.on('stomp', ({ x, y, r }) => { fx.ring(x, y, r, '#c9a27a', 0.6, 0.18); fx.shake(0.3, 0.4); audio.play('stomp'); });
    g.on('blast', ({ x, y, r }) => {
      audio.play('boom'); fx.shake(0.12, 0.2);
      fx.flash(x, y, r, 'rgba(255,170,70,0.55)', 0.2); fx.ring(x, y, r, 'rgba(255,140,40,0.9)', 0.4, 0.1);
      fx.burst(x, y, 16, { color: ['#ffb347', '#e0532f', '#3a2a1a'], speed: 3, life: 0.5, size: 0.09, gravity: 2 });
    });
    g.on('stolen', ({ enemy, gold }) => {
      audio.play('leak');
      fx.text(g.map.castle.x, g.map.castle.y - 1.3, gold ? `A thief stole ${fmt(gold)} gold!` : 'The thief got away empty-handed', { color: '#ffb3a8', size: 0.3, life: 1.4, bold: !!gold });
      this.el.goldBox.classList.remove('hud-flash'); void this.el.goldBox.offsetWidth; this.el.goldBox.classList.add('hud-flash');
    });
    g.on('burrow', ({ enemy }) => { fx.burst(enemy.x, enemy.y, 8, { color: ['#7a5a3a', '#9a7650'], speed: 1.8, life: 0.5, gravity: 5, lift: 2, size: 0.08 }); });
    g.on('surface', ({ enemy }) => { fx.burst(enemy.x, enemy.y, 10, { color: ['#7a5a3a', '#9a7650'], speed: 2.2, life: 0.5, gravity: 5, lift: 2.5, size: 0.08 }); });
    g.on('blink', ({ from, to }) => {
      fx.burst(from.x, from.y - 0.3, 8, { color: ['#a8e4ff', '#ffffff', '#7fa6c9'], speed: 1.4, life: 0.4, gravity: -1, size: 0.07 });
      fx.ring(to.x, to.y - 0.3, 0.5, 'rgba(168,228,255,0.9)', 0.3, 0.06); audio.play('orb');
    });
    g.on('spit', ({ from, x, y, tower }) => {
      fx.burst(x, y - 0.3, 14, { color: ['#a0e65a', '#5f9b34', '#e8ff9a'], speed: 2, life: 0.6, size: 0.08, gravity: 2 });
      fx.text(x, y - 0.9, 'Acid!', { color: '#c8ff7a', size: 0.26 }); audio.play('boom');
    });
    g.on('breath', ({ from, x, y }) => { fx.burst(x, y, 20, { color: ['#ffb347', '#e0532f', '#ffd25e'], speed: 2.5, life: 0.6, size: 0.1, gravity: -1 }); audio.play('boom'); });
    g.on('summon', ({ enemy, raise }) => fx.ring(enemy.x, enemy.y, 1.2, raise ? '#9fe7ff' : '#d9473b', 0.6));
    g.on('heal', ({ enemy }) => { if (Math.random() < 0.3) fx.text(enemy.x, enemy.y - 0.5, '+', { color: '#7fe08a', size: 0.3, life: 0.5 }); });
    g.on('ward', ({ enemy }) => fx.ring(enemy.x, enemy.y, 1.6, '#b79bff', 0.5));
    g.on('sabotage', ({ tower }) => { fx.burst(tower.cx, tower.cy - 0.4, 8, { color: ['#f2b33d', '#fff'], speed: 2, life: 0.4, size: 0.05 }); fx.text(tower.cx, tower.cy - 0.8, 'Sabotaged', { color: '#ffb3a8', size: 0.24 }); });
    g.on('towerHit', ({ tower, dmg, src }) => { if (src) fx.text(tower.cx, tower.cy - 0.4, `${src.icon} −${fmt(Math.max(1, Math.round(dmg)))}`, { color: '#ffb36b', size: 0.22, life: 0.8 }); });
    g.on('towerRuined', ({ tower, src }) => { fx.burst(tower.cx, tower.cy, 16, { color: ['#888', '#aaa', '#6b5a4a'], speed: 2.5, life: 0.7, size: 0.1, gravity: 3 }); fx.shake(0.15, 0.25); if (src) { fx.text(tower.cx, tower.cy - 0.7, `Wrecked by ${src.name}`, { color: '#ff6b5a', size: 0.26, bold: true, life: 1.6 }); // One short line; the first time each kind of attack wrecks something this run it adds the first sentence of the tip (the full tip is in the Foe guide).
        this._wreckTips ??= new Set();
        const tip = !this._wreckTips.has(src.kind) && src.tip ? ' ' + src.tip.split('. ')[0].replace(/\.$/, '') + '.' : '';
        this._wreckTips.add(src.kind);
        toast(`${src.icon} ${TOWERS[tower.type].name} wrecked by ${src.name}.${tip}`, { key: 'wrecked-' + src.kind, ms: 2200 }); } else toast('Towers wrecked. Repair them between waves.', { key: 'wrecked' }); });
    g.on('mark', ({ enemy }) => { audio.play('mark'); fx.text(enemy.x, enemy.y - enemy.size - 0.5, '🎯 Marked', { color: '#ffb3a8', size: 0.22, life: 0.7 }); fx.ring(enemy.x, enemy.y, 0.9, '#ff8a7a', 0.4, 0.05); });
    this.wireBiome(g);   // v1.70.6 (B07): Sky Islands, Foundry and Sunken City events
    g.on('hazardWarn', ({ kind }) => {
      audio.play('weatherWarn'); const W = WEATHER.text[kind];
      if (window.matchMedia('(max-width: 700px), (max-height: 520px)').matches) return;   // phones: the top-bar chip says it, nothing pops up
      toast(`${WEATHER_ICON[kind]} ${W[0]} rolling in…`, { key: 'hzwarn', ms: 2400 });
    });
    g.on('hazard', ({ kind, on }) => {
      const W = WEATHER.text[kind];
      if (on) {
        audio.play('error');
        // On a phone the small chip at the top already names the weather and counts it down; a full pennant would hide the battlefield.
        if (!window.matchMedia('(max-width: 700px), (max-height: 520px)').matches) this.banner(`${WEATHER_ICON[kind]} ${W[0]}`, W[1], 'warn', 2400);
      }
      else if (!window.matchMedia('(max-width: 700px), (max-height: 520px)').matches) toast(`${W[0]} has passed`, { key: 'hzend', ms: 1800 });
    });
    g.on('secondWind', () => { this.banner('Second Wind!', 'The keep refuses to fall', 'clear', 2000); fx.shake(0.4, 0.6); });
    g.on('enrage', () => toast('The horde grows desperate and enraged!'));
    g.on('boon', ({ id }) => {
      audio.play('boon'); buzz('reward'); this.refreshAfford();
      const b = BOON_BY_ID[id];
      if (b) {   // say what it does, so a boon never just vanishes into the numbers
        this.banner(b.name + (g.boon(id) > 1 ? ` ×${g.boon(id)}` : ''), b.desc, 'clear', 2600);
        fx.ring(g.map.castle.x, g.map.castle.y, 2.4, 'rgba(242,179,61,0.9)', 0.7, 0.1);
      }
    });
    g.on('troopReady', ({ troop, free }) => {
      const gate = g.castleGate();
      audio.play(free ? 'muster' : 'trained');
      fx.text(gate.x, gate.y - 0.9, (free ? 'Muster! ' : '') + TROOPS[troop.kind].name + ' ready', { color: free ? '#ffe27a' : '#a8e6a1', size: 0.28, life: 1.3 });
      fx.burst(gate.x, gate.y - 0.2, 8, { color: ['#a8e6a1', '#fff'], speed: 1.6, life: 0.5, gravity: -1, size: 0.06 });
      if (this.panelMode === 'garrison') this.softRenderPanel();
    });
    g.on('muster', () => this.pop('Muster! A free recruit'));
    g.on('troopDeploy', ({ troop }) => { if (troop.kind === 'griffon') audio.play('screech'); else if (troop.kind === 'cavalry') audio.play('gallop'); fx.burst(troop.x, troop.y, 4, { color: ['#e8e1c9', '#a99a7c'], speed: 1, life: 0.35, gravity: 1, size: 0.06 }); });
    g.on('troopShoot', () => audio.play('twang'));
    g.on('troopCharge', ({ enemy }) => { fx.text(enemy.x, enemy.y - 0.8, 'CHARGE!', { color: '#ffd666', size: 0.28, bold: true }); fx.shake(0.05, 0.12); audio.play('gallop'); audio.play('clangHit'); });
    g.on('troopHeal', ({ to }) => { audio.play('heal'); fx.text(to.x, to.y - 0.7, '+', { color: '#9be9a0', size: 0.34, life: 0.6 }); fx.ring(to.x, to.y - 0.3, 0.35, 'rgba(160,240,170,0.9)', 0.4, 0.05); });
    g.on('troopDown', ({ troop }) => {
      fx.burst(troop.x, troop.y - 0.2, 12, { color: ['#c9a27a', '#8a8a8a', '#d9473b'], speed: 2, life: 0.6, gravity: 3, size: 0.08 });
      fx.text(troop.x, troop.y - 0.7, TROOPS[troop.kind].name + ' fell', { color: '#ffb3a8', size: 0.26, life: 1.3 });
      audio.play('fall');
      if (troop.rank >= 2) toast(`${GARRISON.rankNames[troop.rank]} ${TROOPS[troop.kind].name} fell after ${troop.kills} kills.`, { key: 'troopdown' });
      if (this.panelMode === 'garrison') this.softRenderPanel();
    });
    g.on('troopRank', ({ troop, rank }) => {
      fx.text(troop.x, troop.y - 0.9, GARRISON.rankNames[rank] + '!', { color: '#f2b33d', size: 0.32, bold: true, life: 1.4 });
      fx.ring(troop.x, troop.y - 0.2, 0.7, '#f2b33d', 0.6, 0.07); audio.play('rank');
    });
    g.on('troopRise', ({ troop }) => { fx.text(troop.x, troop.y - 0.9, 'Immortal Guard!', { color: '#fff3a8', size: 0.3, bold: true }); fx.ring(troop.x, troop.y - 0.2, 0.9, '#fff3a8', 0.7, 0.1); audio.play('boon'); });
    g.on('troopSaved', ({ troop }) => { fx.text(troop.x, troop.y - 0.8, 'Carried to safety', { color: '#a8e6a1', size: 0.26, life: 1.3 }); });
    g.on('troopRetreat', ({ troop }) => fx.text(troop.x, troop.y - 0.8, 'Falling back', { color: '#ffd666', size: 0.24, life: 1 }));
    g.on('foeStrike', ({ troop }) => { audio.play('thud'); fx.burst(troop.x, troop.y - 0.3, 5, { color: ['#fff', '#d9473b'], speed: 1.8, life: 0.3, size: 0.06 }); });
    g.on('cleave', ({ x, y, r }) => { fx.ring(x, y, r, '#c9a27a', 0.4, 0.14); fx.shake(0.1, 0.2); audio.play('stomp'); });
    g.on('gameOver', (summary) => this.onGameOver(summary));
  }

  // Persistent counters panel: every foe in the wave on the field (or the next one), what it is, and what to bring.
  foeGuide(fromPause = false) {
    const g = this.game, plan = g.phase === 'build' ? g.nextPlan : g.plan;
    const wasPaused = this.paused;
    if (!wasPaused) { this.paused = true; audio.setPaused(true); }
    const rows = previewTypes(plan).map((it) => {
      const { def, desc, boss } = foeDef(it.key), a = adviceFor(it.key);
      const cv = h('canvas'); drawIcon(cv, 'enemy', it.key, { def, size: 40, gear: plan.gear });
      return h('div', { class: 'foe-row' }, cv, h('div', {},
        h('b', {}, def.name + (boss ? ' · BOSS' : '')),
        h('div', { class: 'foe-tags' }, a.tags.map((t) => h('span', { class: 'tag' }, t))),
        desc ? h('div', { class: 'muted' }, desc) : null,
        a.use ? h('div', { class: 'foe-use' }, h('b', {}, 'Use: '), a.use) : null,
        a.avoid ? h('div', { class: 'foe-avoid' }, h('b', {}, 'Careful: '), a.avoid) : null,
        ...a.tips.map((t) => h('div', { class: 'foe-tip' }, '💡 ' + t))));
    });
    const m = modal([h('h2', {}, g.phase === 'build' ? `Next up · wave ${g.wave}` : `This wave · ${g.wave}`), h('div', { class: 'foe-list' }, rows),
      h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => m.close() }, fromPause ? 'Back to the pause menu' : 'Back to battle'))], { wide: true, onClose: () => { if (fromPause) { this.paused = false; this.pause(); } else if (!wasPaused) { this.paused = false; audio.setPaused(false); this.last = performance.now(); } } });
  }

  // The first time you ever meet a kind of foe (or boss), say what it does and how to beat it.
  introduceFoes(plan) {
    const p = this.p, seen = new Set(p.seenFoes || []);
    if (!p.seenFoes) { for (const [k, n] of Object.entries(p.stats.killsByType || {})) if (n > 0) seen.add(k); }
    const fresh = [];
    for (const it of previewTypes(plan)) {
      const boss = it.key.startsWith('boss:'), id = boss ? it.key.slice(5) : it.key;
      if (seen.has(id)) continue;
      seen.add(id);
      const def = boss ? BOSSES.find((b) => b.id === id) : ENEMIES[id];
      const desc = boss ? BOSS_DESC[id] : def?.desc;
      if (def && desc && (boss || id !== 'grunt')) fresh.push({ id, def, boss, desc });
    }
    p.seenFoes = [...seen]; saveProfile(p);
    fresh.slice(0, 2).forEach((f, i) => setTimeout(() => {
      if (!this.alive) return;
      const cv = h('canvas'); drawIcon(cv, 'enemy', f.boss ? 'boss:' + f.id : f.id, { def: f.def, size: 40 });
      toast(h('div', { class: 'foe-intro' }, cv, h('div', {}, h('b', {}, `New foe: ${f.def.name}`), h('div', { class: 'muted' }, f.desc), h('div', { class: 'foe-use' }, (adviceFor(f.boss ? 'boss:' + f.id : f.id).tips[0] || ('Use: ' + (adviceFor(f.boss ? 'boss:' + f.id : f.id).use || 'anything'))) + ' (full list: pause menu › Foes)'))), { ms: 11000, key: 'foe-' + f.id });
    }, 900 + i * 1600));
  }

  // War Room toggle: patch the wall and keep with whatever gold allows as soon as a wave is cleared.
  autoRepair() {
    const g = this.game;
    if (!this.p.settings.autoRepair || !g.canRepair()) return;
    const before = g.gold;
    if (g.wall.hp < g.wall.maxHp && g.gold >= 1) g.repairWall();
    if (g.castle.hp < g.castle.maxHp && g.gold >= 1) g.repairCastle();
    const spent = before - g.gold;
    if (spent > 0) this.fx.text(g.map.castle.x, g.map.castle.y - 1.6, `Auto-repair −${fmt(spent)}`, { color: '#a8e6a1', size: 0.26, life: 1.2 });
  }

  liveAchievements() {
    const g = this.game, p = this.p;
    if (g.special) return;   // the new modes' waves are not the main game's waves
    // Evaluate with lifetime stats + this run so far, without persisting the merged stats.
    const run = g.summary();
    const merged = { ...p, stats: { ...p.stats } };
    for (const k of ['kills', 'heroKills', 'shots', 'hits', 'headshots', 'bossKills', 'towersBuilt']) merged.stats[k] = (p.stats[k] || 0) + (run[k] || 0);
    merged.stats.maxCombo = Math.max(p.stats.maxCombo, run.maxCombo);
    merged.stats.maxFlawlessStreak = Math.max(p.stats.maxFlawlessStreak || 0, run.maxFlawlessStreak);
    merged.stats.maxMastery = Math.max(p.stats.maxMastery || 0, run.maxMastery);
    merged.stats.killsByType = { ...p.stats.killsByType };
    for (const [k, v] of Object.entries(run.killsByType)) merged.stats.killsByType[k] = (merged.stats.killsByType[k] || 0) + v;
    merged.best = { wave: { ...p.best.wave, [run.map]: Math.max(p.best.wave[run.map] || 0, run.rankWave || run.wave) }, score: p.best.score };
    merged.specsSeen = [...new Set([...p.specsSeen, ...run.specs])];
    const got = checkAchievements(merged, null);
    if (got.length) {
      Object.assign(p.achievements, merged.achievements); p.owned = merged.owned; p.titles = merged.titles;
      saveProfile(p);
      for (const a of got) { toast(h('div', {}, h('b', {}, a.name), h('div', { class: 'muted' }, a.desc)), { kind: 'ach', icon: '🏆', ms: 3600 }); audio.play('achievement'); }
    }
  }

  // ---------------- actions ----------------
  async startWave() {
    const g = this.game;
    if (g.boonOffer) { this.showBoons(); return; }
    if (g.draft?.offer) { this.showDraft(); return; }
    // Endurance and Last Stand freeze the board for good once they begin: say so if plots are still empty.
    if (g.freeSetup() && !g.started && !this.opts.tutorial) {
      const left = g.freePlots().length;
      if (left > 0 && !(await confirmBox(`${left} plot${left === 1 ? ' is' : 's are'} still empty. Nothing can be built once you begin. Begin anyway?`, 'Begin anyway'))) return;
      if (!this.alive || g.over || g.started) return;
    }
    if (g.startWave()) { this.placing = null; this.renderer.ghost = null; this.refreshAfford(); }
  }

  toggleAuto() {
    const st = this.p.settings; st.autoWave = !st.autoWave; saveProfile(this.p);
    this.el.auto.setAttribute('aria-pressed', String(st.autoWave));
    toast(st.autoWave ? `Auto-start on: waves begin ${AUTO_DELAY}s after each clear` : 'Auto-start off', { key: 'auto' });
    if (st.autoWave) this.applyAuto();
  }
  // In auto mode the build countdown shrinks to a few seconds (repairs and boons still happen first).
  applyAuto() {
    const g = this.game;
    if (!this.p.settings.autoWave || g.phase !== 'build' || g.over || this.tutorial) return;
    if (Number.isFinite(g.buildTimer)) g.buildTimer = Math.min(g.buildTimer, AUTO_DELAY);
    else if (g.wave > g.start) g.buildTimer = AUTO_DELAY;
  }
  // 1× → 2× → 3× → 4×. The last choice is remembered for the next run.
  cycleSpeed() {
    this.speed = this.speed >= 4 ? 1 : this.speed + 1;
    const st = this.p.settings; st.speed = this.speed; st.rememberSpeed = true; saveProfile(this.p);
  }
  setSpeed(n) {
    this.speed = Math.max(1, Math.min(4, n | 0));
    const st = this.p.settings; st.speed = this.speed; st.rememberSpeed = true; saveProfile(this.p);
  }

  selectBuild(id) {
    const g = this.game;
    const known = !g.bonus.unlockedTowers || g.bonus.unlockedTowers.has(id);
    if (!known) { toast(`Unlock the ${TOWERS[id].name} in The Keep with Renown.`); audio.play('error'); return; }
    if (!g.isTowerUnlocked(id)) { toast(`${TOWERS[id].name} becomes available on wave ${TOWERS[id].unlockWave}.`); audio.play('error'); return; }
    if (g.towerCapReached(id)) { toast(`You already have the most ${TOWERS[id].name}s this mode allows (${g.towerCap(id)}). Sell one to place another.`); audio.play('error'); return; }
    this.closeQuick();
    this.placing = this.placing === id ? null : id;
    this.el.tbtns[id].classList.remove('new');
    this.clearSelection(false);
    if (!this.placing) this.renderer.ghost = null;
    this.refreshAfford();
    if (this.placing) {
      this.tutorial?.event('select');
      // First time you pick a tower this session, say what it does.
      this.seenTips = this.seenTips || new Set();
      if (!this.seenTips.has(id) && hintOn(this.p.settings)) { this.seenTips.add(id); toast(`${TOWERS[id].name}: ${TOWERS[id].desc}`, { ms: 2600, key: 'buildtip' }); }
    }
  }

  clearSelection(closePanel = true) {
    this.selected = null;
    if (closePanel && this.panelMode === 'tower') this.togglePanel(null);
  }

  togglePanel(mode) {
    this.panelMode = this.panelMode === mode ? null : mode;
    if (mode === 'war' || mode === 'garrison') this.selected = null;
    if (mode === 'garrison' && this.panelMode && !this.p.seenGarrison) { this.p.seenGarrison = true; saveProfile(this.p); }
    this.renderPanel();
  }

  // For rebuilds the game triggers itself (not a tap handler): wait out a finger that is mid-press.
  softRenderPanel() {
    const wait = (this.panelPressUntil || 0) - performance.now();
    if (wait > 0) { clearTimeout(this.softT); this.softT = setTimeout(() => this.alive && this.softRenderPanel(), wait + 20); return; }
    this.renderPanel();
  }

  renderPanel() {
    const panel = document.getElementById('panel');
    if (this.panelMode === 'tower' && (!this.selected || !this.game.towers.includes(this.selected))) { this.panelMode = null; this.selected = null; }
    if (!this.panelMode) { panel.hidden = true; return; }
    panel.hidden = false;
    document.querySelectorAll('#toasts .toast[data-key="buildtip"]').forEach((t) => t.remove());   // the sheet says it all; don't leave a hint over its buttons
    if (this.panelMode === 'plot' && (!this.selPlot || !this.game.isRuin(this.selPlot.x, this.selPlot.y))) { this.panelMode = null; this.selPlot = null; panel.hidden = true; return; }
    const keepScroll = this.panelMode === 'garrison' ? panel.scrollTop : 0;
    panel.replaceChildren(this.panelMode === 'tower' ? this.towerPanel(this.selected) : this.panelMode === 'plot' ? this.plotPanel(this.selPlot) : this.panelMode === 'garrison' ? this.garrisonPanel() : this.warPanel());
    // The tower card (and the other sheets) is a named region, so a screen reader says what it is (DEC-072).
    const sel = this.selected;
    panel.setAttribute('role', 'region');
    panel.setAttribute('aria-label', this.panelMode === 'tower' && sel ? t('sr.towerCard', { name: TOWERS[sel.type].name, tier: sel.mastery ? `5 ★${sel.mastery}` : sel.tier, hp: Math.ceil(sel.hp), max: Math.round(sel.maxHp) }) : t('sr.panel.' + this.panelMode));
    if (keepScroll) panel.scrollTop = keepScroll;
    this.cache.panelKey = null;
  }

  plotPanel(pl) {
    const g = this.game, cost = g.claimCost();
    const open = g.openPlots().length, total = g.map.plots.length;
    return h('div', { class: 'plaque' },
      h('div', { class: 'row' }, h('h3', { style: { margin: 0 } }, 'Ruined foundation'), h('span', { class: 'spacer' }),
        h('button', { class: 'btn small ghost', 'aria-label': 'Close', onclick: () => { this.selPlot = null; this.togglePanel(null); } }, '✕')),
      h('p', { class: 'muted', style: { margin: '.3rem 0 .6rem' } }, `Clear the rubble to raise a tower here. You hold ${open} of ${total} plots; each claim costs more than the last.`),
      h('button', { class: 'btn gold wide', disabled: !g.canClaim(pl.x, pl.y), onclick: () => this.claim(pl) }, 'Claim plot', h('span', { class: 'cost' }, '⛁ ' + fmt(cost))));
  }

  // ---------- juice ----------
  // Coins from a kill fly up to the gold counter, which gives a little hop as they land (mobile tower defence staple).
  flyCoin(x, y, n = 1) {
    const g = this.game;
    if (g.free || g.puzzle || motionReduced(this.p.settings) || document.hidden || !this.el.goldBox?.isConnected) return;
    const now = performance.now();
    this.coinsLive = this.coinsLive || 0;
    if (this.coinsLive > 10 || now - (this.coinT || 0) < 60) return;
    this.coinT = now;
    const p = this.renderer.toScreen?.(x, y, 0); if (!p) return;
    const cr = this.canvas.getBoundingClientRect(), gr = this.el.goldBox.getBoundingClientRect();
    if (!gr.width) return;
    const sx = cr.left + p.x, sy = cr.top + p.y, tx = gr.left + 18, ty = gr.top + gr.height / 2;
    for (let i = 0; i < Math.min(5, n); i++) {
      const c = h('i', { class: 'coin-fly', 'aria-hidden': 'true' });
      document.body.append(c); this.coinsLive++;
      const jx = (Math.random() - 0.5) * 28, mx = (sx + tx) / 2 + jx, my = Math.min(sy, ty) - 40 - Math.random() * 40;
      const anim = c.animate([
        { transform: `translate(${sx + jx * 0.4}px, ${sy}px) scale(.6)`, opacity: 0.4 },
        { transform: `translate(${sx + jx}px, ${sy - 26}px) scale(1.1)`, opacity: 1, offset: 0.18 },
        { transform: `translate(${mx}px, ${my}px) scale(1)`, opacity: 1, offset: 0.55 },
        { transform: `translate(${tx}px, ${ty}px) scale(.55)`, opacity: 0.9 },
      ], { duration: 620 + i * 70, easing: 'cubic-bezier(.45,0,.55,1)', delay: i * 45 });
      const done = () => { c.remove(); this.coinsLive--; const b = this.el.goldBox; if (b) { b.classList.remove('bump'); void b.offsetWidth; b.classList.add('bump'); } };
      anim.onfinish = done; anim.oncancel = done;
    }
  }
  // A red pulse round the edge of the board when the horde breaks through.
  hurtFlash(k = 0.6) {
    if (motionReduced(this.p.settings)) return;
    if (!this.vigGuard.allow(performance.now() / 1000)) return;   // never more than three red pulses a second (DEC-082)
    let v = this.wrap.querySelector('.hurt-vig');
    if (!v) { v = h('div', { class: 'hurt-vig', 'aria-hidden': 'true' }); this.wrap.append(v); }
    v.style.setProperty('--k', String(Math.max(0.2, Math.min(1, k))));
    v.classList.remove('on'); void v.offsetWidth; v.classList.add('on');
  }

  // ---------- quick build (Kingdom Rush style) ----------
  // Tap an empty plot and the towers you can raise there open right beside it: tap one to see its reach on the field,
  // tap it again to build. The dock below still works as before; this saves a trip to the bottom of the screen.
  quickOk() { const g = this.game; return !this.tutorial && !g.auto && !g.over && !g.locked() && !g.drafting && !g.puzzle && !g.champ && !this.renderer.isWall; }
  openQuick(t) {
    const g = this.game;
    if (!this.quickOk() || !g.plotOpen(t.x, t.y) || g.towerAt(t.x, t.y)) return false;
    this.closeQuick(false);
    this.clearSelection(); if (this.panelMode === 'plot') this.togglePanel(null);
    const ids = TOWER_ORDER.filter((id) => !TOWERS[id].trap && (!g.bonus.unlockedTowers || g.bonus.unlockedTowers.has(id)) && g.isTowerUnlocked(id));
    if (!ids.length) return false;
    const el = h('div', { class: 'qb', role: 'menu', 'aria-label': 'Build a tower here' });
    const info = h('div', { class: 'qb-info' }, 'Tap a tower to see its reach');
    const grid = h('div', { class: 'qb-grid' + (ids.length > 6 ? ' many' : '') });
    const btns = {};
    for (const id of ids) {
      const cv = h('canvas'); drawIcon(cv, 'tower', id, { size: 34 });
      const b = h('button', { class: 'qb-btn', type: 'button', role: 'menuitem', 'aria-label': TOWERS[id].name, onclick: (e) => { e.stopPropagation(); this.quickPick(id); } }, cv, h('span', { class: 'qb-c' }));
      btns[id] = b; grid.append(b);
    }
    el.append(info, grid);
    for (const k of ['pointerdown', 'pointerup']) el.addEventListener(k, (e) => e.stopPropagation());
    this.wrap.append(el);
    this.quick = { x: t.x, y: t.y, el, btns, info, pick: null };
    this.refreshQuick(); this.placeQuick();
    audio.play('click');
    return true;
  }
  refreshQuick() {
    const q = this.quick, g = this.game;
    if (!q) return;
    for (const [id, b] of Object.entries(q.btns)) {
      const cost = g.buildCost(id), capped = g.towerCapReached(id), poor = g.gold < cost;
      b.classList.toggle('poor', poor); b.classList.toggle('capped', capped); b.classList.toggle('sel', q.pick === id);
      b.querySelector('.qb-c').textContent = q.pick === id ? '✓ Build' : capped ? 'Max' : g.freeSetup() ? 'Free' : fmt(cost);
      b.setAttribute('aria-label', t('sr.buildItem', { name: TOWERS[id].name, cost: b.querySelector('.qb-c').textContent }) + (poor && !capped ? t('sr.short') : ''));   // name, price, and whether you can pay (DEC-072)
    }
  }
  quickPick(id) {
    const q = this.quick, g = this.game;
    if (!q) return;
    if (g.towerCapReached(id)) { audio.play('error'); q.info.textContent = `Limit reached: ${g.towerCap(id)} ${TOWERS[id].name}s in this mode`; return; }
    if (q.pick === id) {
      const built = g.build(id, q.x, q.y);
      if (!built) { audio.play('error'); q.info.textContent = g.gold < g.buildCost(id) ? `Not enough gold: ${TOWERS[id].name} costs ${fmt(g.buildCost(id))}` : 'Cannot build here now'; return; }
      this.closeQuick();
      this.tutorial?.event('select');
      this.refreshAfford();
      return;
    }
    q.pick = id;
    this.placing = null;
    this.renderer.ghost = { type: id, x: q.x, y: q.y, ok: g.canBuild(id, q.x, q.y) };
    const d = TOWERS[id];
    q.info.replaceChildren(h('b', {}, d.name), ' · ', d.desc);
    audio.play('click');
    this.refreshQuick();
  }
  closeQuick(clearGhost = true) {
    if (!this.quick) return;
    this.quick.el.remove(); this.quick = null;
    if (clearGhost && !this.placing) this.renderer.ghost = null;
  }
  // Keep the menu beside its plot (the 3D camera can turn), above it when there is room, and always on screen.
  placeQuick() {
    const q = this.quick;
    if (!q) return;
    const g = this.game;
    if (g.towerAt(q.x, q.y) || !g.plotOpen(q.x, q.y) || g.over) { this.closeQuick(); return; }
    const p = this.renderer.toScreen?.(q.x + 0.5, q.y + 0.5, 0);
    if (!p) return;
    const W = this.wrap.clientWidth, H = this.wrap.clientHeight, el = q.el, w = el.offsetWidth, hh = el.offsetHeight, gap = Math.max(20, p.s * 1.0);
    let top = p.y - gap - hh; if (top < 6) top = Math.min(H - hh - 6, p.y + gap);
    const left = Math.max(6, Math.min(W - w - 6, p.x - w / 2));
    const k = Math.round(left) + '|' + Math.round(top);
    if (q.k !== k) { q.k = k; el.style.left = Math.round(left) + 'px'; el.style.top = Math.round(Math.max(6, top)) + 'px'; }
    if ((q.gold ?? -1) !== g.gold) { q.gold = g.gold; this.refreshQuick(); }
  }

  claim(pl) {
    const g = this.game;
    if (!g.claimPlot(pl.x, pl.y)) { audio.play('error'); return; }
    this.selPlot = null; this.togglePanel(null);
    // If a tower was waiting to be placed, drop it straight onto the new plot when affordable.
    if (this.placing && g.canBuild(this.placing, pl.x, pl.y)) {
      const built = g.build(this.placing, pl.x, pl.y);
      if (built) { this.placing = null; this.renderer.ghost = null; this.touchGhost = null; this.selected = built; this.panelMode = 'tower'; this.renderPanel(); }
    }
    if (!g.towerAt(pl.x, pl.y)) this.openQuick(pl);   // a fresh plot: offer the towers right there
    this.refreshAfford();
  }

  aimFor(id, x, y) {
    const A = ABILITIES[id], o = this.game.heroOrigin();
    if (A.arc) return { x, y, r: 0.3, cone: { ox: o.x, oy: o.y, arc: A.arc, range: A.range } };
    return { x, y, r: this.game.abilityRadius(id) };
  }

  // Castle abilities: Arrow Rain waits for a tap on the field; Boiling Oil fires at once.
  triggerAbility(id) {
    const g = this.game, A = ABILITIES[id];
    if (!g.abilityReady(id)) {
      if (g.phase !== 'wave') { toast(`${A.icon} ${A.name}: ${A.desc} Works during waves.`, { ms: 4500, key: 'abilinfo' }); return; }
      audio.play('error');
      this.fx.text(g.map.castle.x, g.map.castle.y - 1.2, `${A.name} recharging`, { color: '#ffb3a8', size: 0.26 });
      return;
    }
    if (A.aim && this.renderer.isWall && this.heroCtl) {
      // first person: an aimed art lands on the locked foe (or where you are looking) at once
      const pt = this.heroCtl.artPoint();
      if (!pt) { toast(`${A.icon} Look at the field to aim ${A.name}.`, { key: 'artaim' }); return; }
      if (g.useAbility(id, pt.x, pt.y)) this.tutorial?.event('ability');
      return;
    }
    if (A.aim) {
      this.aiming = this.aiming === id ? null : id;
      this.placing = null; this.renderer.ghost = null;
      if (this.aiming && this.renderer.hover) this.renderer.aim = this.aimFor(id, this.renderer.hover.x + 0.5, this.renderer.hover.y + 0.5);
      if (!this.aiming) this.renderer.aim = null;
      else this.fx.text(g.map.castle.x, g.map.castle.y - 1.2, A.aimHint || (A.range ? 'Tap a direction to fire' : 'Tap where to use it'), { color: '#ffffff', size: 0.24, life: 1.3 });
      this.refreshAfford();
      return;
    }
    g.useAbility(id);
  }

  towerPanel(t) {
    const g = this.game, def = TOWERS[t.type], s = t.stats || {};
    const close = h('button', { class: 'btn small ghost', 'aria-label': 'Close', title: `Close (${this.k('cancel')})`, onclick: () => this.clearSelection() }, '✕', kbd(this.k('cancel')));
    const title = def.name + (t.spec ? ` · ${def.specs[t.spec].name}` : '');
    const tierTxt = t.mastery ? `Tier 5 · Mastery ★${t.mastery}` : `Tier ${t.tier}`;
    const rows = [];
    const stat = (label, val) => rows.push(h('div', {}, h('span', {}, label), h('b', {}, val)));
    if (s.dmg) stat('Damage', fmt(s.dmg));
    if (s.rate) stat('Rate', s.rate.toFixed(2) + '/s');
    if (s.range && !def.trap) stat('Range', s.range.toFixed(1));
    if (s.splash) stat('Splash', s.splash.toFixed(1));
    if (s.chain) stat('Chains', s.chain);
    if (s.pierce) stat('Pierce', s.pierce);
    if (s.burn) stat('Burn', fmt(s.burn) + '/s');
    if (s.dps) stat('Beam', fmt(s.dps) + '/s');
    if (s.slow) stat('Slow', Math.round(s.slow * 100) + '%');
    if (s.income) stat('Income', fmt(s.income) + '/wave');
    if (s.soldiers) {
      stat('Soldiers', s.soldiers); stat('Soldier HP', fmt(s.soldierHp));
      stat('Holds foes', `+${Math.round((s.pin || 0) * 100)}% dmg taken`);
    }
    if (s.heatMax) stat('Spin-up', `×${(1 + s.heatMax * (t.heat || 0)).toFixed(1)} of ×${(1 + s.heatMax).toFixed(1)}`);
    if (s.poison) { stat('Poison', `${fmt(s.poison)}/s + ${(s.poisonPct * 100).toFixed(1)}% max HP, per stack`); stat('Stacks', `${s.poisonCap} · ${s.poisonTime.toFixed(1)}s`); }
    if (s.pull) stat('Pull', `${s.pull.toFixed(1)} tiles / pulse`);
    if (t.type === 'sanctum') { stat('Heals towers', `${(s.heal * 100).toFixed(1)}% / s`); stat('Heals wall', `${(s.wallHeal * 100).toFixed(2)}% / s`); if (s.ward) stat('Damage taken', `−${Math.round(s.ward * 100)}%`); }
    if (s.hex) stat('Hex', `+${Math.round(s.hex * 100)}% dmg taken · ${s.hexTime.toFixed(1)}s`);
    if (s.dispel) stat('Dispel', `pops bubbles, stops buffs ${s.dispel}s`);
    if (s.hexSpread) stat('Hex spreads', `${s.hexSpread} tiles · slows ${Math.round(s.hexSlow * 100)}%`);
    if (s.novaEvery) stat('Arcane Nova', `every ${s.novaEvery}th bolt`);
    if (s.fenceRange) {
      const links = (g.fences || []).filter((f) => f.a === t || f.b === t).length;
      stat('Arc Fence', links ? `${links} link${links > 1 ? 's' : ''} · ${fmt(TOWERS.tesla.fence.dmg * s.dmg * s.fenceMult)} / ${TOWERS.tesla.fence.every}s` : `no coil within ${s.fenceRange.toFixed(1)} tiles`);
    }
    if (s.multi > 1) stat('Shells / shots', String(s.multi));
    stat('Kills', fmt(t.kills)); stat('Dealt', fmt(t.dmg));
    stat('HP', `${Math.ceil(t.hp)}/${Math.round(t.maxHp)}`);
    if (t.high) stat('High ground', '+range');
    if (t.rally) {
      if (t.type === 'barracks') stat('Flagged plot', '+1 soldier, faster respawn');
      else stat('Flagged plot', '+20% rate');
    }
    const kids = [
      h('div', { class: 'panel-head' }, h('h3', {}, title), close),
      h('div', { class: 'muted' }, tierTxt, t.ally ? ` · Allied tower from ${t.ally} (${t.allyWaves} waves left)` : ''),
      h('p', { class: 'muted', style: { margin: '.25rem 0 .1rem', fontSize: '.88rem' } }, def.desc),
      h('div', { class: 'stat-grid' }, rows),
    ];
    if (t.tier >= TIER.max && MASTERY_PERKS[t.type]) {
      const stars = t.mastery || 0;
      kids.push(h('div', { class: 'section-label' }, `Mastery perks · ★${stars}`));
      kids.push(h('ul', { class: 'perk-list' }, MASTERY_PERKS[t.type].map((p, i) =>
        h('li', { class: stars >= PERK_STARS[i] ? 'on' : '' }, `${stars >= PERK_STARS[i] ? '★' : '☆'}${PERK_STARS[i]} ${p.name}: ${p.desc}`))));
      const hd = hardening(stars);
      kids.push(h('div', { class: 'muted', style: { fontSize: '.85rem', margin: '.2rem 0 0' } },
        `🛡 Hardening ${hd.n}/${TIER.harden.stars.length} (at ★${TIER.harden.stars.join(' · ★')}): each adds +${Math.round(TIER.harden.hp * 100)}% HP and −${Math.round(TIER.harden.resist * 100)}% damage taken.` +
        (hd.n ? ` Now +${Math.round((hd.hp - 1) * 100)}% HP, −${Math.round(hd.resist * 100)}% damage.` : '')));
    }
    if (t.ally) return h('div', { class: 'plaque' }, kids);
    if (t.type === 'barracks') {
      kids.push(h('div', { class: 'section-label' }, 'Rally flag'));
      kids.push(h('div', { class: 'muted' }, 'Tap any road tile in the ring to send your soldiers there. Held foes take extra damage from every tower, so plant the flag where your towers overlap.'));
    }
    if (!def.passive && !def.trap && t.type !== 'barracks') {
      kids.push(h('div', { class: 'section-label' }, 'Targeting'));
      kids.push(h('div', { class: 'seg', role: 'group' }, TARGET_MODES.map(([m, l]) => h('button', { 'aria-pressed': String(t.targetMode === m), onclick: () => { g.setTargeting(t, m); this.renderPanel(); } }, l))));
    }
    if (g.free) {
      if (g.freeSetup()) {
        kids.push(h('div', { class: 'section-label' }, 'Specialization · free to change before the stand begins'));
        kids.push(h('div', { class: 'spec-choice' }, Object.entries(def.specs).map(([id, sp]) =>
          h('button', { class: 'btn ' + (t.spec === id ? 'moss' : 'gold'), 'aria-pressed': String(t.spec === id), onclick: () => { g.setSpec(t, id); this.renderPanel(); } }, h('b', {}, sp.name), h('small', {}, sp.desc)))));
        kids.push(h('div', { class: 'row', style: { marginTop: '.5rem' } }, h('span', { class: 'spacer' }),
          h('button', { class: 'btn small red', onclick: () => { g.sell(t); this.clearSelection(); this.refreshAfford(); } }, 'Remove')));
      } else kids.push(h('p', { class: 'muted', style: { margin: '.5rem 0 0' } }, g.mode === 'endurance' ? 'Fully mastered. Everything is restored after each boss and every 150 foes.' : 'Fully mastered. In the stand nothing can be upgraded, mended or sold.'));
      return h('div', { class: 'plaque' }, kids);
    }
    if (g.puzzle) {
      kids.push(h('p', { class: 'muted', style: { margin: '.5rem 0 0' } }, `Tier ${t.tier} · siege towers cannot be upgraded.${t.high ? ' On a hill: double the high-ground range and damage.' : ' Hills give double the high-ground bonus in a siege.'}`));
      if (!g.started) kids.push(h('div', { class: 'row', style: { marginTop: '.5rem' } }, h('span', { class: 'spacer' }),
        h('button', { class: 'btn small red', onclick: () => { g.sell(t); this.clearSelection(); this.refreshAfford(); } }, `Remove · +${g.siegeCost(t.type)} pts`)));
      return h('div', { class: 'plaque' }, kids);
    }
    const acts = [];   // the buttons you act with stay pinned to the bottom of the menu so they never scroll out of reach
    if (t.tier === TIER.max - 1) {
      const cost = g.upgradeCost(t);
      kids.push(h('div', { class: 'section-label' }, `Choose a specialization · ⛁ ${fmt(cost)}`));
      kids.push(h('div', { class: 'spec-choice' }, Object.entries(def.specs).map(([id, sp]) =>
        h('button', { class: 'btn gold', disabled: !g.canSpec(t), onclick: () => { g.chooseSpec(t, id); this.renderPanel(); } }, h('b', {}, sp.name), h('small', {}, sp.desc)))));
    } else {
      const cost = g.upgradeCost(t);
      const lbl = t.tier >= TIER.max ? `Mastery ★${t.mastery + 1}` : `Upgrade to tier ${t.tier + 1}`;
      const pv = this.upgradePreview(t);
      if (pv) acts.push(h('div', { class: 'upg-preview' }, pv.map(([k, a, b]) => h('span', {}, `${k} `, h('b', {}, a), ' → ', h('b', { class: 'up' }, b)))));
      const maxN = t.tier >= TIER.max ? this.maxBuyable(t) : 0;
      acts.push(h('div', { class: 'row', style: { marginTop: '.3rem', flexWrap: 'nowrap' } },
        h('button', { class: 'btn gold wide', disabled: !g.canUpgrade(t), title: this.k('upgrade'), onclick: () => { g.upgrade(t); this.renderPanel(); } }, lbl, h('span', { class: 'cost' }, '⛁ ' + fmt(cost)), kbd(this.k('upgrade'))),
        t.tier >= TIER.max ? h('button', { class: 'btn gold max-btn', disabled: maxN < 2, title: `Buy as many Mastery stars as your gold allows (${this.k('max')})`, onclick: () => { this.buyMax(t); this.renderPanel(); } }, maxN >= 2 ? `+${maxN}★` : 'Max', kbd(this.k('max'))) : null));
    }
    const same = g.upgradableOf(t.type);
    if (same >= 2 && t.tier < TIER.max - 1) acts.push(h('div', { class: 'row', style: { marginTop: '.3rem' } },
      h('button', { class: 'btn small', title: `Upgrade every ${def.name} as far as your gold goes, cheapest first`, onclick: () => { const n = g.upgradeAllOf(t.type); if (n) toast(`Upgraded ${n} ${def.name}${n === 1 ? '' : 's'}`, { key: 'upall', ms: 1800 }); this.refreshAfford(); this.renderPanel(); } }, `Upgrade all ${def.name}s (${same})`)));
    const row = h('div', { class: 'row', style: { marginTop: '.5rem' } });
    if (t.hp < t.maxHp) {
      const rc = g.towerRepairCost(t);
      row.append(h('button', { class: 'btn small moss', disabled: !g.canRepair() || g.gold < rc, title: g.canRepair() ? `Repair (${this.k('repair')})` : 'Repairs happen between waves', onclick: () => { g.repairTower(t); this.renderPanel(); } }, `Repair ⛁ ${fmt(rc)}`, kbd(this.k('repair'))));
    }
    row.append(h('span', { class: 'spacer' }));
    const arming = this.sellArm && this.sellArm.t === t && performance.now() < this.sellArm.until;
    row.append(h('button', { class: 'btn small red' + (arming ? ' pulse' : ''), title: `Sell (${this.k('sell')})`, onclick: () => this.trySell(t) }, g.puzzle ? (g.started ? 'Siege under way' : `Remove · +${g.siegeCost(t.type)} pts`) : arming ? `Tap again to sell +${fmt(g.sellValue(t))}` : `Sell +${fmt(g.sellValue(t))}`, kbd(this.k('sell'))));
    acts.push(row);
    kids.push(h('div', { class: 'panel-actions' }, acts));
    return h('div', { class: 'plaque' }, kids);
  }

  // What the next upgrade changes, e.g. Damage 46 → 74. Specialization choices describe themselves.
  upgradePreview(t) {
    const g = this.game, s = t.stats || {};
    if (t.tier === TIER.max - 1 || t.ally) return null;
    const next = t.tier >= TIER.max ? { ...t, mastery: (t.mastery || 0) + 1 } : { ...t, tier: t.tier + 1 };
    let n; try { n = g.computeStats(next); } catch { return null; }
    const out = [];
    const add = (k, a, b, f = fmt) => { if (a != null && b != null && Math.abs(b - a) > 1e-6) out.push([k, f(a), f(b)]); };
    add('Damage', s.dmg, n.dmg); add('Beam', s.dps, n.dps); add('Burn', s.burn, n.burn); add('Income', s.income, n.income);
    add('Rate', s.rate, n.rate, (v) => v.toFixed(2)); add('Range', s.range, n.range, (v) => v.toFixed(1));
    if (t.type === 'barracks') add('Soldier HP', s.soldierHp, n.soldierHp);
    if (t.type === 'venom') add('Poison', s.poison, n.poison);
    return out.slice(0, 3);
  }
  // How many Mastery stars the current gold buys, without spending it.
  maxBuyable(t) {
    const g = this.game;
    let gold = g.gold, n = 0, m = t.mastery || 0;
    const disc = Math.min(0.6, g.discount() + g.bonus.masteryDiscount);
    while (n < 50) { const c = eco.masteryCost(t.type, m, disc); if (c > gold) break; gold -= c; m++; n++; }
    return n;
  }
  buyMax(t) {
    const g = this.game;
    let n = 0;
    while (t.tier >= TIER.max && g.canUpgrade(t) && n < 50) { g.upgrade(t); n++; }
    if (n > 1) this.fx.text(t.cx, t.cy - 1, `+${n}★`, { color: '#ffd666', size: 0.36, bold: true });
    return n;
  }
  // ---------------- undo (v1.61) ----------------
  offerUndo() {
    const g = this.game;
    if (g.auto || !this.alive) return;
    const info = g.undoInfo();
    if (!info) return;
    document.querySelectorAll('#toasts .toast[data-key="undo"]').forEach((n) => n.remove());
    const name = TOWERS[info.type].name, verb = info.kind === 'build' ? 'Built' : info.kind === 'sell' ? 'Sold' : 'Upgraded';
    this.undoAt = performance.now();
    toast(h('span', { class: 'undo-toast' }, `${verb} ${name}`, h('button', { class: 'btn small', 'aria-label': `Undo: ${verb.toLowerCase()} ${name}`, title: 'Ctrl+Z', onclick: () => this.doUndo() }, 'Undo')), { key: 'undo', ms: UNDO.seconds * 1000 });
  }
  doUndo() {
    const g = this.game;
    // A siege keeps a deep stack and no clock; everything else gets a few seconds of real time, whatever the game speed.
    if (!g.puzzle && (!this.undoAt || performance.now() - this.undoAt > UNDO.seconds * 1000 + 300)) return false;
    const info = g.undoInfo();
    if (!info || !g.undo()) return false;
    document.querySelectorAll('#toasts .toast[data-key="undo"]').forEach((n) => n.remove());
    this.clearSelection?.(false);
    this.refreshAfford(); this.renderPanel?.();
    audio.play('sell');
    toast(`Undone: ${info.kind === 'build' ? 'build' : info.kind === 'sell' ? 'sale' : 'upgrade'} of ${TOWERS[info.type].name}`, { key: 'undone', ms: 1600 });
    if (g.puzzle && g.undoInfo()) this.undoAt = performance.now();
    return true;
  }

  // Selling a well-built tower takes two taps (or two presses of S), so a stray key can't wipe out a ★10 tower.
  trySell(t) {
    if (this.game.puzzle) { if (this.game.sell(t)) { this.clearSelection?.(false); this.refreshAfford(); this.renderPanel(); } return; }
    const g = this.game, worth = t.invested >= 250 || t.tier >= TIER.max - 1;
    const armed = this.sellArm && this.sellArm.t === t && performance.now() < this.sellArm.until;
    if (worth && !armed && !(t.fresh && g.phase === 'build')) {
      this.sellArm = { t, until: performance.now() + 2500 };
      this.renderPanel();
      this.fx.text(t.cx, t.cy - 0.9, 'Sell? Tap again', { color: '#ffb3a8', size: 0.26 });
      setTimeout(() => { if (this.sellArm?.t === t) { this.sellArm = null; if (this.selected === t) this.renderPanel(); } }, 2600);
      return false;
    }
    this.sellArm = null;
    g.sell(t); this.clearSelection();
    return true;
  }

  warPanel() {
    const g = this.game;
    const W = g.weaponStats();
    const close = h('button', { class: 'btn small ghost', 'aria-label': 'Close', onclick: () => this.togglePanel(null) }, '✕');
    const canRep = g.canRepair();
    const kids = [h('div', { class: 'panel-head' }, h('h3', {}, 'War Room'), close)];
    kids.push(h('div', { class: 'section-label' }, canRep ? 'Repairs' : g.mod.norepair ? 'Repairs are disabled (No Repairs)' : 'Repairs open between waves'));
    const wc = g.wallRepairCost(), cc = g.castleRepairCost();
    kids.push(h('div', { class: 'armory-row' }, h('div', {}, 'Wall', h('small', {}, `${Math.ceil(g.wall.hp)} / ${Math.round(g.wall.maxHp)}`)),
      h('button', { class: 'btn small moss', disabled: !canRep || g.wall.hp >= g.wall.maxHp || g.gold < 1, onclick: () => { g.repairWall(); this.renderPanel(); } }, g.wall.hp >= g.wall.maxHp ? 'Full' : wc > g.gold ? `Patch ⛁ ${fmt(g.gold)}` : `Repair ⛁ ${fmt(wc)}`)));
    kids.push(h('div', { class: 'armory-row' }, h('div', {}, 'Keep', h('small', {}, `${Math.ceil(g.castle.hp)} / ${Math.round(g.castle.maxHp)}`)),
      h('button', { class: 'btn small moss', disabled: !canRep || g.castle.hp >= g.castle.maxHp || g.gold < 1, onclick: () => { g.repairCastle(); this.renderPanel(); } }, g.castle.hp >= g.castle.maxHp ? 'Full' : cc > g.gold ? `Patch ⛁ ${fmt(g.gold)}` : `Repair ⛁ ${fmt(cc)}`)));
    const damaged = g.towers.filter((t) => t.hp < t.maxHp && !t.ally);
    if (damaged.length) {
      const total = damaged.reduce((a, t) => a + g.towerRepairCost(t), 0);
      kids.push(h('div', { class: 'armory-row' }, h('div', {}, `Towers`, h('small', {}, `${damaged.length} damaged`)),
        h('button', { class: 'btn small moss', disabled: !canRep, onclick: () => { g.repairAllTowers(); this.renderPanel(); } }, `Repair all ⛁ ${fmt(total)}`)));
    }
    if (g.repairKits) kids.push(h('button', { class: 'btn small blue wide', disabled: g.wall.hp >= g.wall.maxHp, onclick: () => { g.useRepairKit(); this.renderPanel(); } }, `Use Repair Kit (${g.repairKits})`));
    if (!g.mod.norepair) kids.push(h('label', { class: 'toggle-row' }, h('input', { type: 'checkbox', checked: !!this.p.settings.autoRepair, onchange: (ev) => { this.p.settings.autoRepair = ev.target.checked; saveProfile(this.p); if (ev.target.checked) { this.autoRepair(); this.renderPanel(); } } }),
      h('span', {}, 'Auto-repair the wall and keep after every wave')));
    kids.push(h('div', { class: 'section-label' }, `Armory · ${WEAPONS[g.weapon.id].name}`));
    kids.push(h('div', { class: 'stat-grid' },
      h('div', {}, h('span', {}, 'Damage'), h('b', {}, fmt(W.dmg))), h('div', {}, h('span', {}, 'Reload'), h('b', {}, W.reload.toFixed(2) + 's')),
      h('div', {}, h('span', {}, 'Quiver'), h('b', {}, W.ammo)), h('div', {}, h('span', {}, 'Crit'), h('b', {}, Math.round(W.crit * 100) + '%'))));
    for (const [stat, a] of Object.entries(ARMORY)) {
      const c = g.armoryCost(stat);
      const maxed = !Number.isFinite(c);
      kids.push(h('div', { class: 'armory-row' }, h('div', {}, `${a.name} · lv ${g.weapon.lv[stat]}`, h('small', {}, a.desc)),
        h('button', { class: 'btn small gold', disabled: maxed || g.gold < c || g.phase !== 'build', onclick: () => { g.buyArmory(stat); this.renderPanel(); } }, maxed ? 'Max' : `⛁ ${fmt(c)}`)));
    }
    if (g.phase !== 'build') kids.push(h('p', { class: 'muted' }, 'Armory upgrades open between waves.'));
    if (g.bonus.quartermaster > 0 && !g.free && !g.puzzle) {
      kids.push(h('div', { class: 'section-label' }, 'Quartermaster'));
      kids.push(h('div', { class: 'armory-row' }, h('div', {}, 'Weapon & castle arts', h('small', {}, g.phase === 'build' ? 'Change them for the next wave. Armory levels stay.' : 'Open between waves.')),
        h('button', { class: 'btn small gold', disabled: !g.canSwapKit(), onclick: () => this.openQuartermaster() }, 'Change')));
    }
    // Battle report: who has done the work so far this run (towers by type, your own weapon, the garrison).
    const src = [...Object.entries(g.stats.dmgByTower || {}), ['hero', g.stats.heroDmg || 0], ['troops', g.stats.troopDmg || 0]].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
    const dmgAll = src.reduce((a, [, v]) => a + v, 0);
    if (dmgAll > 0) {
      kids.push(h('div', { class: 'section-label' }, `Battle report · ${fmt(g.stats.kills)} foes${g.stats.champions ? ` · 🏆 ${g.stats.champions}` : ''}`));
      kids.push(h('div', { class: 'battle-report' }, src.slice(0, 7).map(([k, v]) => h('div', { class: 'hbar' },
        h('span', {}, k === 'hero' ? 'You' : k === 'troops' ? 'Garrison' : (TOWERS[k]?.name || k)), bar(v / dmgAll, k === 'hero' ? 'gold' : k === 'troops' ? 'moss' : 'blue'),
        h('b', {}, Math.round((100 * v) / dmgAll) + '%')))));
    }
    const boons = Object.entries(g.boons).filter(([, n]) => n > 0);
    if (boons.length) {
      kids.push(h('div', { class: 'section-label' }, 'Boons'));
      kids.push(h('div', { class: 'bless-list' }, boons.map(([id, n]) => h('div', { class: 'bless-row boon-' + BOON_BY_ID[id].rarity },
        h('b', {}, BOON_BY_ID[id].name + (n > 1 ? ' ×' + n : '')), h('small', {}, BOON_BY_ID[id].desc + (n > 1 ? ` Taken ${n} times: it stacks.` : ''))))));
    } else kids.push(h('div', { class: 'section-label' }, 'Boons'), h('p', { class: 'muted' }, 'No boons yet. You choose one every few waves and after each boss.'));
    const bless = blessingRows(g.bonus);
    kids.push(h('div', { class: 'section-label' }, 'Blessings on this run'));
    kids.push(bless.length ? h('div', { class: 'bless-list' }, bless.map((r) => h('div', { class: 'bless-row' }, h('span', { class: 'bi' }, r.icon), h('small', {}, r.text))))
      : h('p', { class: 'muted' }, 'None yet. The Keep, Dynasty perks and Realm gifts all add permanent blessings to every run.'));
    return h('div', { class: 'plaque' }, kids);
  }

  // The Quartermaster freezes the clock while you choose, so the build timer cannot start a wave under the menu.
  openQuartermaster() {
    const g = this.game, was = this.paused;
    if (!was) { this.paused = true; audio.setPaused(true); }
    swapKitBox(this.app, g, () => this.refreshKit(), () => { if (!was && this.alive) { this.paused = false; audio.setPaused(false); this.last = performance.now(); } });
  }

  // ---------------- garrison ----------------
  garSig() {
    const G = this.game.garrison;
    return Math.floor(G.valor) + '/' + Math.floor(G.muster) + '/' + G.units.map((u) => u.kind[0] + u.state[0] + Math.round((u.hp / u.maxHp) * 10) + u.rank).join('') + '/' + G.queue.map((q) => q.kind[0] + Math.floor(q.t * 2)).join('') + '/' + G.stance + G.auto;
  }

  troopIcon(kind, size = 38) {
    const key = kind + size;
    if (!this.iconCache[key]) { const cv = document.createElement('canvas'); drawIcon(cv, 'troop', kind, { size }); this.iconCache[key] = cv.toDataURL(); }
    return h('img', { class: 'gar-ico', src: this.iconCache[key], width: size, height: size, alt: '' });
  }

  deployToggle() {
    const g = this.game;
    if (g.phase !== 'wave') { toast('Troops go out when a wave begins. With Auto on, they march by themselves.', { key: 'gardeploy' }); return; }
    const out = g.garrison.units.some((u) => u.state === 'out');
    if (out) { g.recallAll(); this.fx.text(g.map.castle.x, g.map.castle.y - 1.4, 'Fall back!', { color: '#ffd666', size: 0.3 }); }
    else if (g.deployAll()) { audio.play('rally'); this.fx.text(g.map.castle.x, g.map.castle.y - 1.4, 'Troops, forward!', { color: '#ffd666', size: 0.3 }); }
    this.renderPanel();
  }

  garrisonPanel() {
    const g = this.game, G = g.garrison;
    const close = h('button', { class: 'btn small ghost', 'aria-label': 'Close', onclick: () => this.togglePanel(null) }, '✕');
    const used = g.troopSlotsUsed(), max = g.troopSlotsMax();
    const kids = [h('div', { class: 'panel-head' }, h('h3', {}, 'Garrison'), close)];
    kids.push(h('div', { class: 'stat-grid' },
      h('div', { title: 'Troop slots in use' }, h('span', {}, 'Slots'), h('b', {}, `${used} / ${max}`)),
      h('div', { title: 'Valor is earned from points and cleared waves. Elite troops cost it, and so do promotions (★ in the roster).' }, h('span', {}, '⚜ Valor'), h('b', {}, Math.floor(G.valor))),
      h('div', {}, h('span', {}, 'In the field'), h('b', {}, G.units.filter((u) => u.state !== 'reserve').length)),
      h('div', {}, h('span', {}, 'In the keep'), h('b', {}, G.units.filter((u) => u.state === 'reserve').length))));
    const need = g.musterNeed();
    kids.push(h('div', { class: 'gar-muster', title: 'Every kill fills the Muster (your own shots count triple). When it fills, a free recruit marches in.' },
      h('div', { class: 'barlabel' }, h('span', {}, G.full ? 'Muster full: free a slot for a recruit' : 'Muster · free recruit'), h('span', {}, `${Math.min(need, Math.floor(G.muster))} / ${need}`)),
      bar(Math.min(1, G.muster / need), 'gold')));
    kids.push(h('div', { class: 'section-label' }, 'Orders'));
    kids.push(h('div', { class: 'seg', role: 'group', 'aria-label': 'Stance' },
      h('button', { 'aria-pressed': String(G.stance === 'hunt'), title: 'Troops seek foes anywhere along the road', onclick: () => { g.setStance('hunt'); this.renderPanel(); } }, '⚔ Hunt'),
      h('button', { 'aria-pressed': String(G.stance === 'guard'), title: 'Troops stay near the castle gate', onclick: () => { g.setStance('guard'); this.renderPanel(); } }, '🛡 Guard')));
    kids.push(h('label', { class: 'toggle-row' }, h('input', { type: 'checkbox', checked: G.auto, onchange: (ev) => { g.setAuto(ev.target.checked); this.renderPanel(); } }),
      h('span', {}, 'Auto: march out each wave, fall back when hurt, return when healed')));
    const out = G.units.some((u) => u.state === 'out');
    const tend = g.tendCost();
    kids.push(h('div', { class: 'row gar-orders' },
      h('button', { class: 'btn small gold', disabled: !G.units.length, onclick: () => this.deployToggle() }, out ? 'Recall all' : 'Deploy all', kbd(this.k('deploy'))),
      h('button', { class: 'btn small moss', disabled: tend <= 0 || g.gold < tend, title: 'Mend every wounded troop in the keep right now', onclick: () => { if (g.tendWounds()) audio.play('repair'); this.renderPanel(); } }, tend > 0 ? `Tend wounds ⛁ ${fmt(tend)}` : 'All healthy')));
    // training
    kids.push(h('div', { class: 'section-label' }, 'Train'));
    for (const kind of TROOP_ORDER) {
      const D = TROOPS[kind], c = g.troopCost(kind), why = g.trainBlock(kind);
      const label = why === 'keep' ? '🔒 Keep' : why === 'wave' ? `Wave ${D.unlockWave}` : why === 'slots' ? 'Full' : why === 'queue' ? 'Queue full' : why === 'nomend' ? 'No repairs' : why === 'locked' ? 'Closed'
        : g.freeSetup() ? 'Free' : `⛁ ${fmt(c.gold)}${c.valor ? ` ⚜${c.valor}` : ''}`;
      const poor = why === 'gold' || why === 'valor';
      const stats = D.repair ? `Mends ${Math.round(D.repair * 100)}%/s` : D.heal ? `Heals ${Math.round(D.heal * 100)}%` : `${D.ranged ? 'Range ' + D.range : 'Melee'}${D.air ? ' · hits flyers' : ''}`;
      kids.push(h('div', { class: 'gar-row' + (why === 'keep' || why === 'wave' ? ' locked' : '') },
        this.troopIcon(kind),
        h('div', { class: 'gar-info' }, h('b', {}, D.name, D.slots > 1 ? h('small', {}, ` ×${D.slots} slots`) : null), h('small', { title: D.desc }, `${D.role} · ${stats} · ${D.train}s`)),
        h('button', { class: 'btn small ' + (poor ? 'ghost' : 'gold'), disabled: (!!why && !poor) || why === 'locked' || why === 'nomend', title: D.desc, onclick: () => { if (g.trainTroop(kind)) audio.play('build'); else audio.play('error'); this.renderPanel(); } }, label)));
    }
    if (G.queue.length) {
      kids.push(h('div', { class: 'section-label' }, 'Training'));
      G.queue.forEach((q, i) => {
        const D = TROOPS[q.kind], f = i === 0 ? Math.min(1, q.t / D.train) : 0;
        kids.push(h('div', { class: 'gar-row' }, this.troopIcon(q.kind, 28),
          h('div', { class: 'gar-info' }, h('b', {}, D.name), bar(f, 'moss')),
          h('button', { class: 'btn small ghost', 'aria-label': 'Cancel and refund', title: 'Cancel and refund', onclick: () => { g.cancelTrain(i); this.renderPanel(); } }, '✕')));
      });
    }
    // roster
    if (G.units.length) {
      kids.push(h('div', { class: 'section-label' }, `Roster (${G.units.length})`));
      const order = [...G.units].sort((a, b) => b.rank - a.rank || b.kills - a.kills);
      for (const u of order) {
        const D = TROOPS[u.kind], f = u.hp / u.maxHp;
        const state = u.state === 'out' ? 'In the field' : u.state === 'back' ? 'Falling back' : f < 0.999 ? 'Healing' : 'Ready';
        const stars = '★'.repeat(u.rank) || '';
        kids.push(h('div', { class: 'gar-row' },
          this.troopIcon(u.kind, 30),
          h('div', { class: 'gar-info' },
            h('b', {}, D.name, stars ? h('span', { class: 'rankpips', title: GARRISON.rankNames[u.rank] }, ' ' + stars) : null, h('small', {}, ` ${u.kills} kills`)),
            bar(f, f > 0.5 ? 'moss' : f > 0.25 ? 'gold' : ''), h('small', {}, state)),
          h('div', { class: 'gar-btns' },
            u.state === 'out'
              ? h('button', { class: 'btn small', title: 'Call this troop back to the keep to heal', onclick: () => { g.recallTroop(u); this.renderPanel(); } }, 'Recall')
              : h('button', { class: 'btn small', disabled: g.phase !== 'wave', title: 'Send this troop out', onclick: () => { g.deployTroop(u); this.renderPanel(); } }, 'Send'),
            g.commendCost(u) ? h('button', { class: 'btn small ' + (G.valor >= g.commendCost(u) ? 'gold' : 'ghost'), disabled: G.valor < g.commendCost(u), title: `Promote to ${GARRISON.rankNames[u.rank + 1]} now for ⚜${g.commendCost(u)} Valor`, onclick: () => { if (g.commendTroop(u)) audio.play('trained'); else audio.play('error'); this.renderPanel(); } }, `★ ⚜${g.commendCost(u)}`) : null,
            u.state === 'reserve' && !g.locked() ? h('button', { class: 'btn small ghost', 'aria-label': 'Dismiss', title: `Dismiss: frees the slot${u.paid ? ` and returns ⛁ ${Math.floor(u.paid * GARRISON.dismissRefund)}` : ''}`, onclick: async () => { if (u.rank >= 1 && !(await confirmBox(`Dismiss this ${GARRISON.rankNames[u.rank]} ${D.name}?`, 'Dismiss', true))) return; g.dismissTroop(u); this.renderPanel(); } }, '🗑') : null)));
      }
    }
    return h('div', { class: 'plaque gar-panel' }, kids);
  }

  // Draft mode: three tower cards, pick one. Shown after any boon choice.
  showDraft() {
    const g = this.game;
    if (!g.draft?.offer || this.draftModal || this.boonModal || g.boonOffer) return;
    const pick = (id) => { g.chooseDraft(id); this.draftModal.close(); this.draftModal = null; this.refreshAfford(); };
    const cards = g.draft.offer.map((id, i) => {
      const S = DRAFT_SPECIALS[id];
      if (S) return h('button', { class: 'boon rare draft-card special', 'data-pick': true, 'aria-keyshortcuts': String(i + 1), style: { animationDelay: i * 0.07 + 's' }, onclick: () => pick(id) },
        h('span', { class: 'draft-sp', 'aria-hidden': 'true' }, S.icon), h('span', { class: 'r' }, 'SPECIAL ORDER'), h('span', { class: 'n' }, S.name),
        h('span', { class: 'd' }, id === 'sp_chest' ? `+⛁ ${S.gold(g.wave)} for the treasury.` : S.desc));
      const cv = h('canvas'); drawIcon(cv, 'tower', id, { size: 56 });
      const have = g.draft.hand[id] || 0;
      return h('button', { class: 'boon common draft-card', 'data-pick': true, 'aria-keyshortcuts': String(i + 1), style: { animationDelay: i * 0.07 + 's' }, onclick: () => pick(id) },
        cv, h('span', { class: 'n' }, TOWERS[id].name), h('span', { class: 'd' }, TOWERS[id].desc), have ? h('span', { class: 'stk' }, `In hand: ${have}`) : null);
    });
    this.draftModal = modal([h('h2', {}, 'Draft a tower'), h('p', { class: 'muted' }, 'Each card lets you build one tower of that kind, free. Gold buys upgrades, plots, repairs and troops.'), h('div', { class: 'boons' }, cards)], { wide: true, dismiss: false });
  }

  // An offer at the gate (living.js): two answers. Closing the card leaves the offer waiting until the wave is called.
  showEncounter(force = false) {
    const g = this.game;
    if (!g.encounter || this.encModal || g.phase !== 'build') return;
    if (!force && (this.boonModal || this.draftModal || g.boonOffer)) { setTimeout(() => this.showEncounter(), 900); return; }
    const o = g.encounter, E = ENCOUNTERS[o.id];
    const label = (x) => (typeof x === 'function' ? x(o.cost || o.gain) : x);
    const go = (c) => {
      if (!g.resolveEncounter(c)) { toast(`Not enough gold (⛁ ${fmt(o.cost)})`); return; }
      this.encModal?.close(); this.encModal = null;
      if (c === 'a') { audio.play('coin'); this.pop(`${E.icon} ${E.name}: done`); }
      if (g.boonOffer) setTimeout(() => this.showBoons(), 250);
    };
    const short = o.cost && g.gold < o.cost;
    this.encModal = modal([
      h('div', { class: 'enc-head' }, h('span', { class: 'enc-ico', 'aria-hidden': 'true' }, E.icon), h('h2', {}, E.name)),
      h('p', { class: 'muted' }, E.text),
      h('div', { class: 'enc-choices' },
        h('button', { class: 'btn gold', 'data-pick': true, 'aria-keyshortcuts': '1', disabled: short, onclick: () => go('a') }, label(E.a), short ? h('small', {}, ` (you have ⛁ ${fmt(Math.floor(g.gold))})`) : null),
        h('button', { class: 'btn', 'data-pick': true, 'aria-keyshortcuts': short ? '1' : '2', onclick: () => go('b') }, label(E.b))),
      h('p', { class: 'muted', style: { fontSize: '.8rem', margin: '.5rem 0 0' } }, 'Close this to decide later: the offer waits until you call the wave.'),
    ], { onClose: () => { this.encModal = null; } });
  }

  showBoons() {
    const g = this.game;
    if (!g.boonOffer || this.boonModal) return;
    const pick = (id) => { g.chooseBoon(id); this.boonModal.close(); this.boonModal = null; this.refreshAfford(); this.tutorial?.event('boon'); if (!g.boonOffer) setTimeout(() => this.showDraft(), 250); };
    const cards = g.boonOffer.map((id, i) => {
      const b = BOON_BY_ID[id];
      const have = g.boon(id);
      return h('button', { class: 'boon ' + b.rarity, 'data-pick': true, 'aria-keyshortcuts': String(i + 1), style: { animationDelay: i * 0.07 + 's' }, onclick: () => pick(id) },
        h('span', { class: 'r' }, b.rarity.toUpperCase() + (b.mode === 'warrior' ? ' · ⚔ WARRIOR' : '')), h('span', { class: 'n' }, b.name), h('span', { class: 'd' }, b.desc),
        have ? h('span', { class: 'stk' }, `You have ${have}/${b.stack}`) : null);
    });
    const reroll = g.rerolls > 0 ? h('button', { class: 'btn small ghost', onclick: () => { g.rerollBoons(); this.boonModal.close(); this.boonModal = null; this.showBoons(); } }, `Reroll (${g.rerolls})`) : null;
    this.boonModal = modal([h('h2', {}, 'Choose a boon'), h('p', { class: 'muted' }, 'It lasts for the rest of this run.'), h('div', { class: 'boons' }, cards), reroll], { wide: true, dismiss: false });
  }

  async pause(auto = false) {
    if (this.paused || this.game.over) return;
    this.paused = true; audio.setPaused(true);
    const g = this.game;
    const canSave = g.phase === 'build';
    const m = modal([
      h('h2', {}, 'Paused'),
      h('p', { class: 'muted' }, `Wave ${g.wave} · Score ${fmt(g.score)} · ${g.stats.kills} kills`),
      this.pauseFacts(),
      h('div', { class: 'grid' },
        h('button', { class: 'btn gold big', onclick: () => m.close() }, 'Resume'),
        h('button', { class: 'btn', onclick: () => { m.close(); this.app.openSettings(true); } }, 'Settings'),
        h('button', { class: 'btn', onclick: () => { m.close(); this.foeGuide(true); } }, '👁 Foes'),
        h('button', { class: 'btn', onclick: () => { m.close(); this.showHelp(); } }, 'How to play'),
        canSave ? h('button', { class: 'btn blue', onclick: () => { this.save(); const g = this.game; m.close(); this.app.exitToHome(); this.app.syncRealm(g).then(() => this.app.refreshOnline()); } }, 'Save and quit') : h('p', { class: 'muted' }, 'You can save and quit between waves.'),
        h('button', { class: 'btn red', onclick: async () => { m.close(); if (await confirmBox('End this run now? You keep the Renown you have earned.', 'End run', true)) { this.game.gameOver(); } else this.pause(); } }, 'End run'),
        !this.opts.tutorial && !g.puzzle ? h('button', { class: 'btn', onclick: async () => { m.close(); if (await confirmBox('Start this run over from the beginning, with the same setup? This attempt is not recorded.', '↻ Restart', true)) this.restart(); else this.pause(); } }, '↻ Restart') : null,
      ),
    ], { onClose: () => { this.paused = false; audio.setPaused(false); this.last = performance.now(); } });
    this.pauseModal = m;
  }

  // v1.61: what this wave has done so far and the last few foes to get through, for the pause menu.
  pauseFacts() {
    const g = this.game, st = g.stats, m = st.waveMark;
    const rows = [];
    if (m && g.phase === 'wave') rows.push(h('div', { class: 'muted' }, `This wave so far: ${fmt(st.kills - m.kills)} defeated, ${fmt(st.leaks - m.leaks)} through the gate, ${fmt(Math.round(st.goldEarned - m.gold))} gold earned, ${fmtTimeShort(st.time - m.time)} in.`));
    else rows.push(h('div', { class: 'muted' }, `The run so far: ${fmt(st.leaks)} through the gate, ${fmt(Math.round(st.goldEarned))} gold earned, ${fmtTimeShort(st.time)} played.`));
    const rl = st.recentLeaks || [];
    if (rl.length) rows.push(h('div', { class: 'pause-leaks' }, h('b', {}, 'Last through the gate'), h('ul', {}, [...rl].reverse().map((r) => h('li', {}, `Wave ${r.wave}: ${r.name}${r.boss ? ' (boss)' : r.air ? ' (flyer)' : ''}, ${fmt(r.dmg)} damage`)))));
    return h('div', { class: 'pause-facts' }, rows);
  }

  showHelp() {
    this.paused = true; audio.setPaused(true);
    const K = (k, d) => [h('span', { class: 'kbd' }, k), h('span', {}, d)];
    // v1.70.1 (DEC-055): the list is built from the keymap, so a rebound key shows as the player set it.
    const map = resolveKeymap(this.p.settings.keys), g = this.game;
    const abil = g.loadout.flatMap((id, i) => K(keysLabel(map['art' + (i + 1)]), `${ABILITIES[id].name}: ${ABILITIES[id].desc}`));
    const towers = TOWER_ORDER.map((id, i) => (map['tower' + (i + 1)] || [])[0]).filter(Boolean).map(keyLabel).join(' ');
    const rows = (group) => ACTIONS.filter((a) => a.ctx === (group === 'warrior' ? 'warrior' : 'battle') && a.group === group).flatMap((a) => K(keysLabel(map[a.id]), actionLabel(a.id)));
    modal([
      h('h2', {}, 'How to play'),
      h('p', {}, 'Towers stand on stone plots beside the road. You start with a few; tap rubble to claim more, each claim dearer than the last. With limited plots, upgrades and the right mix win: at tier 4 choose a specialization, then keep buying Mastery stars.'),
      h('p', {}, 'Each wave may bring a threat (' + Object.values(THREATS).map((t) => t.name).join(', ') + '). The next-wave banner shows it with a counter tip: adapt your towers. Tap any foe in the banner to see what it does.'),
      h('p', {}, 'Click or tap enemies to shoot your own weapon. Aim at heads for headshots. Hold to charge a piercing power shot. Hits build your combo; misses break it. Your own kills earn bonus gold and double points. On a touch screen a quick tap during a wave always shoots, so menus never pop up by accident: hold a tower to open its menu mid-wave.'),
      h('p', {}, 'The Garrison trains troops with gold and time. Elite troops also cost Valor, which you earn from points (combos and your own kills pay most). Troops fight where you send them, level up as they win, and are gone for good if they fall. Pull the wounded back, or keep a Cleric close.'),
      h('p', {}, 'Leaking enemies hit the wall first, then the keep. Flyers skip the road and the wall, so build anti-air. Between waves: repair, upgrade your weapon in the War Room, and start early for bonus gold.'),
      h('h3', {}, t('keys.title')),
      h('div', { class: 'keys-table' },
        ...abil,
        ...K(towers || '—', 'Pick a tower to build, in build-bar order'),
        ...rows('cursor'), ...rows('battle'), ...rows('view'), ...(g.champ ? rows('warrior') : [])),
      h('p', { class: 'muted small-print' }, 'Change any key in Settings › Controls.'),
      h('h3', {}, t('pad.title')), h('p', { class: 'muted small-print' }, t('pad.help')),
    ], { onClose: () => { this.paused = false; audio.setPaused(false); this.last = performance.now(); } });
  }

  onGameOver(summary) {
    clearRun(runSlot(summary.mode));
    if (summary.victory) {
      audio.play('achievement');
      this.banner('Sprint complete!', `${clockText(summary.clock)} on the clock`, 'clear', 2600);
    } else {
      audio.play('gameover'); buzz('gameOver');
      this.banner('The keep has fallen', summary.mode === 'laststand' || summary.mode === 'endurance' ? `Held for ${clockText(summary.clock)} · ${fmt(summary.kills)} foes` : summary.mode === 'gauntlet' ? `Stage ${summary.stage} · wave ${summary.wave} · ${fmt(summary.score)} points` : `Wave ${summary.wave} · ${fmt(summary.score)} points`, 'boss', 2600);
    }
    this.fx.shake(0.5, 0.8);
    setTimeout(() => { this.destroy(); this.app.finishRun(summary); }, 2200);
  }

  // ---------------- input ----------------
  bindInput() {
    const cv = this.canvas;
    // #board and #panel outlive a run, so every listener on them is tied to this session and removed in destroy().
    // (Without this each new run stacked another set, and stale handlers from finished runs kept answering taps.)
    const ac = this.inputAc = new AbortController();
    const opt = { signal: ac.signal };
    const world = (e) => { const r = cv.getBoundingClientRect(); return this.renderer.toWorld(e.clientX - r.left, e.clientY - r.top); };
    const tileOf = (w) => ({ x: Math.floor(w.x), y: Math.floor(w.y) });
    // Right-click backs out of what you are doing, but never pauses: a long press on a phone raises this event too, and the pause
    // screen used to appear on top of the tower menu that the same hold had just opened.
    cv.addEventListener('contextmenu', (e) => { e.preventDefault(); this.cancel(false); }, opt);
    // A panel rebuilt between finger-down and finger-up eats the tap (the button vanishes under the finger).
    // Hold rebuilds off while any press on the panel is in flight, and for a moment after it lifts.
    const panelEl = document.getElementById('panel');
    this.panelPressUntil = 0;
    panelEl.addEventListener('pointerdown', () => { this.panelPressUntil = performance.now() + 2500; }, { capture: true, signal: ac.signal });
    const lift = () => { this.panelPressUntil = performance.now() + 350; };
    panelEl.addEventListener('pointerup', lift, { capture: true, signal: ac.signal });
    panelEl.addEventListener('pointercancel', lift, { capture: true, signal: ac.signal });
    panelEl.addEventListener('pointerleave', lift, { capture: true, signal: ac.signal });
    cv.addEventListener('pointermove', (e) => {
      const w = world(e); const t = tileOf(w);
      this.renderer.hover = t;
      if (this.placing && e.pointerType === 'mouse') this.renderer.ghost = { type: this.placing, x: t.x, y: t.y, ok: this.game.canBuild(this.placing, t.x, t.y) };
      if (this.charge) { this.charge.x = w.x; this.charge.y = w.y; }
      if (this.aiming) this.renderer.aim = this.aimFor(this.aiming, w.x, w.y);
    }, opt);
    cv.addEventListener('pointerleave', () => { this.renderer.hover = null; if (this.placing && !this.touchGhost) this.renderer.ghost = null; }, opt);
    // Two fingers: pinch to zoom, drag to pan and twist to turn the 3D view (in the wall view, a sideways drag looks round).
    // Middle-mouse drag turns the view; the mouse wheel zooms.
    const fingers = new Map(); let orbitX = null, pair = null;
    const rel = (x, y) => { const r = cv.getBoundingClientRect(); return { x: x - r.left, y: y - r.top }; };
    const pairOf = () => { const [a, b] = [...fingers.values()]; return { d: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, ang: Math.atan2(b.y - a.y, b.x - a.x) }; };
    const orbitBy = (dx) => { const r = this.renderer; if (r.isWall) r.lookBy(-dx * 0.006, 0, this.game); else if (r.setYaw) r.setYaw((r.yaw || 0) - dx * 0.006, this.game); };
    cv.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch') {
        fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (fingers.size === 2) { this.charge = null; this.aimTap = false; this.orbitTouch = true; this.panDrag = null; pair = pairOf(); this.closeQuick(); }
      }
      if (e.button === 1 && this.renderer.setYaw) { orbitX = e.clientX; safeCapture(cv, e.pointerId); e.preventDefault(); this.orbitMouse = true; return; }
    }, { signal: ac.signal, capture: true });
    cv.addEventListener('pointermove', (e) => {
      if (orbitX != null && (e.buttons & 4)) { orbitBy(e.clientX - orbitX); orbitX = e.clientX; return; }
      if (e.pointerType === 'touch' && fingers.has(e.pointerId)) {
        fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (fingers.size >= 2 && pair) {
          const q = pairOf(), r = this.renderer, g = this.game;
          if (r.isWall) orbitBy((q.mx - pair.mx) * 2);
          else if (!r.chaseOn) {
            const m = rel(q.mx, q.my);
            if (r.canZoom?.() && pair.d > 24 && q.d > 24) r.zoomBy(q.d / pair.d, m.x, m.y, g);
            if (r.panBy) r.panBy(q.mx - pair.mx, q.my - pair.my, m.x, m.y, g);
            const da = Math.atan2(Math.sin(q.ang - pair.ang), Math.cos(q.ang - pair.ang));
            if (r.setYaw && Math.abs(da) > 0.004 && Math.abs(da) < 0.5) r.setYaw((r.yaw || 0) - da, g);
          }
          pair = q;
        }
      }
    }, { signal: ac.signal, capture: true });
    const endOrbit = (e) => { fingers.delete(e.pointerId); if (fingers.size < 2) pair = null; if (e.button === 1) orbitX = null; };
    cv.addEventListener('pointerup', endOrbit, { signal: ac.signal, capture: true });
    cv.addEventListener('pointercancel', endOrbit, { signal: ac.signal, capture: true });
    cv.addEventListener('wheel', (e) => {
      const r = this.renderer;
      if (!r.canZoom?.() || r.chaseOn || r.isWall) return;
      e.preventDefault();
      const m = rel(e.clientX, e.clientY); r.zoomBy(e.deltaY < 0 ? 1.12 : 1 / 1.12, m.x, m.y, this.game); this.closeQuick();
    }, { signal: ac.signal, passive: false });
    // Zoomed in, one finger (or the mouse) drags the field around; a drag never counts as a tap.
    cv.addEventListener('pointerdown', (e) => {
      const r = this.renderer;
      this.panDrag = (r.zoom || 1) > 1 && !r.isWall && !r.chaseOn && !e.button && fingers.size < 2 ? { id: e.pointerId, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, moved: false } : null;
    }, { signal: ac.signal, capture: true });
    cv.addEventListener('pointermove', (e) => {
      const d = this.panDrag;
      if (!d || e.pointerId !== d.id || this.orbitTouch || this.aiming) return;
      if (!d.moved && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 12) return;
      d.moved = true; this.charge = null; this.closeQuick();
      const m = rel(e.clientX, e.clientY);
      this.renderer.panBy(e.clientX - d.x, e.clientY - d.y, m.x, m.y, this.game);
      d.x = e.clientX; d.y = e.clientY;
    }, { signal: ac.signal, capture: true });
    // First-person wall view: drag to look around, tap a foe to shoot it, hold on a foe to charge a shot.
    let wd = null;
    const wallLive = () => this.renderer.isWall && this.game.phase === 'wave' && !this.placing && !this.aiming && !this.orbitTouch;
    cv.addEventListener('pointerdown', (e) => {
      if (e.button || !wallLive() || fingers.size > 1) return;
      const r = cv.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top, g = this.game;
      this.wallTouch = true; safeCapture(cv, e.pointerId); audio.init();
      const foe = this.renderer.pickScreen(g, px, py, e.pointerType === 'mouse' ? 40 : 64);
      wd = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false, foe, t: performance.now() };
      this.heroCtl?.grab();
      if (foe && (g.weapon.ammo >= 1 || g.focusT > 0)) this.charge = { x: foe.x, y: foe.y - foe.size * 0.35 - (foe.air ? 0.35 : 0), t0: performance.now() };
    }, { signal: ac.signal, capture: true });
    cv.addEventListener('pointermove', (e) => {
      if (!wd || e.pointerId !== wd.id) return;
      const dx = e.clientX - wd.x, dy = e.clientY - wd.y;
      if (!wd.moved && Math.hypot(dx, dy) < 9) return;
      wd.moved = true; this.charge = null; wd.x = e.clientX; wd.y = e.clientY;
      // the same drag turns the view by the same angle on any screen width
      const sens = 1.35 * (this.renderer.camera?.fov || 72) * Math.PI / 180 / Math.max(240, this.renderer.h || 600);
      const now = performance.now(), dyaw = -dx * sens, dpitch = -dy * sens * 0.8;
      this.renderer.lookBy(dyaw, dpitch, this.game);
      this.heroCtl?.looked(dyaw, dpitch, now - wd.t); wd.t = now;
    }, { signal: ac.signal, capture: true });
    cv.addEventListener('pointerup', (e) => {
      if (!wd || e.pointerId !== wd.id) return;
      const d = wd; wd = null;
      if (d.moved) { this.charge = null; this.heroCtl?.release(); if (performance.now() - d.t > 90 && this.heroCtl) this.heroCtl.vel = { yaw: 0, pitch: 0 }; return; }
      const r = cv.getBoundingClientRect(), g = this.game;
      // a tap shoots the foe near it; a tap on empty field shoots the locked foe instead of doing nothing
      const foe = this.renderer.pickScreen(g, e.clientX - r.left, e.clientY - r.top, e.pointerType === 'mouse' ? 40 : 90) || d.foe || (e.pointerType !== 'mouse' ? this.heroCtl?.lock : null);
      const amt = this.charge ? this.chargeAmount() : 0; this.charge = null;
      if (foe && !foe.dead) {
        if (g.heroFire(foe.x, foe.y - foe.size * 0.35 - (foe.air ? 0.35 : 0), amt, 0.6)) { this.tutorial?.event('shot'); this.handsOn = true; }
      }
    }, { signal: ac.signal, capture: true });
    cv.addEventListener('pointercancel', () => { wd = null; this.charge = null; this.wallTouch = false; }, { signal: ac.signal, capture: true });
    cv.addEventListener('pointerdown', (e) => {
      audio.init();
      if (e.button === 2 || e.button === 1 || this.orbitTouch || this.wallTouch) return;
      safeCapture(cv, e.pointerId);
      const w = world(e);
      const g = this.game;
      this.downAt = performance.now();
      const lt = this.renderer.pickLoot(w.x, w.y);
      if (lt) { this.collectLoot(lt, 2); this.lootTap = true; return; }
      if (this.aiming) { this.aimTap = true; return; }
      if (!this.placing && g.phase === 'wave' && (g.weapon.ammo >= 1 || g.focusT > 0) && g.pickEnemy(w.x, w.y, e.pointerType === 'mouse' ? undefined : TOUCH_PICK)) {
        this.charge = { x: w.x, y: w.y, t0: performance.now() };
      }
    }, opt);
    cv.addEventListener('pointerup', (e) => {
      if (e.button === 2 || e.button === 1) return;
      if (this.wallTouch) { this.wallTouch = false; return; }
      if (this.orbitTouch) { if (!fingers.size) this.orbitTouch = false; return; }
      if (this.panDrag && this.panDrag.id === e.pointerId) { const d = this.panDrag; this.panDrag = null; if (d.moved) { this.charge = null; this.lootTap = false; return; } }
      const w = world(e); const t = tileOf(w);
      const g = this.game;
      if (this.lootTap) { this.lootTap = false; return; }
      // an open quick-build menu: a tap elsewhere closes it (or moves it to the other empty plot you tapped)
      if (this.quick && !this.aiming && !this.charge) {
        const same = t.x === this.quick.x && t.y === this.quick.y;
        this.closeQuick();
        if (!same && g.plotOpen(t.x, t.y) && !g.towerAt(t.x, t.y) && !(g.phase === 'wave' && e.pointerType !== 'mouse' && g.pickEnemy(w.x, w.y, TAP_REACH))) this.openQuick(t);
        return;
      }
      if (this.aimTap || this.aiming) {
        this.aimTap = false;
        const id = this.aiming;
        this.aiming = null; this.renderer.aim = null;
        if (id && g.useAbility(id, w.x, w.y)) this.tutorial?.event('ability');
        return;
      }
      const touch = e.pointerType !== 'mouse';
      const wave = g.phase === 'wave';
      const charged = !!this.charge;   // a held press on a foe is a charging shot, never a request for a menu
      if (this.charge) {
        const amt = this.chargeAmount();
        this.charge = null;
        // The finger may land a little off the foe it started on; use the same fingertip radius that started the charge.
        if (g.heroFire(w.x, w.y, amt, touch ? TOUCH_PICK : undefined)) { this.tutorial?.event('shot'); return; }
      }
      if (this.placing) {
        const ok = g.canBuild(this.placing, t.x, t.y);
        if (touch && !g.freeSetup() && (!this.touchGhost || this.touchGhost.x !== t.x || this.touchGhost.y !== t.y)) {
          // First tap previews, second tap on the same tile builds.
          this.touchGhost = t;
          this.renderer.ghost = { type: this.placing, x: t.x, y: t.y, ok };
          if (ok) this.fx.text(t.x + 0.5, t.y - 0.1, 'Tap again to build', { color: '#ffffff', size: 0.24, life: 1.1, vy: -0.4 });
          return;
        }
        if (ok) {
          const built = g.build(this.placing, t.x, t.y);
          this.touchGhost = null;
          if (built && g.freeSetup()) this.fx.text(built.cx, built.cy - 0.8, 'Free · full mastery', { color: '#ffd666', size: 0.22, life: 0.9 });
          if (built && !g.freeSetup() && (touch || !e.shiftKey && !this.p.settings.stickyBuild)) { this.placing = null; this.renderer.ghost = null; }
          if (built && !this.placing) { this.selected = built; this.panelMode = 'tower'; this.renderPanel(); }
          this.refreshAfford();
        } else {
          audio.play('error');
          const trap = !!TOWERS[this.placing].trap;
          if (!trap && g.isRuin(t.x, t.y) && !g.towerAt(t.x, t.y)) { this.selPlot = t; this.panelMode = 'plot'; this.renderPanel(); this.fx.text(t.x + 0.5, t.y, 'Claim this ruin first', { color: '#ffd666', size: 0.26 }); }
          else if (!isBuildable(g.map, t.x, t.y, trap)) this.fx.text(t.x + 0.5, t.y, trap ? 'Traps go on the road' : 'Build on a stone plot', { color: '#ffb3a8', size: 0.26 });
          else if (trap && g.trapCount() >= PLOTS.trapCap) this.fx.text(t.x + 0.5, t.y, `Only ${PLOTS.trapCap} traps at a time`, { color: '#ffb3a8', size: 0.26 });
          else if (g.towerCapReached(this.placing)) this.fx.text(t.x + 0.5, t.y, `Limit: ${g.towerCap(this.placing)} ${TOWERS[this.placing].name}s in this mode`, { color: '#ffb3a8', size: 0.26 });
          else if (g.puzzle && g.started) this.fx.text(t.x + 0.5, t.y, 'The siege has begun', { color: '#ffb3a8', size: 0.26 });
          else if (g.puzzle) this.fx.text(t.x + 0.5, t.y, 'Not enough supply points', { color: '#ffb3a8', size: 0.26 });
          else if (g.gold < g.buildCost(this.placing)) this.fx.text(t.x + 0.5, t.y, 'Not enough gold', { color: '#ffb3a8', size: 0.26 });
        }
        return;
      }
      // Move a selected barracks' rally flag by tapping the road.
      if (this.selected && this.selected.type === 'barracks' && !g.towerAt(t.x, t.y)) {
        if (g.moveRally(this.selected, t.x, t.y)) { this.fx.text(t.x + 0.5, t.y, 'Rally here', { color: '#ffd666', size: 0.26 }); audio.play('claim'); return; }
      }
      // Mid-wave on a touch screen, a tap means "shoot", never "open a menu". A tap near a tower, a ruin or empty ground
      // fires at the closest foe to the fingertip (if the bow is ready) and is otherwise swallowed. To open a tower's
      // menu during a wave, hold your finger on it. Between waves, taps select as usual.
      if (wave && touch) {
        const held = performance.now() - (this.downAt || 0);
        const target = g.towerAtPoint(w.x, w.y) || (g.isRuin(t.x, t.y) ? { ruin: true } : null);
        if (target && !charged && held >= (target.ruin ? RUIN_HOLD_MS : HOLD_MS) && !(target.ruin && g.pickEnemy(w.x, w.y, TAP_REACH))) {
          if (target.ruin) { this.selected = null; this.selPlot = t; this.panelMode = 'plot'; this.renderPanel(); }
          else { this.selected = target; this.panelMode = 'tower'; this.renderPanel(); this.tutorial?.event('selectTower'); }
          this.fx.ring(t.x + 0.5, t.y + 0.5, 0.6, 'rgba(255,255,255,0.85)', 0.3, 0.05);
          return;
        }
        const near = g.pickEnemy(w.x, w.y, g.towerAtPoint(w.x, w.y) && TOWERS[g.towerAtPoint(w.x, w.y).type].trap ? 3 : TAP_REACH);
        if (near) { const ne = near.enemy; if (!g.heroFire(ne.x, ne.y - ne.size * 0.35 - (ne.air ? 0.35 : 0), 0)) audio.play('error'); return; }
        if (!target && g.plotOpen(t.x, t.y) && !g.towerAt(t.x, t.y) && this.openQuick(t)) return;   // no foe near: an empty plot offers its towers
        if (target && !target.ruin && !this.heldHinted && hintOn(this.p.settings)) { this.heldHinted = true; toast('Hold a tower to open its menu during a wave.', { key: 'holdhint', ms: 2600 }); }
        // A tap on bare ground still closes an open tower menu, as before.
        if (!target && (this.panelMode === 'tower' || this.panelMode === 'plot')) { this.selPlot = null; this.clearSelection(); if (this.panelMode === 'plot') this.togglePanel(null); }
        return;
      }
      // An empty plot of yours: the towers you can build there open beside it
      if (!g.towerAtPoint(w.x, w.y) && g.plotOpen(t.x, t.y) && !g.towerAt(t.x, t.y) && this.openQuick(t)) return;
      // Select a tower
      const tower = g.towerAtPoint(w.x, w.y);
      if (tower) { this.selected = tower; this.panelMode = 'tower'; this.renderPanel(); this.tutorial?.event('selectTower'); }
      else if (g.isRuin(t.x, t.y)) { this.selected = null; this.selPlot = t; this.panelMode = 'plot'; this.renderPanel(); }
      else if (this.panelMode === 'tower' || this.panelMode === 'plot') { this.selPlot = null; this.clearSelection(); if (this.panelMode === 'plot') this.togglePanel(null); }
    }, opt);
    cv.addEventListener('pointercancel', () => { this.charge = null; }, opt);

    // v1.70.1 (DEC-031): keys go through the keymap (src/ui/keys.js), so every one can be rebound in Settings › Controls.
    // A text box keeps its keys; an open dialog keeps them too (it has its own: Esc, Tab, 1–9, Enter).
    this.onKey = (e) => {
      if (isTypingTarget(e.target) || isTypingTarget(document.activeElement)) return;
      if (document.querySelector('.modal-back')) return;
      const acts = actionsFor(e, this.p.settings.keys, 'battle');
      if (!acts.length) return;
      // the quick-build menu has the focus: the arrows walk along it and Enter presses the focused tower (the browser's own)
      if (this.quick && e.target?.closest?.('.qb')) {
        if (isDir(acts[0])) { e.preventDefault(); this.focusQuick(acts[0]); return; }
        if (acts.includes('confirm')) return;
      }
      // Enter on a focused button presses that button, as everywhere else on the page
      if (acts[0] === 'confirm' && e.target?.closest?.('button, a[href], [role=button], [role=tab], select, summary')) return;
      for (const a of acts) if (this.keyAction(a, e)) { e.preventDefault(); return; }
    };
    window.addEventListener('keydown', this.onKey);
    // Space held during a wave charges the shot; letting go fires it.
    window.addEventListener('keyup', (e) => {
      if (!this.charge?.kb) return;
      const fire = resolveKeymap(this.p.settings.keys).fire.map(keyBase);
      if (fire.includes(keyBase(keyName(e)))) { e.preventDefault(); this.kbFireUp(); }
    }, opt);
    window.addEventListener('blur', () => { if (this.charge?.kb) this.charge = null; }, opt);
    // DEC-040/046: a controller is read in the frame loop while this run lasts; losing it mid-wave pauses the battle.
    if (typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function') {
      this.pad = new PadReader(navigator);
      window.addEventListener('pointerdown', () => document.body.classList.remove('pad-nav'), { capture: true, signal: ac.signal });
      const hook = () => setRumble(this.pad.live ? (kind) => rumble(this.pad.pad, kind) : null);
      hook();
      window.addEventListener('gamepadconnected', () => { this.pad.connected(); hook(); }, opt);
      window.addEventListener('gamepaddisconnected', () => {
        const used = this.pad.used;
        if (!this.pad.disconnected()) return;
        hook();
        if (pauseOnPadLoss({ phase: this.game.phase, paused: this.paused, over: this.game.over, used })) { this.pause(); toast(t('pad.lost'), { key: 'padlost', ms: 6000 }); }
      }, opt);
    }
  }

  // One keyboard action. True when it was taken (the key is then the game's); false lets the next action on the same key try.
  keyAction(a, e) {
    const g = this.game, r = this.renderer;
    const art = /^art(\d)$/.exec(a);
    if (art) { const id = g.loadout[Number(art[1]) - 1]; if (!id || e.ctrlKey || e.metaKey || e.altKey) return false; this.triggerAbility(id); return true; }
    const tw = /^tower(\d+)$/.exec(a);
    if (tw) { const id = TOWER_ORDER[Number(tw[1]) - 1]; if (!id) return false; this.selectBuild(id); this.syncCursorGhost(); return true; }
    if (isDir(a)) {
      if (r.isWall) { const L = { left: [-0.12, 0], right: [0.12, 0], up: [0, 0.08], down: [0, -0.08] }[a]; r.lookBy(L[0], L[1], g); return true; }
      if (g.champ) return false;
      this.cursorAction(a); return true;
    }
    const turn = (d) => { if (r.isWall) { r.lookBy(d * 0.8, 0, g); return true; } if (!r.setYaw) return false; r.setYaw(d ? (r.yaw || 0) + d : 0, g); return true; };
    switch (a) {
      case 'startWave': if (g.phase !== 'build' || g.over) return false; this.startWave(); return true;
      case 'fire': return this.kbFireDown(e);
      case 'target': if (this.placing || g.phase !== 'wave' || g.over || !this.focusFree()) return false; this.cursorAction('target'); return true;
      case 'nextTower': case 'prevTower': if (!this.placing || !this.focusFree()) return false; this.cursorAction(a); return true;
      case 'confirm': case 'sell': this.cursorAction(a); return true;
      case 'upgrade': this.cursorAction(a); return true;
      case 'cancel': this.cancel(); return true;
      case 'pause': this.pause(); return true;
      case 'foeGuide': this.foeGuide(); return true;
      case 'view': this.cycleView(); return true;
      case 'hero': this.toggleHero(); return true;
      case 'turnLeft': return turn(-0.15);
      case 'turnRight': return turn(0.15);
      case 'turnReset': return turn(0);
      case 'help': this.showHelp(); return true;
      case 'mute': this.app.toggleMute(); return true;
      case 'speed': this.cycleSpeed(); return true;
      case 'repair': if (this.selected) g.repairTower(this.selected); else if (g.canRepair()) { g.repairWall(); g.repairAllTowers(); } this.renderPanel(); return true;
      case 'war': if (!g.free) this.togglePanel('war'); return true;
      case 'garrison': this.togglePanel('garrison'); return true;
      case 'deploy': this.deployToggle(); return true;
      case 'auto': if (!g.free) this.toggleAuto(); return true;
      case 'max': { const t = this.selected; if (t && t.tier >= TIER.max) { this.buyMax(t); this.renderPanel(); } return true; }
      case 'undo': return this.doUndo();
      default: return false;
    }
  }
  // Tab belongs to the game only while nothing on the page has the focus (so it still walks the buttons otherwise).
  focusFree() { const a = document.activeElement; return !a || a === document.body || a === this.canvas || a === document.documentElement; }

  // The plot cursor and the actions that work on it (src/ui/cursor.js), then what the player sees of the result.
  cursorAction(a) {
    const g = this.game;
    const st = { cursor: this.ks.cursor, placing: this.placing, selected: this.selected, target: this.ks.target, sticky: !!this.p.settings.stickyBuild };
    const out = runAction(g, st, a);
    this.ks.cursor = st.cursor; this.ks.target = st.target;
    const at = (text, color = '#ffb3a8') => { const c = this.ks.cursor; if (c) this.fx.text(c.x + 0.5, c.y, text, { color, size: 0.26 }); };
    switch (out.did) {
      case 'move': this.closeQuick(); this.syncCursorGhost(); if (!this.cursorHinted && hintOn(this.p.settings)) { this.cursorHinted = true; toast(t(this.placing ? 'cursor.placing' : 'cursor.hint', { name: TOWERS[this.placing]?.name || '', confirm: this.k('confirm'), upgrade: this.k('upgrade'), sell: this.k('sell') }), { key: 'cursorhint', ms: 3200 }); } break;
      case 'build': {
        this.touchGhost = null;
        if (g.freeSetup()) at('Free · full mastery', '#ffd666');
        this.placing = st.placing;
        if (!this.placing) { this.renderer.ghost = null; this.selected = out.tower; this.panelMode = 'tower'; this.renderPanel(); }
        this.refreshAfford(); this.syncCursorGhost();
        break;
      }
      case 'cant':
        audio.play('error'); at(out.why);
        if (out.why === 'Claim this ruin first') { this.selPlot = { x: out.x, y: out.y }; this.panelMode = 'plot'; this.renderPanel(); }
        break;
      case 'select': this.selected = out.tower; this.panelMode = 'tower'; this.renderPanel(); this.tutorial?.event('selectTower'); break;
      case 'claim': this.selected = null; this.selPlot = { x: out.x, y: out.y }; this.panelMode = 'plot'; this.renderPanel(); break;
      case 'menu':
        if (this.openQuick({ x: out.x, y: out.y })) { this.quick.el.querySelector('button')?.focus({ preventScroll: true, focusVisible: true }); this.quick.info.textContent = t('cursor.menu'); }
        else at('Pick a tower first (1–9)', '#ffffff');
        break;
      case 'upgrade': case 'spec': this.selected = out.tower; this.panelMode = 'tower'; this.renderPanel(); break;
      case 'sell': this.trySell(out.tower); break;
      case 'pick': this.closeQuick(); this.placing = out.id; this.clearSelection(false); this.refreshAfford(); this.syncCursorGhost(); break;
      case 'target': audio.play('click'); break;
      default: break;
    }
  }
  // With a tower picked and the cursor out, the ghost stands at the cursor.
  syncCursorGhost() {
    const c = this.ks.cursor;
    if (!c || !this.placing) return;
    this.renderer.ghost = { type: this.placing, x: c.x, y: c.y, ok: this.game.canBuild(this.placing, c.x, c.y) };
  }
  focusQuick(dir) {
    const list = [...(this.quick?.el.querySelectorAll('button') || [])];
    focusStep(list, document.activeElement, dir)?.focus({ preventScroll: true, focusVisible: true });
  }
  // DEC-037: Space down during a wave starts a charge at the targeted foe (Tab picks it; with none, the most urgent one).
  kbFireDown(e) {
    const g = this.game;
    if (g.phase !== 'wave' || g.over || g.puzzle || g.champ) return false;
    if (e.repeat) return true;
    if (!(g.weapon.ammo >= 1 || g.focusT > 0)) { audio.play('error'); return true; }
    if (!this.ks.target || this.ks.target.dead) { const st = { target: null }; runAction(g, st, 'target'); this.ks.target = st.target; }
    const foe = this.ks.target;
    if (!foe) { toast(t('cursor.noTarget'), { key: 'notarget', ms: 1400 }); return true; }
    const p = aimPoint(foe);
    this.charge = { x: p.x, y: p.y, t0: performance.now(), kb: true };
    audio.init();
    return true;
  }
  kbFireUp() {
    const amt = this.chargeAmount();
    this.charge = null;
    const st = { cursor: this.ks.cursor, target: this.ks.target };
    const out = runAction(this.game, st, 'fire', { charge: amt });
    this.ks.target = st.target;
    if (out.did === 'fire') { this.tutorial?.event('shot'); this.handsOn = true; } else if (out.did === 'cant') audio.play('error');
  }

  // DEC-041/042: one controller intent. In a dialog the D-pad walks its buttons, A presses, B backs out; Start closes the
  // pause menu. In the quick-build menu the same. On the field the D-pad moves the plot cursor.
  padIntent(it) {
    const g = this.game, r = this.renderer;
    if (!this.padHello) { this.padHello = true; toast(t('pad.hello'), { key: 'padhello', ms: 3600 }); }
    document.body.classList.add('pad-nav');   // a controller moves the focus: show it as the keyboard would (a tap clears it)
    const back = document.querySelector('#modal-root > .modal-back:last-child');
    const top = back?.querySelector('[role=dialog]');
    if (top) {
      const list = [...top.querySelectorAll(FOCUSABLE)].filter((el) => el.offsetParent !== null);
      if (isDir(it)) padFocus(focusStep(list, document.activeElement, it));
      else if (it === 'confirm') { const a = document.activeElement; if (a && top.contains(a) && a.click) a.click(); else padFocus(list[0]); }
      else if (it === 'cancel' || (it === 'pause' && this.pauseModal?.el === top)) document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      return;
    }
    if (this.quick) {
      const inMenu = this.quick.el.contains(document.activeElement);
      if (isDir(it) && inMenu) { padFocus(focusStep([...this.quick.el.querySelectorAll('button')], document.activeElement, it)); return; }
      if (it === 'confirm' && inMenu) { document.activeElement.click(); return; }
      if (it === 'cancel') { this.closeQuick(); return; }
    }
    if (isDir(it)) {
      if (r.isWall) { const L = { left: [-0.12, 0], right: [0.12, 0], up: [0, 0.08], down: [0, -0.08] }[it]; r.lookBy(L[0], L[1], g); return; }
      if (!g.champ) this.cursorAction(it);
      return;
    }
    switch (it) {
      case 'confirm': case 'upgrade': case 'sell': if (!g.champ) this.cursorAction(it); break;
      case 'nextTower': case 'prevTower': if (!g.champ) this.cursorAction(it); break;
      case 'cancel': this.cancel(false); break;
      case 'pause': this.pause(); break;
      case 'startWave': if (g.phase === 'build') this.startWave(); break;
      case 'slower': this.setSpeed(this.speed - 1); break;
      case 'faster': this.setSpeed(this.speed + 1); break;
      default: break;
    }
  }

  cancel(allowPause = true) {
    if (this.quick) { this.closeQuick(); return; }
    if (this.aiming) { this.aiming = null; this.renderer.aim = null; return; }
    if (this.placing) { this.placing = null; this.renderer.ghost = null; this.touchGhost = null; this.refreshAfford(); return; }
    if (this.panelMode) { this.selected = null; this.togglePanel(null); return; }
    if (allowPause) this.pause();
  }
}

function waveSubtitle(plan) {
  if (plan.threat) { const T = THREATS[plan.threat]; return `${T.icon} ${T.name} · ${T.tip}`; }
  const items = previewTypes(plan).filter((i) => !i.key.startsWith('boss:')).sort((a, b) => b.count - a.count).slice(0, 3);
  const names = items.map((i) => plural(ENEMIES[i.key].name));
  const fresh = plan.gear > 0 && (plan.wave - 1) % 10 === 0;
  const gear = fresh ? ` · New arms: ${['', 'swords', 'axes', 'halberds', 'flails', 'runeblades'][Math.min(5, plan.gear)]}!` : '';
  return names.join(', ') + gear;
}
