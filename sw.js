// Bastion Siege service worker (v1.66): caches the static shell so the game opens with no network. The cache name carries
// the game version, so a deploy that bumps VERSION (and this file with it) replaces the whole cache. API calls are never cached.
// v1.70: the shell list below is every module src/main.js reaches (tools/modgraph.mjs --write keeps it; a test checks it),
// so a phone that closed the game before the worker took over still opens it offline next time.
const VERSION = '1.71.0';
const CACHE = `bastion-shell-${VERSION}`;
const SHELL = [
// SHELL:start
  './', 'index.html', 'css/style.css', 'css/polish.css',
  'css/theme.css', 'vendor/fonts/baloo-2-latin-wght-normal.woff2', 'vendor/fonts/baloo-2-latin-ext-wght-normal.woff2', 'vendor/fonts/grenze-gotisch-latin-wght-normal.woff2',
  'vendor/fonts/grenze-gotisch-latin-ext-wght-normal.woff2', 'icons/manifest.webmanifest', 'icons/icon-180.png', 'icons/icon-192.png',
  'icons/icon-512.png', 'icons/icon.svg', 'src/core/migrate.js', 'src/core/plural.js',
  'src/core/rng.js', 'src/data/balance.js', 'src/data/events.js', 'src/data/prestige.js',
  'src/game/assault.js', 'src/game/audio.js', 'src/game/autobuild.js', 'src/game/bake3d.js',
  'src/game/biome-draw.js', 'src/game/biome3d.js', 'src/game/biomes.js', 'src/game/castle-art.js',
  'src/game/champion-draw.js', 'src/game/champion.js', 'src/game/commander.js', 'src/game/counters.js',
  'src/game/damage-stages.js', 'src/game/daynight.js', 'src/game/dominion.js', 'src/game/draw-util.js',
  'src/game/economy.js', 'src/game/engine.js', 'src/game/flora3d.js', 'src/game/fx.js',
  'src/game/fx3d.js', 'src/game/garrison.js', 'src/game/ground3d.js', 'src/game/hints-draw.js',
  'src/game/land3d.js', 'src/game/living.js', 'src/game/look3d.js', 'src/game/mapgen.js',
  'src/game/maps.js', 'src/game/models3d.js', 'src/game/modes.js', 'src/game/naval.js',
  'src/game/quality.js', 'src/game/realmmap.js', 'src/game/render.js', 'src/game/render3d.js',
  'src/game/rules.js', 'src/game/scenery.js', 'src/game/sky3d.js', 'src/game/sprites.js',
  'src/game/troop-sprites.js', 'src/game/units3d.js', 'src/game/water3d.js', 'src/game/waves.js',
  'src/game/weather3d.js', 'src/game/worldstats.js', 'src/main.js', 'src/meta/achievements.js',
  'src/meta/adaptive.js', 'src/meta/attackrecap.js', 'src/meta/campaign.js', 'src/meta/codex.js',
  'src/meta/defeat.js', 'src/meta/dominionrecap.js', 'src/meta/events.js', 'src/meta/insights.js',
  'src/meta/medals.js', 'src/meta/metarecap.js', 'src/meta/prestige.js', 'src/meta/profile.js',
  'src/meta/quests.js', 'src/meta/recap.js', 'src/meta/season.js', 'src/meta/supplies.js',
  'src/meta/unlockinfo.js', 'src/net/api.js', 'src/ui/a11y.js', 'src/ui/ambient.js',
  'src/ui/announce.js', 'src/ui/assault.js', 'src/ui/attract.js', 'src/ui/blessings.js',
  'src/ui/codex.js', 'src/ui/commander.js', 'src/ui/cursor.js', 'src/ui/dom.js',
  'src/ui/dominion.js', 'src/ui/dommap.js', 'src/ui/errors.js', 'src/ui/focus.js',
  'src/ui/forge.js', 'src/ui/haptics.js', 'src/ui/herocontrols.js', 'src/ui/home.js',
  'src/ui/howto-script.js', 'src/ui/howto.js', 'src/ui/hubs.js', 'src/ui/i18n.js',
  'src/ui/input.js', 'src/ui/install.js', 'src/ui/keys.js', 'src/ui/living.js',
  'src/ui/loadout.js', 'src/ui/local.js', 'src/ui/mapview.js', 'src/ui/modes.js',
  'src/ui/nozoom.js', 'src/ui/palette.js', 'src/ui/play.js', 'src/ui/prestige.js',
  'src/ui/profile.js', 'src/ui/realm-tour-script.js', 'src/ui/realm-tour.js', 'src/ui/realm.js',
  'src/ui/rebind.js', 'src/ui/screens.js', 'src/ui/season.js', 'src/ui/supplies.js',
  'src/ui/themes.js', 'src/ui/tips.js', 'src/ui/together.js', 'src/ui/tutorial.js',
  'src/ui/update.js', 'src/ui/wakelock.js', 'src/ui/warrior.js', 'src/ui/works.js',
  'src/ui/world.js', 'vendor/three.module.min.js',
// SHELL:end
];

self.addEventListener('install', (e) => {
  // One file at a time: a single missing file must not leave the whole cache empty.
  e.waitUntil(caches.open(CACHE).then((c) => Promise.all(SHELL.map((u) => c.add(u).catch(() => {})))).catch(() => {}));
  // No skipWaiting here: the page decides when to switch, so a run is never reloaded under the player.
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('bastion-shell-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('message', (e) => { if (e.data === 'skipWaiting') self.skipWaiting(); });
self.addEventListener('fetch', (e) => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/')) return;
  // Network first, falling back to the cache: a deploy is seen at once, and offline still works.
  e.respondWith(fetch(r).then((res) => { if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(r, copy)); } return res; }).catch(() => caches.match(r, { ignoreSearch: true }).then((m) => m || caches.match('index.html'))));
});
