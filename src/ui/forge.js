// The Forge screen (v1.70.5, DEC-228..231): type a share code or roll one, see the field, play it. Works offline: a code is
// drafted on this device (src/game/mapgen.js), nothing is fetched. Touch: every control is a button or a text field.
// Keyboard: Tab moves through the controls, Enter in the code field opens the code, R rolls a new field, Enter on
// "Play" starts it (and the B02 keymap takes over in the run).
import { h, toast } from './dom.js';
import { t } from './i18n.js';
import { mapThumb, copyText } from './screens.js';
import { pickLoadout } from './loadout.js';
import { forgeField, rollCode, prettyCode } from '../game/mapgen.js';
import { parseShortCode } from '../core/rng.js';
import { buildMap, chokepoints, MAPS } from '../game/maps.js';
import { saveProfile, rememberForge } from '../meta/profile.js';
import { paletteFor, HALO } from './palette.js';

const screen = () => document.getElementById('screen');

// A code from what the player typed: spaces, dashes and case do not matter; I, L and O read as 1, 1 and 0.
export function readCode(text) {
  const n = parseShortCode(text);
  return n === null ? null : String(text).toUpperCase().replace(/[\s-]/g, '').replace(/[IL]/g, '1').replace(/O/g, '0');
}
// The link that opens the Forge on a code (DEC-230). Works offline from the cached shell.
export const forgeLink = (code, loc = globalThis.location) => `${loc.origin}${loc.pathname}?map=${code}`;

// The field's thumbnail with its best chokepoint ringed (what "Hold here" means at a glance): the palette's selection colour
// over a black halo, so it reads in every colourblind palette and on every ground.
export function forgePreview(code, w = 340, pal = paletteFor('off')) {
  const cv = mapThumb('forge', code, w);
  const map = buildMap('forge', code, false), top = chokepoints(map)[0];
  if (top) {
    const ts = w / 16, c = cv.getContext('2d');
    c.save(); c.lineWidth = Math.max(2, ts * 0.16); c.strokeStyle = HALO;
    c.beginPath(); c.arc((top.x + 0.5) * ts, (top.y + 0.5) * ts, ts * 0.78, 0, Math.PI * 2); c.stroke();
    c.lineWidth = Math.max(1.5, ts * 0.09); c.strokeStyle = pal.select;
    c.beginPath(); c.arc((top.x + 0.5) * ts, (top.y + 0.5) * ts, ts * 0.78, 0, Math.PI * 2); c.stroke();
    c.restore();
  }
  return cv;
}

export function forgeFacts(code) {
  const f = forgeField(code), r = f.report;
  const stars = '★'.repeat(r.stars) + '☆'.repeat(5 - r.stars);
  return {
    field: f, stars,
    rows: [
      [t('forge.fact.style'), t('forge.style.' + f.style)],
      [t('forge.fact.roads'), String(r.routes)],
      [t('forge.fact.len'), r.routes > 1 ? `${r.minLen}–${r.maxLen}` : String(r.minLen)],
      [t('forge.fact.plots'), String(r.plots)],
      [t('forge.fact.chokes'), `${r.chokes}${r.top ? ` · ${t('choke.' + r.top.kind)}` : ''}`],
      [t('forge.fact.diff'), `${stars} ${r.difficulty}`],
    ],
  };
}

