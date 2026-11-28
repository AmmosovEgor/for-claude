import type { Element } from './elements';

export type MoveKind = 'projectile' | 'melee' | 'dash' | 'nova' | 'blast' | 'zone' | 'buff' | 'beam' | 'lob';
export type MoveTier = 'basic' | 'skill' | 'ult';

export interface StatusSpec {
  id: string;
  chance: number;
  dur: number;
  stacks?: number;
}

export interface MoveDef {
  id: string;
  name: string;
  element: Element;
  tier: MoveTier;
  kind: MoveKind;
  desc: string;
  cd: number;
  power: number;
  windup?: number;
  // projectile
  speed?: number;
  r?: number;
  range?: number;
  count?: number;
  spread?: number;
  pierce?: number;
  bounce?: number;
  homing?: number;
  explodeR?: number;
  // melee
  arc?: number;
  reach?: number;
  // dash
  dist?: number;
  dashTime?: number;
  // nova / blast
  aoe?: number;
  delay?: number;
  castRange?: number;
  pattern?: 'single' | 'scatter' | 'line';
  patternCount?: number;
  // zone
  zone?: { r: number; dur: number; tick: number; power: number; slow?: number; heal?: number; onSelf?: boolean; pull?: number; visual?: string };
  // buff
  buff?: { mod: string; dur: number; shieldPct?: number; healPct?: number; allies?: boolean };
  // beam
  width?: number;
  status?: StatusSpec;
  knock?: number;
  drain?: number;
  stun?: number;
  /** AI hint: distance at which the move is worth using. */
  aiRange: number;
}

