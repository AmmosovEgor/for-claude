import type { Element } from './elements';
import type { ModifierDef } from './modifiers';
import { MODIFIERS } from './modifiers';
import type { TerrainPatch } from '../sim/types';

export interface BiomeDef {
  id: string;
  name: string;
  desc: string;
  /** Ground gradient colors + decoration color */
  ground: [string, string];
  deco: string;
  decoKinds: string[];
  obstacles: { kind: string; solid: boolean; count: [number, number]; r: [number, number] }[];
  terrain: { kind: TerrainPatch['kind']; count: [number, number]; r: [number, number] }[];
  grip: number;
  weather: Record<string, number>;
  element: Element;
  wild: string[];
  /** Ambient darkness 0..1 (visual only). */
  dark: number;
  hazard: string;
}

export const BIOMES: Record<string, BiomeDef> = {
  meadow: {
    id: 'meadow', name: 'Ветреные луга', desc: 'Открытые луга, где начинают путь все тренеры.',
    ground: ['#7ccf6a', '#5fb456'], deco: '#4b9a45', decoKinds: ['grass', 'flower'],
    obstacles: [{ kind: 'rock', solid: true, count: [2, 4], r: [22, 36] }, { kind: 'bush', solid: false, count: [3, 6], r: [30, 48] }],
    terrain: [{ kind: 'grass', count: [3, 5], r: [70, 120] }],
    grip: 1, weather: { w_clear: 5, w_rain: 2, w_wind: 2, w_sun: 1 }, element: 'gale',
    wild: ['vetrushka', 'kolyuchka', 'mohozhuk', 'pushinka', 'rostok'], dark: 0, hazard: 'Нет опасностей',
  },
  forest: {
    id: 'forest', name: 'Шепчущая чаща', desc: 'Густой лес. Кусты замедляют, иногда распускаются целебные цветы.',
    ground: ['#3f8a45', '#2f6e3a'], deco: '#245a2c', decoKinds: ['grass', 'leaf', 'mushroom'],
    obstacles: [{ kind: 'tree', solid: true, count: [5, 8], r: [26, 40] }, { kind: 'bush', solid: false, count: [5, 8], r: [34, 54] }],
    terrain: [{ kind: 'mud', count: [1, 2], r: [60, 90] }, { kind: 'grass', count: [3, 5], r: [70, 120] }],
    grip: 1, weather: { w_clear: 3, w_rain: 4, w_fog: 3 }, element: 'flora',
    wild: ['mohozhuk', 'kolyuchka', 'rostok', 'tumanchik', 'shipogriv'], dark: 0.1, hazard: 'Целебные цветы',
  },
  volcano: {
    id: 'volcano', name: 'Пепельный кратер', desc: 'Раскалённые склоны. Лава жжёт, а земля извергается.',
    ground: ['#5a3a30', '#3e2722'], deco: '#ff6a2b', decoKinds: ['crack', 'ash'],
    obstacles: [{ kind: 'rock', solid: true, count: [4, 6], r: [24, 42] }],
    terrain: [{ kind: 'lava', count: [3, 5], r: [45, 80] }],
    grip: 1, weather: { w_sun: 5, w_clear: 2, w_sandstorm: 1 }, element: 'fire',
    wild: ['lavitka', 'peplonos', 'ugolek', 'kamushek', 'magmopantsir'], dark: 0.05, hazard: 'Извержения и лава',
  },
  coast: {
    id: 'coast', name: 'Приливный берег', desc: 'Песок и лужи. Вода намачивает и замедляет, прилив накатывает.',
    ground: ['#e8d49a', '#d8bf80'], deco: '#c4a868', decoKinds: ['shell', 'pebble'],
    obstacles: [{ kind: 'rock', solid: true, count: [3, 5], r: [22, 38] }, { kind: 'coral', solid: true, count: [1, 3], r: [20, 30] }],
    terrain: [{ kind: 'water', count: [3, 5], r: [70, 120] }],
    grip: 1, weather: { w_clear: 3, w_rain: 3, w_wind: 2, w_storm: 1 }, element: 'water',
    wild: ['galechnik', 'kapelka', 'studenets', 'vetrushka', 'skalokrab'], dark: 0, hazard: 'Прилив',
  },
  peaks: {
    id: 'peaks', name: 'Грозовой пик', desc: 'Вершины, где всегда грохочет. Молнии бьют в землю.',
    ground: ['#6a6f80', '#50556a'], deco: '#ffe14d', decoKinds: ['pebble', 'crack'],
    obstacles: [{ kind: 'rock', solid: true, count: [4, 6], r: [26, 44] }, { kind: 'crystal', solid: true, count: [1, 3], r: [16, 24] }],
    terrain: [],
    grip: 1, weather: { w_storm: 6, w_wind: 2, w_clear: 1 }, element: 'spark',
    wild: ['iskrik', 'burekryl', 'mohozhuk', 'vetrushka', 'gromozhuk'], dark: 0.15, hazard: 'Удары молний',
  },
  canyon: {
    id: 'canyon', name: 'Гранитный колизей', desc: 'Древний каменный амфитеатр. С уступов падают камни.',
    ground: ['#c89b6a', '#a97f52'], deco: '#8a6440', decoKinds: ['pebble', 'crack'],
    obstacles: [{ kind: 'pillar', solid: true, count: [4, 6], r: [26, 34] }, { kind: 'rock', solid: true, count: [2, 3], r: [20, 30] }],
    terrain: [{ kind: 'sand', count: [2, 4], r: [80, 130] }],
    grip: 1, weather: { w_clear: 3, w_sandstorm: 3, w_sun: 2 }, element: 'stone',
    wild: ['kamushek', 'galechnik', 'kolyuchka', 'lavitka', 'valunor'], dark: 0, hazard: 'Камнепад',
  },
  glacier: {
    id: 'glacier', name: 'Хрустальный ледник', desc: 'Скользкий лёд: трудно остановиться.',
    ground: ['#dff4ff', '#bfe3f5'], deco: '#9ccbe6', decoKinds: ['snow', 'crack'],
    obstacles: [{ kind: 'ice', solid: true, count: [4, 6], r: [22, 38] }],
    terrain: [{ kind: 'ice', count: [3, 5], r: [90, 150] }, { kind: 'snow', count: [2, 3], r: [60, 100] }],
    grip: 0.55, weather: { w_snow: 5, w_clear: 2, w_aurora: 1, w_wind: 1 }, element: 'frost',
    wild: ['snezhok', 'studenets', 'tumanchik', 'ledozhor', 'ineevik'], dark: 0, hazard: 'Скользкий лёд',
  },
  ruins: {
    id: 'ruins', name: 'Обитель сумрака', desc: 'Руины в вечных сумерках. Тени хватают за лапы.',
    ground: ['#3a3450', '#2a2540'], deco: '#8a4dff', decoKinds: ['rune', 'crack'],
    obstacles: [{ kind: 'pillar', solid: true, count: [3, 5], r: [24, 32] }, { kind: 'grave', solid: true, count: [2, 4], r: [16, 22] }],
    terrain: [{ kind: 'mud', count: [1, 2], r: [60, 90] }],
    grip: 1, weather: { w_fog: 5, w_clear: 2, w_storm: 1 }, element: 'shadow',
    wild: ['tenek', 'tumanchik', 'peplonos', 'prizrasova', 'zolomrak'], dark: 0.55, hazard: 'Тьма и теневые хватки',
  },
  cliffs: {
    id: 'cliffs', name: 'Небесные утёсы', desc: 'Высоко в облаках. Порывы ветра сносят всех в сторону.',
    ground: ['#a8c8a0', '#8fb088'], deco: '#e8fff5', decoKinds: ['grass', 'cloud'],
    obstacles: [{ kind: 'rock', solid: true, count: [3, 5], r: [22, 36] }],
    terrain: [{ kind: 'grass', count: [2, 4], r: [70, 110] }],
    grip: 1, weather: { w_wind: 5, w_clear: 3, w_storm: 1 }, element: 'gale',
    wild: ['pushinka', 'vetrushka', 'burekryl', 'tumanchik', 'vihrekryl'], dark: 0, hazard: 'Порывы ветра',
  },
  swamp: {
    id: 'swamp', name: 'Туманные топи', desc: 'Грязь замедляет, ядовитые пузыри проклинают.',
    ground: ['#5a6a48', '#46553a'], deco: '#8aa060', decoKinds: ['grass', 'mushroom'],
    obstacles: [{ kind: 'tree', solid: true, count: [2, 4], r: [24, 34] }, { kind: 'bush', solid: false, count: [3, 5], r: [30, 46] }],
    terrain: [{ kind: 'mud', count: [3, 5], r: [70, 120] }, { kind: 'water', count: [1, 2], r: [60, 90] }],
    grip: 0.9, weather: { w_fog: 4, w_rain: 4, w_clear: 1 }, element: 'shadow',
    wild: ['studenets', 'mohozhuk', 'tumanchik', 'kapelka', 'tenek'], dark: 0.2, hazard: 'Грязь и ядовитые пузыри',
  },
  hall: {
    id: 'hall', name: 'Зал Чемпионов', desc: 'Мраморный зал, где решается судьба Лиги.',
    ground: ['#e8e0f0', '#cfc4e0'], deco: '#b8a8d8', decoKinds: ['tile', 'rune'],
    obstacles: [{ kind: 'pillar', solid: true, count: [4, 4], r: [28, 28] }],
    terrain: [],
    grip: 1, weather: { w_clear: 6, w_aurora: 1 }, element: 'neutral',
    wild: [], dark: 0, hazard: 'Нет',
  },
};