export function forgeScreen(app, code = null) {
  const p = app.profile;
  const st = { code: code && readCode(code) ? readCode(code) : (p.forged?.[0]?.code || rollCode()), err: '' };
  const wrap = h('div', { class: 'screen-inner forge-screen' });
  const remember = () => { rememberForge(p, st.code, 0); saveProfile(p); };
  const open = (c) => { const k = readCode(c); if (!k) { st.err = t('forge.bad'); render(true); return; } st.code = k; st.err = ''; remember(); render(); };
  const roll = () => { st.code = rollCode(); st.err = ''; remember(); render(); };
  const play = () => {
    remember();
    pickLoadout(app, { key: 'forge', title: `${MAPS.forge.name} · ${prettyCode(st.code)}`, intro: t('forge.loadoutIntro'), go: t('forge.play'),
      onGo: (k) => app.startRun({ mapId: 'forge', seed: st.code, mode: 'forge', weapon: k.weapon, loadout: k.loadout, squad: k.squad }) });
  };
  const render = (keepInput = false) => {
    const typed = keepInput ? wrap.querySelector('input')?.value : null;
    const { field, rows } = forgeFacts(st.code);
    const r = field.report;
    const input = h('input', { type: 'text', value: typed ?? prettyCode(st.code), maxlength: '11', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', 'aria-label': t('forge.code'), 'aria-invalid': st.err ? 'true' : null, 'aria-describedby': 'forge-err', class: 'forge-input',
      onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); open(e.target.value); } e.stopPropagation(); } });
    const recent = (p.forged || []).filter((e) => e.code !== st.code).slice(0, 6);
    const thumb = forgePreview(st.code, 340, paletteFor(p.settings.colorblind));
    thumb.setAttribute('role', 'img');
    thumb.setAttribute('aria-label', t('forge.preview', { code: prettyCode(st.code), roads: `${r.routes} road${r.routes === 1 ? '' : 's'}`, len: r.minLen, plots: r.plots, diff: r.difficulty, choke: r.top ? t('choke.' + r.top.kind) : '—' }));
    wrap.replaceChildren(
      h('div', { class: 'screen-head' }, h('button', { class: 'btn small ghost', onclick: () => app.showSetup(), 'aria-label': 'Back' }, '← Back'), h('h2', {}, t('forge.title'))),
      h('p', { class: 'muted' }, t('forge.intro')),
      h('div', { class: 'forge-code row' },
        input,
        h('button', { class: 'btn', onclick: () => open(wrap.querySelector('input').value) }, t('forge.open')),
        h('button', { class: 'btn blue', onclick: roll, title: 'R' }, t('forge.roll'))),
      h('p', { id: 'forge-err', class: 'forge-err', role: 'status', 'aria-live': 'polite' }, st.err),
      h('div', { class: 'plaque forge-card' },
        h('div', { class: 'forge-thumb' }, thumb),
        h('div', { class: 'forge-side' },
          h('button', { class: 'btn gold big forge-play', onclick: play }, t('forge.play')),
          h('dl', { class: 'forge-facts' }, rows.map(([k, v]) => [h('dt', {}, k), h('dd', {}, v)])),
          h('p', { class: 'muted forge-note' }, t('forge.unranked')))),
      h('div', { class: 'row forge-actions' },
        h('button', { class: 'btn', onclick: async () => { await copyText(st.code); toast(t('forge.copied', { code: prettyCode(st.code) })); } }, t('forge.copy')),
        h('button', { class: 'btn', onclick: async () => { const link = forgeLink(st.code); if (navigator.share) { try { await navigator.share({ title: 'Bastion Siege', text: `${MAPS.forge.name} ${prettyCode(st.code)}`, url: link }); return; } catch { /* fall back to copying */ } } await copyText(link); toast(t('forge.linkCopied')); } }, t('forge.link'))),
      recent.length ? h('h3', { style: { marginTop: '1rem' } }, t('forge.recent')) : null,
      recent.length ? h('div', { class: 'forge-recent' }, recent.map((e) => h('button', { class: 'plaque forge-past', onclick: () => open(e.code), 'aria-label': `${prettyCode(e.code)}, ${e.best ? t('forge.best', { n: e.best }) : t('forge.notPlayed')}` },
        mapThumb('forge', e.code, 150), h('b', {}, prettyCode(e.code)), h('small', { class: 'muted' }, e.best ? t('forge.best', { n: e.best }) : t('forge.notPlayed'))))) : null,
    );
    if (st.err) wrap.querySelector('input')?.focus();
  };
  render();
  screen().replaceChildren(wrap); screen().scrollTop = 0;
  // R rolls a new field while no text field has the focus (the code field keeps its own keys).
  const onKey = (e) => {
    if (!wrap.isConnected) { window.removeEventListener('keydown', onKey); return; }
    if (e.target?.tagName === 'INPUT' || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('[role=dialog]')) return;
    if (e.key === 'r' || e.key === 'R') { e.preventDefault(); roll(); }
  };
  window.addEventListener('keydown', onKey);
  return wrap;
}