const M: MoveDef[] = [
  // ---------------- BASIC ATTACKS ----------------
  { id: 'ember', name: 'Искры', element: 'fire', tier: 'basic', kind: 'projectile', desc: 'Быстрые огненные искры. Иногда поджигают.',
    cd: 0.42, power: 11, speed: 540, r: 7, range: 430, status: { id: 'burn', chance: 0.15, dur: 3 }, aiRange: 380 },
  { id: 'bubble', name: 'Пузырь', element: 'water', tier: 'basic', kind: 'projectile', desc: 'Тяжёлый пузырь: толкает и намачивает.',
    cd: 0.55, power: 13, speed: 400, r: 10, range: 390, knock: 70, status: { id: 'wet', chance: 0.45, dur: 4 }, aiRange: 340 },
  { id: 'vine_whip', name: 'Лоза-хлыст', element: 'flora', tier: 'basic', kind: 'melee', desc: 'Широкий удар лозой с отбрасыванием.',
    cd: 0.48, power: 18, arc: 1.8, reach: 92, knock: 110, status: { id: 'root', chance: 0.06, dur: 0.8 }, aiRange: 70 },
  { id: 'zap', name: 'Разряд', element: 'spark', tier: 'basic', kind: 'projectile', desc: 'Очень быстрый слабый разряд. Может парализовать.',
    cd: 0.3, power: 8.5, speed: 760, r: 6, range: 450, status: { id: 'shock', chance: 0.07, dur: 0.35 }, aiRange: 400 },
  { id: 'rock_smash', name: 'Удар валуном', element: 'stone', tier: 'basic', kind: 'melee', desc: 'Медленный, но сокрушительный удар.',
    cd: 0.72, power: 25, arc: 1.4, reach: 62, knock: 200, aiRange: 58 },
  { id: 'ice_shard', name: 'Ледяной осколок', element: 'frost', tier: 'basic', kind: 'projectile', desc: 'Осколок льда, охлаждает цель.',
    cd: 0.45, power: 10, speed: 580, r: 7, range: 430, status: { id: 'chill', chance: 0.35, dur: 3 }, aiRange: 380 },
  { id: 'shadow_claw', name: 'Теневой коготь', element: 'shadow', tier: 'basic', kind: 'melee', desc: 'Быстрые удары, крадущие жизнь.',
    cd: 0.38, power: 15, arc: 1.8, reach: 64, drain: 0.12, status: { id: 'curse', chance: 0.08, dur: 3 }, aiRange: 60 },
  { id: 'air_cutter', name: 'Воздушный серп', element: 'gale', tier: 'basic', kind: 'projectile', desc: 'Серп ветра, пробивает несколько целей.',
    cd: 0.46, power: 9.5, speed: 620, r: 9, range: 390, pierce: 2, aiRange: 350 },
  { id: 'tackle', name: 'Таран', element: 'neutral', tier: 'basic', kind: 'melee', desc: 'Простой удар телом.',
    cd: 0.55, power: 17, arc: 1.3, reach: 56, knock: 120, aiRange: 52 },
  { id: 'spit', name: 'Плевок', element: 'neutral', tier: 'basic', kind: 'projectile', desc: 'Неприятный плевок.',
    cd: 0.5, power: 10, speed: 480, r: 8, range: 360, aiRange: 320 },

  // ---------------- FIRE ----------------
  { id: 'fireball', name: 'Огненный шар', element: 'fire', tier: 'skill', kind: 'projectile', desc: 'Взрывается при попадании и поджигает.',
    cd: 4, power: 28, speed: 430, r: 14, range: 480, explodeR: 75, status: { id: 'burn', chance: 0.7, dur: 4 }, aiRange: 420 },
  { id: 'flame_dash', name: 'Огненный рывок', element: 'fire', tier: 'skill', kind: 'dash', desc: 'Рывок сквозь врагов, оставляя ожоги.',
    cd: 5, power: 22, dist: 230, dashTime: 0.18, status: { id: 'burn', chance: 0.6, dur: 3 }, aiRange: 200 },
  { id: 'fire_ring', name: 'Кольцо пламени', element: 'fire', tier: 'skill', kind: 'nova', desc: 'Взрыв пламени вокруг себя.',
    cd: 7, power: 26, aoe: 125, knock: 230, windup: 0.15, status: { id: 'burn', chance: 0.8, dur: 3 }, aiRange: 110 },
  { id: 'lava_pool', name: 'Лавовая лужа', element: 'fire', tier: 'skill', kind: 'zone', desc: 'Лужа лавы, жгущая всех врагов в ней.',
    cd: 8, power: 0, castRange: 420, zone: { r: 85, dur: 4.5, tick: 0.5, power: 7, visual: 'lava' }, status: { id: 'burn', chance: 0.35, dur: 2 }, aiRange: 380 },
  { id: 'meteor', name: 'Метеорит', element: 'fire', tier: 'ult', kind: 'blast', desc: 'Огромный метеорит падает в указанную точку.',
    cd: 16, power: 78, aoe: 145, delay: 1.0, castRange: 520, knock: 320, status: { id: 'burn', chance: 1, dur: 5, stacks: 2 }, aiRange: 480 },

  // ---------------- WATER ----------------
  { id: 'water_jet', name: 'Водомёт', element: 'water', tier: 'skill', kind: 'beam', desc: 'Мощная струя: пробивает и отбрасывает.',
    cd: 4.5, power: 26, range: 390, width: 22, knock: 200, windup: 0.2, status: { id: 'wet', chance: 1, dur: 4 }, aiRange: 360 },
  { id: 'tidal_wave', name: 'Приливная волна', element: 'water', tier: 'skill', kind: 'projectile', desc: 'Широкая волна сносит всех на пути.',
    cd: 7, power: 22, speed: 340, r: 32, range: 440, pierce: 99, knock: 280, status: { id: 'wet', chance: 1, dur: 4 }, aiRange: 380 },
  { id: 'aqua_shield', name: 'Водный щит', element: 'water', tier: 'skill', kind: 'buff', desc: 'Щит на 30% здоровья и регенерация.',
    cd: 11, power: 0, buff: { mod: 'buff_aqua', dur: 5, shieldPct: 0.3 }, aiRange: 500 },
  { id: 'whirlpool', name: 'Водоворот', element: 'water', tier: 'skill', kind: 'zone', desc: 'Водоворот затягивает и замедляет врагов.',
    cd: 9, power: 0, castRange: 400, zone: { r: 110, dur: 4, tick: 0.5, power: 5, slow: 0.4, pull: 90, visual: 'whirl' }, status: { id: 'wet', chance: 1, dur: 3 }, aiRange: 380 },
  { id: 'tsunami', name: 'Цунами', element: 'water', tier: 'ult', kind: 'nova', desc: 'Гигантская волна вокруг себя.',
    cd: 18, power: 58, aoe: 230, knock: 460, windup: 0.45, status: { id: 'wet', chance: 1, dur: 5 }, aiRange: 190 },

  // ---------------- FLORA ----------------
  { id: 'razor_leaf', name: 'Бритвенные листья', element: 'flora', tier: 'skill', kind: 'projectile', desc: 'Веер острых листьев.',
    cd: 3.5, power: 8, speed: 520, r: 6, range: 340, count: 5, spread: 0.65, aiRange: 300 },
  { id: 'entangle', name: 'Опутывание', element: 'flora', tier: 'skill', kind: 'blast', desc: 'Корни вырываются из земли и обездвиживают.',
    cd: 6, power: 14, aoe: 85, delay: 0.6, castRange: 400, status: { id: 'root', chance: 1, dur: 1.5 }, aiRange: 380 },
  { id: 'photosynth', name: 'Фотосинтез', element: 'flora', tier: 'skill', kind: 'buff', desc: 'Сильная регенерация на 5 секунд.',
    cd: 12, power: 0, buff: { mod: 'buff_regen', dur: 5, healPct: 0.08 }, aiRange: 600 },
  { id: 'thorn_field', name: 'Поле шипов', element: 'flora', tier: 'skill', kind: 'zone', desc: 'Шипы ранят и замедляют врагов.',
    cd: 8, power: 0, castRange: 380, zone: { r: 115, dur: 5, tick: 0.5, power: 6, slow: 0.25, visual: 'thorns' }, aiRange: 340 },
  { id: 'world_roots', name: 'Корни мира', element: 'flora', tier: 'ult', kind: 'nova', desc: 'Корни сковывают всех вокруг.',
    cd: 18, power: 52, aoe: 210, windup: 0.3, status: { id: 'root', chance: 1, dur: 2.2 }, aiRange: 190 },

  // ---------------- SPARK ----------------
  { id: 'thunderbolt', name: 'Молния', element: 'spark', tier: 'skill', kind: 'beam', desc: 'Мгновенный удар молнии по линии.',
    cd: 4.5, power: 32, range: 460, width: 16, windup: 0.12, status: { id: 'shock', chance: 0.45, dur: 0.4 }, aiRange: 420 },
  { id: 'volt_dash', name: 'Вольт-рывок', element: 'spark', tier: 'skill', kind: 'dash', desc: 'Молниеносный рывок, парализующий врагов.',
    cd: 4, power: 18, dist: 270, dashTime: 0.13, status: { id: 'shock', chance: 0.5, dur: 0.4 }, aiRange: 240 },
  { id: 'ball_lightning', name: 'Шаровая молния', element: 'spark', tier: 'skill', kind: 'projectile', desc: 'Медленная самонаводящаяся молния.',
    cd: 7, power: 28, speed: 230, r: 16, range: 700, pierce: 99, homing: 2.6, status: { id: 'shock', chance: 0.6, dur: 0.4 }, aiRange: 500 },
  { id: 'static_field', name: 'Статическое поле', element: 'spark', tier: 'skill', kind: 'zone', desc: 'Электрическое поле с шансом паралича.',
    cd: 8, power: 0, castRange: 400, zone: { r: 120, dur: 4, tick: 0.4, power: 6, visual: 'static' }, status: { id: 'shock', chance: 0.18, dur: 0.35 }, aiRange: 360 },
  { id: 'thunderstorm', name: 'Громовой шторм', element: 'spark', tier: 'ult', kind: 'blast', desc: 'Град молний обрушивается на область.',
    cd: 18, power: 38, aoe: 72, delay: 0.7, castRange: 480, pattern: 'scatter', patternCount: 6, status: { id: 'shock', chance: 0.5, dur: 0.4 }, aiRange: 440 },

  // ---------------- STONE ----------------
  { id: 'rock_throw', name: 'Бросок камня', element: 'stone', tier: 'skill', kind: 'lob', desc: 'Камень летит по дуге через препятствия.',
    cd: 4, power: 30, speed: 520, castRange: 440, explodeR: 78, stun: 0.35, aiRange: 420 },
  { id: 'harden', name: 'Закалка', element: 'stone', tier: 'skill', kind: 'buff', desc: '+60% защиты и неподвижность на 4 с.',
    cd: 10, power: 0, buff: { mod: 'buff_harden', dur: 4 }, aiRange: 300 },
  { id: 'earthquake', name: 'Землетрясение', element: 'stone', tier: 'skill', kind: 'nova', desc: 'Удар по земле оглушает всех вокруг.',
    cd: 8, power: 32, aoe: 175, windup: 0.35, stun: 0.5, knock: 120, aiRange: 150 },
  { id: 'boulder_roll', name: 'Перекат валуна', element: 'stone', tier: 'skill', kind: 'dash', desc: 'Таран, раскидывающий врагов.',
    cd: 5.5, power: 28, dist: 250, dashTime: 0.22, knock: 300, aiRange: 220 },
  { id: 'stone_edge', name: 'Каменные пики', element: 'stone', tier: 'ult', kind: 'blast', desc: 'Ряд каменных пик вырывается по линии.',
    cd: 16, power: 46, aoe: 58, delay: 0.45, castRange: 480, pattern: 'line', patternCount: 6, stun: 0.6, aiRange: 420 },

  // ---------------- FROST ----------------
  { id: 'frost_breath', name: 'Морозное дыхание', element: 'frost', tier: 'skill', kind: 'melee', desc: 'Конус холода, сильно охлаждает.',
    cd: 4, power: 18, arc: 0.95, reach: 165, status: { id: 'chill', chance: 1, dur: 3, stacks: 2 }, aiRange: 150 },
  { id: 'icicle_spear', name: 'Сосулька-копьё', element: 'frost', tier: 'skill', kind: 'projectile', desc: 'Пробивающее копьё изо льда.',
    cd: 4, power: 30, speed: 820, r: 9, range: 540, pierce: 2, status: { id: 'chill', chance: 0.8, dur: 3 }, aiRange: 480 },
  { id: 'blizzard', name: 'Метель', element: 'frost', tier: 'skill', kind: 'zone', desc: 'Снежная буря, замедляющая врагов.',
    cd: 9, power: 0, castRange: 400, zone: { r: 135, dur: 5, tick: 0.5, power: 5, slow: 0.2, visual: 'snow' }, status: { id: 'chill', chance: 0.6, dur: 2 }, aiRange: 380 },
  { id: 'frost_armor', name: 'Ледяная броня', element: 'frost', tier: 'skill', kind: 'buff', desc: 'Щит и шипы холода на 5 с.',
    cd: 11, power: 0, buff: { mod: 'buff_frost_armor', dur: 5, shieldPct: 0.22 }, aiRange: 300 },
  { id: 'absolute_zero', name: 'Абсолютный ноль', element: 'frost', tier: 'ult', kind: 'nova', desc: 'Замораживает всех вокруг.',
    cd: 18, power: 40, aoe: 230, windup: 0.4, status: { id: 'chill', chance: 1, dur: 3, stacks: 4 }, aiRange: 200 },

  // ---------------- SHADOW ----------------
  { id: 'shadow_ball', name: 'Теневой шар', element: 'shadow', tier: 'skill', kind: 'projectile', desc: 'Наводящийся шар тьмы, проклинает.',
    cd: 4, power: 26, speed: 460, r: 13, range: 520, homing: 1.4, status: { id: 'curse', chance: 0.6, dur: 4 }, aiRange: 440 },
  { id: 'shadow_step', name: 'Шаг в тень', element: 'shadow', tier: 'skill', kind: 'dash', desc: 'Длинный теневой рывок с уроном.',
    cd: 3.5, power: 20, dist: 290, dashTime: 0.14, aiRange: 260 },
  { id: 'nightmare', name: 'Кошмар', element: 'shadow', tier: 'skill', kind: 'blast', desc: 'Кошмар оглушает и проклинает.',
    cd: 7, power: 22, aoe: 90, delay: 0.5, castRange: 420, stun: 0.6, status: { id: 'curse', chance: 1, dur: 4 }, aiRange: 400 },
  { id: 'drain_life', name: 'Иссушение', element: 'shadow', tier: 'skill', kind: 'beam', desc: 'Луч, возвращающий половину урона.',
    cd: 6, power: 24, range: 330, width: 18, drain: 0.5, windup: 0.1, aiRange: 300 },
  { id: 'shadow_storm', name: 'Буря теней', element: 'shadow', tier: 'ult', kind: 'projectile', desc: 'Кольцо из 14 теневых клинков.',
    cd: 17, power: 20, speed: 430, r: 10, range: 420, count: 14, spread: Math.PI * 2, pierce: 1, status: { id: 'curse', chance: 0.4, dur: 3 }, aiRange: 260 },

  // ---------------- GALE ----------------
  { id: 'gust', name: 'Порыв', element: 'gale', tier: 'skill', kind: 'melee', desc: 'Сносящий порыв ветра.',
    cd: 4, power: 12, arc: 1.1, reach: 170, knock: 420, aiRange: 150 },
  { id: 'tailwind', name: 'Попутный ветер', element: 'gale', tier: 'skill', kind: 'buff', desc: '+40% скорости и +25% скорости атаки.',
    cd: 10, power: 0, buff: { mod: 'buff_haste', dur: 4 }, aiRange: 500 },
  { id: 'tornado', name: 'Торнадо', element: 'gale', tier: 'skill', kind: 'projectile', desc: 'Медленный смерч, проходящий сквозь всё.',
    cd: 6.5, power: 24, speed: 270, r: 26, range: 600, pierce: 99, knock: 140, aiRange: 420 },
  { id: 'wing_slash', name: 'Крыло-клинок', element: 'gale', tier: 'skill', kind: 'dash', desc: 'Стремительный режущий рывок.',
    cd: 4, power: 20, dist: 250, dashTime: 0.15, aiRange: 230 },
  { id: 'hurricane', name: 'Ураган', element: 'gale', tier: 'ult', kind: 'zone', desc: 'Ураган затягивает и терзает врагов.',
    cd: 18, power: 0, castRange: 440, zone: { r: 165, dur: 5, tick: 0.35, power: 9, slow: 0.3, pull: 160, visual: 'hurricane' }, aiRange: 400 },

  // ---------------- NEUTRAL ----------------
  { id: 'quick_attack', name: 'Быстрая атака', element: 'neutral', tier: 'skill', kind: 'dash', desc: 'Короткий стремительный выпад.',
    cd: 3, power: 15, dist: 200, dashTime: 0.12, aiRange: 190 },
  { id: 'roar', name: 'Рёв', element: 'neutral', tier: 'skill', kind: 'nova', desc: 'Отталкивает врагов и придаёт ярости.',
    cd: 9, power: 6, aoe: 150, knock: 340, buff: { mod: 'buff_rage', dur: 4 }, aiRange: 130 },
  { id: 'focus', name: 'Концентрация', element: 'neutral', tier: 'skill', kind: 'buff', desc: '+30% шанса крита на 4 с.',
    cd: 10, power: 0, buff: { mod: 'buff_focus', dur: 4 }, aiRange: 400 },
  { id: 'recover', name: 'Восстановление', element: 'neutral', tier: 'skill', kind: 'buff', desc: 'Мгновенно лечит 22% здоровья.',
    cd: 15, power: 0, buff: { mod: 'buff_regen', dur: 1, healPct: 0.22 }, aiRange: 600 },
  { id: 'hyper_beam', name: 'Гиперлуч', element: 'neutral', tier: 'ult', kind: 'beam', desc: 'Разрушительный луч после долгой зарядки.',
    cd: 16, power: 85, range: 560, width: 30, windup: 0.7, knock: 300, aiRange: 500 },
];

export const MOVES: Record<string, MoveDef> = Object.fromEntries(M.map((m) => [m.id, m]));

export function getMove(id: string): MoveDef {
  const m = MOVES[id];
  if (!m) throw new Error(`Unknown move ${id}`);
  return m;
}

export const MOVE_KIND_LABEL: Record<MoveKind, string> = {
  projectile: 'снаряд', melee: 'ближний бой', dash: 'рывок', nova: 'волна', blast: 'удар по области',
  zone: 'зона', buff: 'усиление', beam: 'луч', lob: 'навесной',
};

export const TIER_LABEL: Record<MoveTier, string> = { basic: 'Базовая', skill: 'Умение', ult: 'Ультимейт' };

/** Moves a creature of the given elements can learn (by tier). */
export function learnableMoves(elements: readonly Element[], tier?: MoveTier): MoveDef[] {
  return M.filter((m) => (elements.includes(m.element) || m.element === 'neutral') && (!tier || m.tier === tier));
}