/** Environmental hazard behaviours per biome (global modifiers with onWorld hooks). */
const biomeMods: ModifierDef[] = [
  { id: 'b_meadow', name: 'Луга', icon: '🌾', category: 'biome', desc: 'Открытое поле.' },
  { id: 'b_forest', name: 'Чаща', icon: '🌳', category: 'biome', stats: { elem_flora: 0.1 }, desc: 'Флора +10%. Распускаются целебные цветы.',
    hooks: {
      onWorld(w, dt) {
        w.everyTimer('bloom', 11, dt, () => {
          const p = w.randomOpenPoint(60);
          w.spawnPickup(p.x, p.y, 'bloom', 0.15);
        });
      },
    } },
  { id: 'b_volcano', name: 'Кратер', icon: '🌋', category: 'biome', stats: { elem_fire: 0.15 }, desc: 'Огонь +15%. Земля извергается огнём.',
    hooks: {
      onWorld(w, dt) {
        w.everyTimer('eruption', 6.5, dt, () => {
          const n = w.rng.int(2, 3);
          for (let i = 0; i < n; i++) {
            const t = w.rng.chance(0.6) ? w.rng.pick(w.living()) : null;
            const p = t ? { x: t.x + w.rng.range(-90, 90), y: t.y + w.rng.range(-90, 90) } : w.randomOpenPoint(40);
            w.envTelegraph(p.x, p.y, 75, 1.3, { element: 'fire', power: 0.1, visual: 'eruption', status: { id: 'burn', chance: 1, dur: 3 }, knock: 200 });
          }
        });
      },
    } },
  { id: 'b_coast', name: 'Берег', icon: '🌊', category: 'biome', stats: { elem_water: 0.1 }, desc: 'Вода +10%. Прилив то накатывает, то отступает.',
    hooks: {
      onWorld(w) {
        const s = 0.75 + 0.45 * Math.sin(w.state.time * 0.35);
        for (const t of w.state.arena.terrain) if (t.kind === 'water') t.scale = s;
      },
    } },
  { id: 'b_peaks', name: 'Пик', icon: '🏔️', category: 'biome', stats: { elem_spark: 0.12 }, desc: 'Искра +12%. Бьют молнии.',
    hooks: {
      onWorld(w, dt) {
        w.everyTimer('peakbolt', 4.2, dt, () => {
          const t = w.rng.pick(w.living());
          if (!t) return;
          w.envTelegraph(t.x + w.rng.range(-60, 60), t.y + w.rng.range(-60, 60), 60, 0.85, { element: 'spark', power: 0.08, visual: 'lightning', status: { id: 'shock', chance: 0.6, dur: 0.4 } });
        });
      },
    } },
  { id: 'b_canyon', name: 'Колизей', icon: '🏛️', category: 'biome', stats: { elem_stone: 0.12 }, desc: 'Камень +12%. С уступов падают камни.',
    hooks: {
      onWorld(w, dt) {
        w.everyTimer('rockfall', 5, dt, () => {
          for (let i = 0; i < 3; i++) {
            const p = w.randomOpenPoint(40);
            w.envTelegraph(p.x, p.y, 55, 1.1, { element: 'stone', power: 0.08, visual: 'rockfall', stun: 0.5 });
          }
        });
      },
    } },
  { id: 'b_glacier', name: 'Ледник', icon: '🧊', category: 'biome', stats: { elem_frost: 0.12 }, desc: 'Лёд +12%. Скользко.' },
  { id: 'b_ruins', name: 'Руины', icon: '🏚️', category: 'biome', stats: { elem_shadow: 0.12 }, desc: 'Тень +12%. Темно. Тени хватают за лапы.',
    hooks: {
      onWorld(w, dt) {
        w.everyTimer('grasp', 7, dt, () => {
          const t = w.rng.pick(w.living());
          if (!t || w.elementsOf(t).includes('shadow')) return;
          w.envTelegraph(t.x, t.y, 55, 1.0, { element: 'shadow', power: 0.04, visual: 'grasp', status: { id: 'root', chance: 1, dur: 1.2 } });
        });
      },
    } },
  { id: 'b_cliffs', name: 'Утёсы', icon: '☁️', category: 'biome', stats: { elem_gale: 0.12 }, desc: 'Ветер +12%. Сильные порывы ветра.',
    hooks: {
      onWorld(w, dt) {
        const v = w.state.vars;
        w.everyTimer('gust', 7.5, dt, () => {
          const a = w.rng.range(0, Math.PI * 2);
          v.gustX = Math.cos(a);
          v.gustY = Math.sin(a);
          v.gustT = 1.6;
          w.emit({ t: 'gust', dx: v.gustX, dy: v.gustY });
        });
        if ((v.gustT ?? 0) > 0) {
          v.gustT -= dt;
          for (const c of w.living()) {
            const k = 1 - Math.min(0.9, c.stats.knockResist ?? 0);
            c.vx += v.gustX * 700 * dt * k;
            c.vy += v.gustY * 700 * dt * k;
          }
          for (const p of w.state.projectiles) { p.vx += v.gustX * 400 * dt; p.vy += v.gustY * 400 * dt; }
        }
      },
    } },
  { id: 'b_swamp', name: 'Топи', icon: '🪷', category: 'biome', desc: 'Ядовитые пузыри проклинают тех, кто рядом.',
    hooks: {
      onWorld(w, dt) {
        w.everyTimer('bubble', 6, dt, () => {
          const p = w.randomOpenPoint(40);
          w.envField(p.x, p.y, 80, 3.5, { element: 'shadow', power: 0.01, visual: 'miasma', status: { id: 'curse', chance: 0.5, dur: 3 } });
        });
      },
    } },
  { id: 'b_hall', name: 'Зал', icon: '🏟️', category: 'biome', desc: 'Честный бой.' },
];
for (const m of biomeMods) MODIFIERS[m.id] = m;

export function getBiome(id: string): BiomeDef {
  const b = BIOMES[id];
  if (!b) throw new Error(`Unknown biome ${id}`);
  return b;
}

export const ROUTE_BIOMES = ['meadow', 'forest', 'volcano', 'coast', 'peaks', 'canyon', 'glacier', 'ruins', 'cliffs', 'swamp'];
