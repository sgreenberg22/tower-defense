// The painted look of every land in the 3D view: sky, light, foliage, rock and water colours. Pure data (no three.js).
// Visual only: nothing here is read by the simulation.
import { shade } from './draw-util.js';

const BASE = {
  meadow: {
    skyTop: '#4f93d8', skyMid: '#93c4ec', horizon: '#f6e2bf', haze: '#c9d9cf', cloudLit: '#fff6e4', cloudShade: '#a9bbd8',
    sun: '#ffd9a2', sunI: 2.65, hemiSky: '#b9d6ff', hemiGround: '#7d7440', hemiI: 1.25, amb: '#fff0d8', ambI: 0.25, rim: '#9fc4ff', rimI: 0.7,
    fog: [9, 105], shadow: 0.45,
    grass: '#84b443', grass2: '#679c35', grass3: '#b4cc55', dry: '#c2b257', dirt: '#a98455', path: '#d9b880', path2: '#b9925f', kerb: '#c9bda2',
    leaf: ['#4f8f32', '#6da63a', '#97b63c', '#3f7d3a', '#c99a34'], pine: ['#2f6b42', '#3c7a3e'], trunk: '#6d4a2c',
    rock: '#a39c8e', moss: '#6e9a38', flowers: ['#ffffff', '#ffd94a', '#ff8fb0', '#b79bff', '#ff6b5a'],
    fields: ['#e2c45a', '#b98a54', '#8cbc48', '#a98fd0', '#cfd66a', '#77a83c'],
    mountains: ['#6f9378', '#7f9bb4', '#a9bcd2'], snowcap: '#f2f4f8',
    water: ['#1f6d9c', '#59c3c4', '#f2fbf6'], lava: false,
  },
  dunes: {
    skyTop: '#4d8fce', skyMid: '#a9cbe0', horizon: '#ffd9a0', haze: '#eccb98', cloudLit: '#fff0d0', cloudShade: '#d3a98f',
    sun: '#ffcf85', sunI: 2.7, hemiSky: '#c4dbff', hemiGround: '#b07a44', hemiI: 1.15, amb: '#ffe4bc', ambI: 0.22, rim: '#ffb27a', rimI: 0.55,
    fog: [8, 100], shadow: 0.42,
    grass: '#e3b566', grass2: '#cf9a4e', grass3: '#f2d089', dry: '#c98a48', dirt: '#b57a48', path: '#cfa06a', path2: '#a9774a', kerb: '#d8b98a',
    leaf: ['#6f8f3a', '#8a9a3c', '#a8923a', '#57803e', '#b07a30'], pine: ['#4f7a48', '#6a8a42'], trunk: '#8a5c34',
    rock: '#c08a5c', moss: '#d8aa68', flowers: ['#ff6b5a', '#ffd94a', '#fff1c8'],
    fields: ['#e8bd6a', '#c98a50', '#dca95c', '#f0cf84', '#b77844', '#d99a55'],
    mountains: ['#b9744e', '#c99078', '#d9b4a4'], snowcap: '#f4d9b0',
    water: ['#17728a', '#5ecfb8', '#fff6e0'], lava: false,
  },
  frost: {
    skyTop: '#4d7cc0', skyMid: '#9fc4e8', horizon: '#f6dfe4', haze: '#d4e4f4', cloudLit: '#ffffff', cloudShade: '#a6b4da',
    sun: '#ffe4c8', sunI: 1.95, hemiSky: '#b4d4ff', hemiGround: '#8aa4c4', hemiI: 1.25, amb: '#dceaff', ambI: 0.2, rim: '#ffc8d8', rimI: 0.6,
    fog: [7, 90], shadow: 0.34,
    grass: '#dbe8f4', grass2: '#bdd2ea', grass3: '#f6faff', dry: '#a9c0d8', dirt: '#8da2bc', path: '#aebccd', path2: '#8598b0', kerb: '#d6e2ee',
    leaf: ['#5b8a86', '#7aa8a4', '#8fb8c4', '#4d7880', '#a9c8d8'], pine: ['#2d5c60', '#3b6e6a'], trunk: '#5c4a44',
    rock: '#8b9ab0', moss: '#eef6ff', flowers: ['#ffffff', '#bfe4ff', '#d8c8ff'],
    fields: ['#f4f8ff', '#cfe0f2', '#e4eefa', '#bcd0e8', '#dce8f6', '#c6d8ee'],
    mountains: ['#6e8cb4', '#8aa4cc', '#b4c6e4'], snowcap: '#ffffff',
    water: ['#2a6aa8', '#8fd8ea', '#ffffff'], lava: false,
  },
  ash: {
    skyTop: '#241a30', skyMid: '#6a2e34', horizon: '#f08a48', haze: '#8a4838', cloudLit: '#ff9a58', cloudShade: '#3a2230',
    sun: '#ffb884', sunI: 2.8, hemiSky: '#a894c8', hemiGround: '#8a3418', hemiI: 1.45, amb: '#ffc0a0', ambI: 0.28, rim: '#ff5a2a', rimI: 1.0,
    fog: [6, 80], shadow: 0.5,
    grass: '#786a68', grass2: '#5a4e52', grass3: '#96807a', dry: '#7a4a34', dirt: '#3c2a28', path: '#a5745a', path2: '#805442', kerb: '#8a7270',
    leaf: ['#5a3a30', '#7a4630', '#46332e', '#8a5a30', '#3a2a2a'], pine: ['#2e2628', '#3a2e2c'], trunk: '#2c201e',
    rock: '#564a4c', moss: '#2e2426', flowers: ['#ff8a2a', '#ffb347'],
    fields: ['#564240', '#3f3032', '#6a4a40', '#4a3836', '#72503e', '#382a2e'],
    mountains: ['#3a2630', '#5a3440', '#8a4a48'], snowcap: '#ff7a30',
    water: ['#8a1a08', '#ff7a18', '#ffe08a'], lava: true,
  },
  shadow: {
    skyTop: '#0e1030', skyMid: '#2a2a5e', horizon: '#6a5a9a', haze: '#3c3c6a', cloudLit: '#9c8cd8', cloudShade: '#1c1a40',
    sun: '#d0c4ff', sunI: 2.3, hemiSky: '#8c9cf0', hemiGround: '#2a5c60', hemiI: 1.65, amb: '#a0a0e0', ambI: 0.45, rim: '#40e0d0', rimI: 1.0,
    fog: [6, 80], shadow: 0.45,
    grass: '#55728a', grass2: '#415878', grass3: '#6c929c', dry: '#5a4a80', dirt: '#3a3454', path: '#8a82ac', path2: '#665e8a', kerb: '#9a94bc',
    leaf: ['#3c3870', '#4a4488', '#2c5a6a', '#5a3a7a', '#2a3462'], pine: ['#252a55', '#2d3a64'], trunk: '#2a2238',
    rock: '#5a5a7c', moss: '#3a8a80', flowers: ['#7fffe0', '#d0a0ff', '#80b0ff'],
    fields: ['#3c4c6c', '#2e3656', '#44587a', '#4a3c6a', '#33485c', '#282e4e'],
    mountains: ['#252550', '#38386a', '#54508a'], snowcap: '#a89ae8',
    water: ['#0e2a48', '#2a9a9a', '#b0fff0'], lava: false,
  },
  sky: {
    skyTop: '#3c7ede', skyMid: '#8cc4f6', horizon: '#ffe4e4', haze: '#dcecfc', cloudLit: '#ffffff', cloudShade: '#b4c0ec',
    sun: '#ffe2bc', sunI: 2.5, hemiSky: '#c4dcff', hemiGround: '#a08ab0', hemiI: 1.3, amb: '#fff0f4', ambI: 0.25, rim: '#ffb8d0', rimI: 0.8,
    fog: [14, 150], shadow: 0.34,
    grass: '#96cc66', grass2: '#78b556', grass3: '#c2e07c', dry: '#d8c878', dirt: '#a8845e', path: '#e6d2a6', path2: '#c4ac80', kerb: '#f0e6d0',
    leaf: ['#f29ab4', '#ffb8c8', '#7ab84c', '#e884a4', '#ffd0dc'], pine: ['#3f8a5a', '#54a064'], trunk: '#7a5236',
    rock: '#a89488', moss: '#86b84e', flowers: ['#ffffff', '#ff9ab8', '#ffe27a', '#b8d8ff'],
    fields: ['#a8d870', '#f0b8c8', '#c8e884', '#88c460', '#e8d478', '#98d068'],
    mountains: ['#8ab4dc', '#a8c8ec', '#cce0f8'], snowcap: '#ffffff',
    water: ['#2a7ac0', '#7ad8e8', '#ffffff'], lava: false, floating: true,
  },
  foundry: {
    skyTop: '#2c2636', skyMid: '#7a5248', horizon: '#f0ac60', haze: '#9a7258', cloudLit: '#ffc88a', cloudShade: '#4a3440',
    sun: '#ffc07a', sunI: 2.5, hemiSky: '#9aa8cc', hemiGround: '#8a4a24', hemiI: 1.15, amb: '#ffdcc0', ambI: 0.28, rim: '#ff8a30', rimI: 0.85,
    fog: [7, 85], shadow: 0.48,
    grass: '#7a6656', grass2: '#62524a', grass3: '#96806a', dry: '#a06a40', dirt: '#4a3a30', path: '#b89870', path2: '#927650', kerb: '#c0964c',
    leaf: ['#b87830', '#c89440', '#8a5a30', '#a06a2c', '#d0a050'], pine: ['#54443c', '#645048'], trunk: '#4a3a30',
    rock: '#6c5e56', moss: '#a8642c', flowers: ['#ffb347', '#ffd25e'],
    fields: ['#6a5a50', '#4c4040', '#7c6450', '#5a4a44', '#8a6a48', '#44383a'],
    mountains: ['#4a3438', '#6a4a48', '#9a6a58'], snowcap: '#c88a50',
    water: ['#8a2008', '#ff8a20', '#ffe490'], lava: true,
  },
  sunken: {
    skyTop: '#3a86b4', skyMid: '#8cc8d4', horizon: '#eaf0d0', haze: '#b4d8d0', cloudLit: '#f8fff0', cloudShade: '#8ab0c0',
    sun: '#ffe0b0', sunI: 2.4, hemiSky: '#bce4f4', hemiGround: '#3a7a70', hemiI: 1.3, amb: '#e0f8f0', ambI: 0.22, rim: '#7ae8d8', rimI: 0.75,
    fog: [9, 100], shadow: 0.4,
    grass: '#78a888', grass2: '#5c8c74', grass3: '#a4c492', dry: '#c0b888', dirt: '#8a7a64', path: '#cac0a4', path2: '#a49c84', kerb: '#dcd4bc',
    leaf: ['#3f8a6a', '#5aa078', '#2f7468', '#86a850', '#4a9488'], pine: ['#2c6a5c', '#3a7c64'], trunk: '#5a4a38',
    rock: '#94a098', moss: '#4a9a78', flowers: ['#ffffff', '#ff9a8a', '#ffe27a'],
    fields: ['#7aa888', '#5c9078', '#96b880', '#6a9c90', '#a8b878', '#548470'],
    mountains: ['#4a8080', '#6a9ca8', '#9cc4c8'], snowcap: '#d8ece4',
    water: ['#146068', '#46bcb0', '#e8fff4'], lava: false, drowned: true,
  },
};

export const LOOK_KEYS = ['meadow', 'dunes', 'frost', 'ash', 'shadow'];

// The look of the field being fought on. A December field has its own; a field (or theme) that repaints the meadow keeps
// its own greens and road colour, so a desert or alpine map still reads as one.
export function lookFor(game, bi, B, themed = false) {
  const key = game.decBiome || LOOK_KEYS[bi] || 'meadow';
  const L = { ...(BASE[key] || BASE.meadow), key };
  const own = !game.decBiome && bi === 0 && (game.map?.look || themed);
  if (own) Object.assign(L, { grass: shade(B.grass, -0.06), grass2: shade(B.grass, -0.18), grass3: shade(B.grass, 0.16), path: B.path, path2: shade(B.path, -0.18), themed: true });
  return L;
}
