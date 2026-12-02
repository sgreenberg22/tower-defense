// Damage stages (v1.70.4, B10 · DEC-268/269/270/271/272). Pure helpers shared by the 2D and 3D renderers, so the keep, the
// palisade and the towers look battered at the same moments in both views, and a test can pin the thresholds.
//
// The keep and the palisade have four looks: 0 whole, 1 cracked (75% HP or less), 2 broken (50% or less: a merlon down,
// rubble, smoke), 3 burning (25% or less: fire and heavier smoke). A tower has three: 0 whole, 1 sooted (50% or less),
// 2 leaning (25% or less). Visual only: nothing here is read by the simulation.

export const CASTLE_STAGES = [0.75, 0.5, 0.25];   // stage n+1 starts at or below this share of HP
export const TOWER_STAGES = [0.5, 0.25];

// The stage for a share of health f (0..1). A share above the first threshold (or not a number) is stage 0.
export function stageFor(f, at = CASTLE_STAGES) {
  if (typeof f !== 'number' || Number.isNaN(f)) return 0;
  let s = 0;
  for (let i = 0; i < at.length; i++) if (f <= at[i] + 1e-9) s = i + 1;
  return s;
}
export const castleStage = (hp, maxHp) => (maxHp > 0 ? stageFor(Math.max(0, hp) / maxHp, CASTLE_STAGES) : 0);
export const towerStage = (hp, maxHp) => (maxHp > 0 ? stageFor(Math.max(0, hp) / maxHp, TOWER_STAGES) : 0);

// What each keep stage shows. Counts are per second of smoke and embers (the renderer rolls against them each frame),
// kept low so the smoke never hides the foes at the gate. `smokeAlpha` caps how opaque a smoke puff gets.
export const CASTLE_LOOK = [
  { cracks: 0, merlonDown: false, rubble: 0, smoke: 0, embers: 0, fire: 0 },
  { cracks: 2, merlonDown: false, rubble: 0, smoke: 0, embers: 0, fire: 0 },
  { cracks: 4, merlonDown: true, rubble: 3, smoke: 2, embers: 0, fire: 0 },
  { cracks: 6, merlonDown: true, rubble: 5, smoke: 3.5, embers: 4, fire: 2 },
];
export const SMOKE_ALPHA = { normal: 0.55, contrast: 0.35 };   // high contrast keeps the smoke thinner still

// A tower's look: soot on the stone, then a lean (radians, signed so neighbours do not all lean the same way).
// (Frozen records, one per look: drawing a tower every frame allocates nothing.)
const LOOKS = [
  Object.freeze({ soot: 0, tilt: 0, smoke: 0 }), Object.freeze({ soot: 0.26, tilt: 0, smoke: 0 }),
  Object.freeze({ soot: 0.42, tilt: 0.07, smoke: 0.6 }), Object.freeze({ soot: 0.42, tilt: -0.07, smoke: 0.6 }),
];
export function towerLook(stage, uid = 0) { return stage >= 2 ? LOOKS[(uid | 0) % 2 ? 3 : 2] : LOOKS[stage >= 1 ? 1 : 0]; }
