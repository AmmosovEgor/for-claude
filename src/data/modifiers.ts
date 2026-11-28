/**
 * The modifier system. Everything that changes numbers in a fight — items,
 * traits, statuses, buffs, weather, biome, time of day, season, arena rules,
 * trainer personality, event blessings and curses — is a ModifierDef.
 *
 * Defs are static code (they may contain hook functions). Runtime state only
 * stores `{ id, stacks, time, data }`, so snapshots stay pure data.
 */
import type { Element } from './elements';
import { ELEMENT_LIST, ELEMENTS } from './elements';
import type { CreatureState, ModInstance } from '../sim/types';
import type { MoveDef } from './moves';
import type { RunStatKey } from './stats';
import type { World } from '../sim/world';

export type ModCategory =
  | 'item' | 'trait' | 'train' | 'status' | 'buff' | 'weather' | 'time' | 'season'
  | 'biome' | 'rule' | 'trainer' | 'blessing' | 'curse';

export type Rarity = 'common' | 'rare' | 'epic' | 'legendary' | 'cursed';

export interface HitInfo {
  amount: number;
  element: Element;
  kind: 'direct' | 'dot' | 'env';
  moveId?: string;
  melee?: boolean;
  basic?: boolean;
  crit?: boolean;
}

export interface ModHooks {
  /** Before damage is applied, attacker side. Mutate hit.amount. */
  outgoing?(w: World, self: CreatureState, target: CreatureState, hit: HitInfo, m: ModInstance): void;
  /** Before damage is applied, defender side. */
  incoming?(w: World, self: CreatureState, src: CreatureState | null, hit: HitInfo, m: ModInstance): void;
  onHit?(w: World, self: CreatureState, target: CreatureState, hit: HitInfo, m: ModInstance): void;
  onDamaged?(w: World, self: CreatureState, src: CreatureState | null, hit: HitInfo, m: ModInstance): void;
  onKill?(w: World, self: CreatureState, victim: CreatureState, m: ModInstance): void;
  onTick?(w: World, self: CreatureState, dt: number, m: ModInstance): void;
  onCast?(w: World, self: CreatureState, move: MoveDef, slot: number, m: ModInstance): void;
  onDash?(w: World, self: CreatureState, m: ModInstance): void;
  /** Global modifiers only: once per world tick. */
  onWorld?(w: World, dt: number, m: ModInstance): void;
}

export interface ModifierDef {
  id: string;
  name: string;
  desc: string;
  icon: string;
  category: ModCategory;
  rarity?: Rarity;
  /** Stat deltas per stack. */
  stats?: Record<string, number>;
  /** Out-of-battle effects for the roguelike layer. */
  run?: Partial<Record<RunStatKey, number>>;
  maxStacks?: number;
  hooks?: ModHooks;
  /** For element-themed items: shops prefer these for matching creatures. */
  affinity?: Element;
  /** Statuses that are negative (cleansable). */
  debuff?: boolean;
}

const defs: ModifierDef[] = [];
const add = (d: ModifierDef) => {
  defs.push(d);
  return d;
};

const hpFrac = (c: CreatureState) => c.hp / Math.max(1, c.maxHp);
const isDisabled = (c: CreatureState) => c.stun > 0 || c.root > 0 || c.mods.some((m) => m.id === 'chill' || m.id === 'wet');

// ======================================================================
// STATUSES
// ======================================================================
add({ id: 'burn', name: 'Ожог', icon: '🔥', category: 'status', debuff: true, maxStacks: 3,
  desc: 'Теряет здоровье каждую секунду.',
  hooks: {
    onTick(w, self, dt, m) {
      const dps = (m.data ?? 0.022) * self.maxHp * m.stacks;
      w.dot(self, m.src ?? -1, dps * dt, 'fire');
    },
  } });
add({ id: 'wet', name: 'Промок', icon: '💧', category: 'status', debuff: true, maxStacks: 1, stats: { spd: -0.08 },
  desc: 'Замедлен. Искра наносит +40% урона и снимает эффект. Огонь испаряет воду.' });
add({ id: 'chill', name: 'Озноб', icon: '❄️', category: 'status', debuff: true, maxStacks: 4, stats: { spd: -0.11, attackSpeed: -0.05 },
  desc: 'Замедлен. При 4 стаках замерзает.' });
add({ id: 'frozen', name: 'Заморожен', icon: '🧊', category: 'status', debuff: true, maxStacks: 1, stats: { def: 0.25 },
  desc: 'Не может двигаться и атаковать. Огонь разбивает лёд с бонусным уроном.' });
add({ id: 'shock', name: 'Паралич', icon: '⚡', category: 'status', debuff: true, maxStacks: 1,
  desc: 'Оглушён на мгновение.' });
add({ id: 'root', name: 'Опутан', icon: '🌱', category: 'status', debuff: true, maxStacks: 1,
  desc: 'Не может двигаться.' });
add({ id: 'curse', name: 'Проклятие', icon: '☠️', category: 'status', debuff: true, maxStacks: 2, stats: { dmgDealt: -0.12 },
  desc: 'Наносит меньше урона и медленно теряет здоровье.',
  hooks: {
    onTick(w, self, dt, m) {
      w.dot(self, m.src ?? -1, 0.01 * self.maxHp * m.stacks * dt, 'shadow');
    },
  } });
add({ id: 'stun', name: 'Оглушение', icon: '💫', category: 'status', debuff: true, maxStacks: 1, desc: 'Оглушён.' });

// ======================================================================
// BUFFS (short, in-fight)
// ======================================================================
add({ id: 'buff_harden', name: 'Закалка', icon: '🪨', category: 'buff', stats: { def: 0.6, knockResist: 1 }, desc: '+60% защиты, иммунитет к отбрасыванию.' });
add({ id: 'buff_haste', name: 'Попутный ветер', icon: '💨', category: 'buff', stats: { spd: 0.4, attackSpeed: 0.25 }, desc: 'Быстрее двигается и атакует.' });
add({ id: 'buff_regen', name: 'Регенерация', icon: '🌿', category: 'buff', stats: { regen: 0.035 }, desc: 'Быстро восстанавливает здоровье.' });
add({ id: 'buff_focus', name: 'Концентрация', icon: '🎯', category: 'buff', stats: { crit: 0.3 }, desc: '+30% шанса крита.' });
add({ id: 'buff_cheer', name: 'Поддержка тренера', icon: '📣', category: 'buff', maxStacks: 3, stats: { dmgDealt: 0.1, spd: 0.04 }, desc: 'Тренер подбадривает!' });
add({ id: 'buff_aqua', name: 'Водный щит', icon: '🫧', category: 'buff', stats: { regen: 0.012 }, desc: 'Защищён водным щитом.' });
add({ id: 'buff_frost_armor', name: 'Ледяная броня', icon: '🧊', category: 'buff', stats: { thorns: 0.35, def: 0.2 }, desc: 'Отражает урон ближнего боя.' });
add({ id: 'buff_rage', name: 'Ярость', icon: '😤', category: 'buff', stats: { dmgDealt: 0.25 }, desc: '+25% урона.' });
add({ id: 'buff_warned', name: 'Предупреждён', icon: '❗', category: 'buff', stats: { spd: 0.3 }, desc: 'Тренер крикнул: «Уворачивайся!»' });
add({ id: 'buff_tonic', name: 'Тоник', icon: '🧃', category: 'buff', stats: { spd: 0.2, attackSpeed: 0.2, dmgTaken: -0.15 }, desc: 'Тоник тренера бодрит.' });
add({ id: 'buff_adrenaline', name: 'Адреналин', icon: '💥', category: 'buff', stats: { spd: 0.25, attackSpeed: 0.3 }, desc: 'Прилив сил после победы.' });
add({ id: 'buff_boss', name: 'Мастер арены', icon: '👑', category: 'buff', stats: { maxHp: 0.35, knockResist: 0.6 }, desc: 'Сильный противник.' });
add({ id: 'buff_champion', name: 'Чемпион', icon: '🏆', category: 'buff', stats: { maxHp: 0.6, knockResist: 0.8, dmgDealt: 0.1 }, desc: 'Сильнейший тренер Лиги.' });

// ======================================================================
// ITEMS (relics held by the creature for the whole run)
// ======================================================================
add({ id: 'i_claw', name: 'Острый коготь', icon: '🗡️', category: 'item', rarity: 'common', stats: { atk: 0.12 }, desc: '+12% атаки.' });
add({ id: 'i_shell', name: 'Крепкий панцирь', icon: '🛡️', category: 'item', rarity: 'common', stats: { def: 0.15 }, desc: '+15% защиты.' });
add({ id: 'i_feather', name: 'Лёгкое перо', icon: '🪶', category: 'item', rarity: 'common', stats: { spd: 0.1, dashCd: -0.15 }, desc: '+10% скорости, рывок перезаряжается быстрее.' });
add({ id: 'i_heart', name: 'Сердце дуба', icon: '🌰', category: 'item', rarity: 'common', stats: { maxHp: 0.15 }, desc: '+15% здоровья.' });
add({ id: 'i_lens', name: 'Линза прицела', icon: '🔍', category: 'item', rarity: 'common', stats: { crit: 0.08 }, desc: '+8% шанса крита.' });
add({ id: 'i_berry', name: 'Ягодный мешочек', icon: '🍓', category: 'item', rarity: 'common', stats: { regen: 0.006 }, desc: 'Восстанавливает 0.6% здоровья в секунду.' });
add({ id: 'i_bell', name: 'Колокольчик покоя', icon: '🔔', category: 'item', rarity: 'common', stats: { cdr: 0.08 }, desc: 'Умения перезаряжаются на 8% быстрее.' });
add({ id: 'i_scope', name: 'Подзорная труба', icon: '🔭', category: 'item', rarity: 'common', stats: { range: 0.2, projSpeed: 0.2 }, desc: '+20% дальности и скорости снарядов.' });

const charms: [Element, string, string][] = [
  ['fire', 'Угольный амулет', '🧿'], ['water', 'Морская ракушка', '🐚'], ['flora', 'Семя жизни', '🌱'],
  ['spark', 'Медная катушка', '🔋'], ['stone', 'Гранитный оберег', '🗿'], ['frost', 'Вечный иней', '💎'],
  ['shadow', 'Осколок луны', '🌘'], ['gale', 'Перо буревестника', '🪁'],
];
for (const [e, name, icon] of charms) {
  add({ id: `i_charm_${e}`, name, icon, category: 'item', rarity: 'common', affinity: e,
    stats: { [`elem_${e}`]: 0.22, [`res_${e}`]: 0.1 }, desc: `+22% урона стихии «${ELEMENTS[e].name}», +10% защиты от неё.` });
}

add({ id: 'i_fang', name: 'Клык вампира', icon: '🦇', category: 'item', rarity: 'rare', stats: { lifesteal: 0.06 }, desc: 'Возвращает 6% нанесённого урона здоровьем.' });
add({ id: 'i_spikes', name: 'Шипастый ошейник', icon: '🦔', category: 'item', rarity: 'rare', stats: { thorns: 0.25, def: 0.05 }, desc: 'Отражает 25% урона ближнего боя.' });
add({ id: 'i_split', name: 'Расщепитель', icon: '🔱', category: 'item', rarity: 'rare', stats: { projCount: 1, dmgDealt: -0.08 }, desc: '+1 снаряд к каждой атаке снарядами, −8% урона.' });
add({ id: 'i_rubber', name: 'Резиновый мячик', icon: '🏀', category: 'item', rarity: 'rare', stats: { bounce: 1 }, desc: 'Снаряды отскакивают от стен один раз.' });
add({ id: 'i_drill', name: 'Бур', icon: '🪛', category: 'item', rarity: 'rare', stats: { pierce: 1 }, desc: 'Снаряды пробивают ещё одну цель.' });
add({ id: 'i_battery', name: 'Батарейка', icon: '🔌', category: 'item', rarity: 'rare', affinity: 'spark',
  desc: 'Каждое 5-е попадание бьёт цепной молнией по ближайшему врагу.',
  hooks: {
    onHit(w, self, target, hit, m) {
      if (hit.kind !== 'direct') return;
      m.data = (m.data ?? 0) + 1;
      if (m.data >= 5) {
        m.data = 0;
        const other = w.nearestEnemy(self, 260, target.id) ?? target;
        w.emit({ t: 'beam', source: self.id, x: target.x, y: target.y, x2: other.x, y2: other.y, w: 6, element: 'spark' });
        w.dealDamage(self, other, { power: 18, element: 'spark', kind: 'direct', noHooks: true });
      }
    },
  } });
add({ id: 'i_rage', name: 'Пояс ярости', icon: '💢', category: 'item', rarity: 'rare', desc: 'Ниже 40% здоровья: +30% урона.',
  hooks: { outgoing(_w, self, _t, hit) { if (hpFrac(self) < 0.4) hit.amount *= 1.3; } } });
add({ id: 'i_glove', name: 'Перчатка первого удара', icon: '🥊', category: 'item', rarity: 'rare', desc: '+40% урона по целям с здоровьем выше 80%.',
  hooks: { outgoing(_w, _s, t, hit) { if (hpFrac(t) > 0.8) hit.amount *= 1.4; } } });
add({ id: 'i_axe', name: 'Топор палача', icon: '🪓', category: 'item', rarity: 'rare', desc: '+35% урона по целям с здоровьем ниже 30%.',
  hooks: { outgoing(_w, _s, t, hit) { if (hpFrac(t) < 0.3) hit.amount *= 1.35; } } });
add({ id: 'i_cloud', name: 'Ручная тучка', icon: '⛈️', category: 'item', rarity: 'rare', affinity: 'spark', desc: 'Каждые 6 с бьёт молнией ближайшего врага.',
  hooks: {
    onTick(w, self, dt, m) {
      m.data = (m.data ?? 0) + dt;
      if (m.data < 6) return;
      const t = w.nearestEnemy(self, 500);
      if (!t) return;
      m.data = 0;
      w.emit({ t: 'lightning', x: t.x, y: t.y });
      w.dealDamage(self, t, { power: 22, element: 'spark', kind: 'direct', noHooks: true, status: { id: 'shock', chance: 0.3, dur: 0.3 } });
    },
  } });
add({ id: 'i_ember_heart', name: 'Огненное сердце', icon: '❤️‍🔥', category: 'item', rarity: 'rare', affinity: 'fire', desc: 'Любые попадания с шансом 15% поджигают.',
  hooks: { onHit(w, _s, t, hit) { if (hit.kind === 'direct' && w.rng.chance(0.15)) w.applyStatus(t, 'burn', 3, 1, _s.id); } } });
add({ id: 'i_frost_core', name: 'Ядро холода', icon: '🧊', category: 'item', rarity: 'rare', affinity: 'frost', desc: 'Любые попадания с шансом 18% охлаждают.',
  hooks: { onHit(w, _s, t, hit) { if (hit.kind === 'direct' && w.rng.chance(0.18)) w.applyStatus(t, 'chill', 3, 1, _s.id); } } });
add({ id: 'i_hourglass', name: 'Песочные часы', icon: '⏳', category: 'item', rarity: 'rare', stats: { cdr: 0.15, attackSpeed: 0.1 }, desc: '+15% перезарядки, +10% скорости атаки.' });
add({ id: 'i_magnet', name: 'Магнит душ', icon: '🧲', category: 'item', rarity: 'rare', desc: 'За каждого поверженного врага лечит 15% здоровья.',
  hooks: { onKill(w, self) { w.heal(self, self.maxHp * 0.15); } } });
add({ id: 'i_boots', name: 'Сапоги-скороходы', icon: '👢', category: 'item', rarity: 'rare', stats: { spd: 0.18, dashCd: -0.25 }, desc: '+18% скорости, рывок −25% перезарядки.' });
add({ id: 'i_prism', name: 'Призма стихий', icon: '🌈', category: 'item', rarity: 'rare', stats: { statusChance: 0.35, statusPower: 0.2 }, desc: '+35% шанса и +20% силы эффектов.' });

add({ id: 'i_glass', name: 'Стеклянная пушка', icon: '🔮', category: 'item', rarity: 'epic', stats: { dmgDealt: 0.4, maxHp: -0.25 }, desc: '+40% урона, но −25% здоровья.' });
add({ id: 'i_phoenix', name: 'Перо феникса', icon: '🪶', category: 'item', rarity: 'epic', desc: 'Раз за бой спасает от смертельного удара и лечит 40%.',
  hooks: {
    incoming(w, self, _src, hit, m) {
      if (m.data === 1) return;
      if (hit.amount >= self.hp + self.shield) {
        m.data = 1;
        hit.amount = 0;
        self.hp = Math.max(1, self.hp);
        w.heal(self, self.maxHp * 0.4);
        self.invuln = Math.max(self.invuln, 1.2);
        w.emit({ t: 'reaction', target: self.id, text: 'Феникс!', x: self.x, y: self.y });
      }
    },
  } });
add({ id: 'i_echo', name: 'Камень эха', icon: '🪨', category: 'item', rarity: 'epic', desc: 'Шанс 22%, что умение не уйдёт на перезарядку.',
  hooks: { onCast(w, self, move, slot) { if (move.tier !== 'basic' && w.rng.chance(0.22)) { self.moves[slot].cd = 0.25; w.emit({ t: 'reaction', target: self.id, text: 'Эхо!', x: self.x, y: self.y }); } } } });
add({ id: 'i_crown', name: 'Корона чемпиона', icon: '👑', category: 'item', rarity: 'epic', stats: { maxHp: 0.08, atk: 0.08, def: 0.08, spd: 0.08 }, desc: '+8% ко всем основным характеристикам.' });
add({ id: 'i_storm_heart', name: 'Сердце бури', icon: '🌀', category: 'item', rarity: 'epic', stats: { areaSize: 0.3, knockback: 0.3 }, desc: '+30% площади и отбрасывания.' });
add({ id: 'i_twin', name: 'Близнецовая звезда', icon: '✨', category: 'item', rarity: 'epic', stats: { projCount: 2, dmgDealt: -0.12 }, desc: '+2 снаряда, −12% урона.' });
add({ id: 'i_aegis', name: 'Эгида', icon: '🔰', category: 'item', rarity: 'epic', desc: 'Каждые 10 с даёт щит на 12% здоровья.',
  hooks: {
    onTick(w, self, dt, m) {
      m.data = (m.data ?? 10) + dt;
      if (m.data >= 10) { m.data = 0; self.shield = Math.max(self.shield, self.maxHp * 0.12); }
    },
  } });
add({ id: 'i_cursed_blade', name: 'Проклятый клинок', icon: '⚔️', category: 'item', rarity: 'cursed', stats: { atk: 0.45, dmgTaken: 0.25 }, desc: '+45% атаки, но +25% получаемого урона.' });
add({ id: 'i_blood_pact', name: 'Кровавый договор', icon: '🩸', category: 'item', rarity: 'cursed', stats: { lifesteal: 0.16, heal: -0.6, maxHp: -0.1 }, desc: '+16% вампиризма, но лечение −60% и здоровье −10%.' });
add({ id: 'i_chaos_die', name: 'Кубик хаоса', icon: '🎲', category: 'item', rarity: 'cursed', desc: 'Урон каждого удара случаен: от ×0.4 до ×2.2.',
  hooks: { outgoing(w, _s, _t, hit) { hit.amount *= w.rng.range(0.4, 2.2); } } });
add({ id: 'i_heavy_crown', name: 'Тяжёлый венец', icon: '🪙', category: 'item', rarity: 'cursed', stats: { maxHp: 0.4, def: 0.2, spd: -0.2, dashCd: 0.4 }, desc: '+40% здоровья и +20% защиты, но медленнее.' });

// ======================================================================
// TRAITS (passives learned at level up)
// ======================================================================
add({ id: 't_berserk', name: 'Берсерк', icon: '😡', category: 'trait', desc: 'Чем меньше здоровья, тем больше урон (до +50%).',
  hooks: { outgoing(_w, self, _t, hit) { hit.amount *= 1 + 0.5 * (1 - hpFrac(self)); } } });
add({ id: 't_thick', name: 'Толстокожий', icon: '🦏', category: 'trait', stats: { dmgTaken: -0.12 }, desc: '−12% получаемого урона.' });
add({ id: 't_swift', name: 'Проворство', icon: '🐇', category: 'trait', stats: { spd: 0.12, dashCd: -0.1 }, desc: '+12% скорости, рывок быстрее.' });
add({ id: 't_ricochet', name: 'Рикошет', icon: '↩️', category: 'trait', stats: { bounce: 1 }, desc: 'Снаряды отскакивают от стен.' });
add({ id: 't_multishot', name: 'Многозарядность', icon: '🎇', category: 'trait', stats: { projCount: 1, dmgDealt: -0.06 }, desc: '+1 снаряд, −6% урона.' });
add({ id: 't_vampire', name: 'Вампиризм', icon: '🧛', category: 'trait', stats: { lifesteal: 0.08 }, desc: '+8% вампиризма.' });
add({ id: 't_regen', name: 'Регенерация', icon: '💚', category: 'trait', stats: { regen: 0.009 }, desc: 'Восстанавливает 0.9% здоровья в секунду.' });
add({ id: 't_precise', name: 'Меткость', icon: '🎯', category: 'trait', stats: { crit: 0.12, critDmg: 0.3 }, desc: '+12% шанса и +30% урона крита.' });
add({ id: 't_affinity', name: 'Стихийное сродство', icon: '🔆', category: 'trait', desc: '+22% урона атаками своей стихии.',
  hooks: { outgoing(w, self, _t, hit) { if (w.elementsOf(self).includes(hit.element)) hit.amount *= 1.22; } } });
add({ id: 't_pyro', name: 'Пиромания', icon: '🔥', category: 'trait', stats: { statusPower: 0.4, statusChance: 0.2 }, desc: 'Эффекты сильнее на 40% и срабатывают чаще.' });
add({ id: 't_conductor', name: 'Проводник', icon: '⚡', category: 'trait', desc: '+30% урона по промокшим и замороженным.',
  hooks: { outgoing(_w, _s, t, hit) { if (t.mods.some((m) => m.id === 'wet' || m.id === 'frozen')) hit.amount *= 1.3; } } });
add({ id: 't_reflex', name: 'Рефлексы', icon: '🌀', category: 'trait', desc: 'После рывка: 1 с ускорения.',
  hooks: { onDash(w, self) { w.addMod(self, 'buff_haste', 1); } } });
add({ id: 't_second_wind', name: 'Второе дыхание', icon: '🫁', category: 'trait', desc: 'Раз за бой при здоровье ниже 30% лечит 30%.',
  hooks: {
    onDamaged(w, self, _s, _h, m) {
      if (m.data !== 1 && self.alive && hpFrac(self) < 0.3) {
        m.data = 1;
        w.heal(self, self.maxHp * 0.3);
        w.emit({ t: 'reaction', target: self.id, text: 'Второе дыхание!', x: self.x, y: self.y });
      }
    },
  } });
add({ id: 't_heavy', name: 'Тяжеловес', icon: '🐘', category: 'trait', stats: { knockResist: 0.6, knockback: 0.4, spd: -0.05 }, desc: 'Сложно сдвинуть, сильнее отбрасывает.' });
add({ id: 't_area', name: 'Размах', icon: '⭕', category: 'trait', stats: { areaSize: 0.25 }, desc: '+25% площади умений.' });
add({ id: 't_hunter', name: 'Охотник', icon: '🏹', category: 'trait', desc: '+22% урона по замедленным и обездвиженным.',
  hooks: { outgoing(_w, _s, t, hit) { if (isDisabled(t)) hit.amount *= 1.22; } } });
add({ id: 't_adrenaline', name: 'Адреналин', icon: '💥', category: 'trait', desc: 'Победа над врагом ускоряет и снижает перезарядки вдвое.',
  hooks: { onKill(w, self) { w.addMod(self, 'buff_adrenaline', 3); for (const s of self.moves) s.cd *= 0.5; } } });
add({ id: 't_spiky', name: 'Колючки', icon: '🌵', category: 'trait', stats: { thorns: 0.2 }, desc: 'Отражает 20% урона ближнего боя.' });
add({ id: 't_calm', name: 'Хладнокровие', icon: '🧘', category: 'trait', stats: { cdr: 0.1 }, desc: '+10% скорости перезарядки.' });
add({ id: 't_survivor', name: 'Живучесть', icon: '🌳', category: 'trait', stats: { maxHp: 0.15, heal: 0.2 }, desc: '+15% здоровья, +20% лечения.' });
add({ id: 't_sniper', name: 'Дальнобойность', icon: '📏', category: 'trait', stats: { range: 0.2, projSpeed: 0.15 }, desc: '+20% дальности, +15% скорости снарядов.' });
add({ id: 't_brawler', name: 'Драчун', icon: '👊', category: 'trait', desc: '+25% урона ближнего боя.',
  hooks: { outgoing(_w, _s, _t, hit) { if (hit.melee) hit.amount *= 1.25; } } });
add({ id: 't_steady', name: 'Непоколебимость', icon: '⛰️', category: 'trait', stats: { def: 0.12, knockResist: 0.3 }, desc: '+12% защиты, устойчивость к отбрасыванию.' });

// Training boosts (stackable)
add({ id: 'train_hp', name: 'Закалка тела', icon: '❤️', category: 'train', stats: { maxHp: 0.07 }, maxStacks: 99, desc: '+7% здоровья.' });
add({ id: 'train_atk', name: 'Тренировка силы', icon: '💪', category: 'train', stats: { atk: 0.07 }, maxStacks: 99, desc: '+7% атаки.' });
add({ id: 'train_def', name: 'Тренировка стойкости', icon: '🛡️', category: 'train', stats: { def: 0.07 }, maxStacks: 99, desc: '+7% защиты.' });
add({ id: 'train_spd', name: 'Тренировка бега', icon: '🏃', category: 'train', stats: { spd: 0.05 }, maxStacks: 99, desc: '+5% скорости.' });

// ======================================================================
// WEATHER
// ======================================================================
add({ id: 'w_clear', name: 'Ясно', icon: '☀️', category: 'weather', desc: 'Обычная погода.' });
add({ id: 'w_rain', name: 'Дождь', icon: '🌧️', category: 'weather', stats: { elem_water: 0.22, elem_fire: -0.22, elem_spark: 0.1 },
  desc: 'Вода +22%, огонь −22%, искра +10%. Огонь гаснет, а все постепенно промокают.',
  hooks: { onWorld(w, dt) { w.everyTimer('rain', 4, dt, () => { for (const c of w.living()) if (!w.elementsOf(c).includes('fire') && w.rng.chance(0.35)) w.applyStatus(c, 'wet', 3, 1, -1); }); } } });
add({ id: 'w_sun', name: 'Зной', icon: '🌞', category: 'weather', stats: { elem_fire: 0.25, elem_flora: 0.1, elem_water: -0.15, elem_frost: -0.2 },
  desc: 'Огонь +25%, флора +10%, вода −15%, лёд −20%.' });
add({ id: 'w_storm', name: 'Гроза', icon: '⛈️', category: 'weather', stats: { elem_spark: 0.25, elem_gale: 0.1 },
  desc: 'Искра +25%. Периодически бьют молнии.',
  hooks: {
    onWorld(w, dt) {
      w.everyTimer('storm', 5.5, dt, () => {
        const target = w.rng.pick(w.living());
        if (!target) return;
        const x = target.x + w.rng.range(-80, 80);
        const y = target.y + w.rng.range(-80, 80);
        w.envTelegraph(x, y, 70, 0.9, { element: 'spark', power: 0.09, visual: 'lightning', status: { id: 'shock', chance: 0.7, dur: 0.5 } });
      });
    },
  } });
add({ id: 'w_snow', name: 'Снегопад', icon: '🌨️', category: 'weather', stats: { elem_frost: 0.25, elem_fire: -0.1, spd: -0.05 },
  desc: 'Лёд +25%, огонь −10%, все чуть медленнее.' });
add({ id: 'w_fog', name: 'Туман', icon: '🌫️', category: 'weather', stats: { elem_shadow: 0.2, range: -0.2 },
  desc: 'Тень +20%, дальность снарядов −20%.' });
add({ id: 'w_sandstorm', name: 'Песчаная буря', icon: '🏜️', category: 'weather', stats: { elem_stone: 0.22 },
  desc: 'Камень +22%. Все, кроме каменных, получают урон от песка.',
  hooks: { onWorld(w, dt) { for (const c of w.living()) if (!w.elementsOf(c).includes('stone')) w.dot(c, -1, c.maxHp * 0.006 * dt, 'stone'); } } });
add({ id: 'w_wind', name: 'Сильный ветер', icon: '🌬️', category: 'weather', stats: { elem_gale: 0.25 },
  desc: 'Ветер +25%. Снаряды сносит ветром.',
  hooks: {
    onWorld(w, dt) {
      if (w.state.vars.windA === undefined) w.state.vars.windA = w.rng.range(0, Math.PI * 2);
      w.state.vars.windA += dt * 0.05;
      const a = w.state.vars.windA;
      for (const p of w.state.projectiles) if (!p.lob) { p.vx += Math.cos(a) * 140 * dt; p.vy += Math.sin(a) * 140 * dt; }
    },
  } });
add({ id: 'w_aurora', name: 'Северное сияние', icon: '🌌', category: 'weather', stats: { statusChance: 0.3, elem_frost: 0.1, elem_spark: 0.1, elem_shadow: 0.1 },
  desc: 'Редкое явление: эффекты срабатывают на 30% чаще, лёд, искра и тень +10%.' });

// ======================================================================
// TIME OF DAY & SEASONS
// ======================================================================
add({ id: 'tod_dawn', name: 'Рассвет', icon: '🌅', category: 'time', stats: { elem_flora: 0.1, elem_fire: 0.05 }, desc: 'Флора +10%, огонь +5%.' });
add({ id: 'tod_day', name: 'День', icon: '🌤️', category: 'time', desc: 'Без особенностей.' });
add({ id: 'tod_dusk', name: 'Закат', icon: '🌇', category: 'time', stats: { elem_gale: 0.08, elem_fire: 0.08 }, desc: 'Огонь и ветер +8%.' });
add({ id: 'tod_night', name: 'Ночь', icon: '🌙', category: 'time', stats: { elem_shadow: 0.22, elem_flora: -0.08 }, desc: 'Тень +22%, флора −8%. Темно.' });
add({ id: 'season_spring', name: 'Весна', icon: '🌸', category: 'season', stats: { elem_flora: 0.1 }, desc: 'Флора +10%.' });
add({ id: 'season_summer', name: 'Лето', icon: '🌻', category: 'season', stats: { elem_fire: 0.1 }, desc: 'Огонь +10%.' });
add({ id: 'season_autumn', name: 'Осень', icon: '🍂', category: 'season', stats: { elem_gale: 0.1, elem_shadow: 0.05 }, desc: 'Ветер +10%, тень +5%.' });
add({ id: 'season_winter', name: 'Зима', icon: '❄️', category: 'season', stats: { elem_frost: 0.12 }, desc: 'Лёд +12%.' });

// ======================================================================
// ARENA RULES
// ======================================================================
add({ id: 'r_speed', name: 'Двойной темп', icon: '⏩', category: 'rule', stats: { spd: 0.3, cdr: 0.15 }, desc: 'Все быстрее на 30%, перезарядка −15%.' });
add({ id: 'r_glass', name: 'Стеклянная арена', icon: '🔮', category: 'rule', stats: { dmgDealt: 0.45 }, desc: 'Все наносят +45% урона.' });
add({ id: 'r_noheal', name: 'Сухой закон', icon: '🚫', category: 'rule', stats: { heal: -0.8, regen: -1 }, desc: 'Лечение −80%, тренеры не могут давать зелья.' });
add({ id: 'r_gravity', name: 'Тяжёлая гравитация', icon: '🪐', category: 'rule', stats: { spd: -0.15, knockback: 0.7 }, desc: 'Все медленнее, отбрасывание +70%.' });
add({ id: 'r_chaos', name: 'Хаос стихий', icon: '🌈', category: 'rule', desc: 'Каждые 8 с случайная стихия получает +60% урона.',
  hooks: {
    onWorld(w, dt) {
      w.everyTimer('chaos', 8, dt, () => { w.state.vars.chaos = w.rng.int(0, ELEMENT_LIST.length - 1); }, true);
    },
    outgoing(w, _s, _t, hit) { if (ELEMENT_LIST[w.state.vars.chaos ?? -1] === hit.element) hit.amount *= 1.6; },
  } });
add({ id: 'r_frenzy', name: 'Ярость арены', icon: '📈', category: 'rule', desc: 'Через 25 с урон растёт на 3% в секунду (до +120%).',
  hooks: { outgoing(w, _s, _t, hit) { const t = Math.max(0, w.state.time - 25); hit.amount *= 1 + Math.min(1.2, t * 0.03); } } });
add({ id: 'r_thorns', name: 'Колючая арена', icon: '🌵', category: 'rule', stats: { thorns: 0.25 }, desc: 'У всех 25% шипов.' });
add({ id: 'r_vampire', name: 'Кровавая луна', icon: '🩸', category: 'rule', stats: { lifesteal: 0.12 }, desc: 'У всех 12% вампиризма.' });
add({ id: 'r_giant', name: 'Гиганты', icon: '🦣', category: 'rule', stats: { maxHp: 0.5, areaSize: 0.2 }, desc: 'У всех +50% здоровья и +20% площади.' });
add({ id: 'r_crit', name: 'Зоркий глаз', icon: '👁️', category: 'rule', stats: { crit: 0.2 }, desc: 'У всех +20% шанса крита.' });
add({ id: 'r_sudden', name: 'Внезапная смерть', icon: '💀', category: 'rule', stats: { maxHp: -0.4 }, desc: 'У всех −40% здоровья.' });
add({ id: 'r_status', name: 'Буйство стихий', icon: '🎆', category: 'rule', stats: { statusChance: 0.6, statusPower: 0.3 }, desc: 'Эффекты срабатывают на 60% чаще.' });

// ======================================================================
// TRAINER PERSONALITY (read by trainer AI and by the run layer)
// ======================================================================
add({ id: 'tt_caring', name: 'Заботливый', icon: '🤗', category: 'trainer', run: { potionPower: 0.3, restHeal: 0.15 }, desc: 'Зелья лечат на 30% больше, даёт их раньше.' });
add({ id: 'tt_gambler', name: 'Азартный', icon: '🎰', category: 'trainer', run: { goldGain: 0.15, eventLuck: -0.05 }, desc: '+15% монет, но рискует в событиях.' });
add({ id: 'tt_tactician', name: 'Стратег', icon: '♟️', category: 'trainer', desc: 'Чаще подбадривает и чаще предупреждает об опасности.' });
add({ id: 'tt_cautious', name: 'Осторожный', icon: '🧐', category: 'trainer', stats: { dmgTaken: -0.05 }, desc: 'Даёт зелья раньше, всегда предупреждает. −5% урона питомцу.' });
add({ id: 'tt_hothead', name: 'Вспыльчивый', icon: '🔥', category: 'trainer', stats: { dmgDealt: 0.08 }, desc: 'Поддержка сильнее, +8% урона, но зелья даёт поздно.' });
add({ id: 'tt_lucky', name: 'Везунчик', icon: '🍀', category: 'trainer', stats: { crit: 0.04 }, run: { luck: 0.2, eventLuck: 0.1 }, desc: 'Лучше добыча и исходы событий. +4% крита.' });
add({ id: 'tt_thrifty', name: 'Бережливый', icon: '💰', category: 'trainer', run: { shopDiscount: 0.15 }, desc: 'Скидка 15% в лавках.' });
add({ id: 'tt_charming', name: 'Обаятельный', icon: '😊', category: 'trainer', run: { eventLuck: 0.1 }, desc: 'Узы растут быстрее, люди охотнее помогают.' });
add({ id: 'tt_scholar', name: 'Книжник', icon: '📚', category: 'trainer', run: { xpGain: 0.15 }, desc: '+15% опыта.' });
add({ id: 'tt_athlete', name: 'Спортсмен', icon: '🏅', category: 'trainer', stats: { spd: 0.04 }, run: { restHeal: 0.1 }, desc: '+4% скорости питомцу, привалы эффективнее.' });
add({ id: 'tt_nightowl', name: 'Сова', icon: '🦉', category: 'trainer', desc: 'Ночью питомец наносит +12% урона.',
  hooks: { outgoing(w, _s, _t, hit) { if (w.state.env.timeOfDay === 'night') hit.amount *= 1.12; } } });

// ======================================================================
// BLESSINGS & CURSES (from trainer-life events; last N fights)
// ======================================================================
add({ id: 'bl_festive', name: 'Праздничное настроение', icon: '🎉', category: 'blessing', stats: { atk: 0.08, def: 0.08, spd: 0.08 }, desc: '+8% атаки, защиты и скорости.' });
add({ id: 'bl_charged', name: 'Заряжен', icon: '🔋', category: 'blessing', stats: { elem_spark: 0.3, statusChance: 0.2 }, desc: 'Искра +30%, эффекты чаще.' });
add({ id: 'bl_blessed', name: 'Благословение старца', icon: '🙏', category: 'blessing', stats: { dmgTaken: -0.15 }, desc: '−15% получаемого урона.' });
add({ id: 'bl_lucky', name: 'Счастливая монетка', icon: '🪙', category: 'blessing', stats: { crit: 0.12 }, desc: '+12% шанса крита.' });
add({ id: 'bl_wellfed', name: 'Сытный обед', icon: '🍲', category: 'blessing', stats: { regen: 0.006, maxHp: 0.1 }, desc: '+10% здоровья, регенерация.' });
add({ id: 'bl_inspired', name: 'Вдохновение', icon: '💡', category: 'blessing', stats: { cdr: 0.15 }, desc: '+15% скорости перезарядки.' });
add({ id: 'bl_bond', name: 'Крепкие узы', icon: '💞', category: 'blessing', stats: { dmgDealt: 0.1, dmgTaken: -0.05 }, desc: '+10% урона, −5% получаемого.' });
add({ id: 'bl_rested', name: 'Выспался', icon: '😴', category: 'blessing', stats: { spd: 0.1, attackSpeed: 0.1 }, desc: '+10% скорости и скорости атаки.' });
add({ id: 'cu_sick', name: 'Простуда тренера', icon: '🤒', category: 'curse', run: { potionPower: -0.5 }, stats: { cdr: -0.05 }, desc: 'Тренер болен: зелья лечат вдвое хуже.' });
add({ id: 'cu_tired', name: 'Усталость', icon: '🥱', category: 'curse', stats: { spd: -0.1, cdr: -0.1 }, desc: '−10% скорости и перезарядки.' });
add({ id: 'cu_jinx', name: 'Сглаз', icon: '🧿', category: 'curse', stats: { crit: -0.05, dmgTaken: 0.1 }, desc: '+10% получаемого урона.' });
add({ id: 'cu_hungry', name: 'Голод', icon: '🍽️', category: 'curse', stats: { maxHp: -0.15 }, desc: '−15% здоровья.' });
add({ id: 'cu_doubt', name: 'Сомнения', icon: '😟', category: 'curse', stats: { dmgDealt: -0.12 }, desc: '−12% урона.' });
add({ id: 'cu_debt', name: 'Долги', icon: '📜', category: 'curse', run: { goldGain: -0.3 }, desc: '−30% монет: тренер отдаёт долги.' });

export const MODIFIERS: Record<string, ModifierDef> = Object.fromEntries(defs.map((d) => [d.id, d]));

export function getMod(id: string): ModifierDef {
  const d = MODIFIERS[id];
  if (!d) throw new Error(`Unknown modifier ${id}`);
  return d;
}

export function modsByCategory(cat: ModCategory): ModifierDef[] {
  return defs.filter((d) => d.category === cat);
}

export const RARITY_LABEL: Record<Rarity, string> = {
  common: 'Обычный', rare: 'Редкий', epic: 'Эпический', legendary: 'Легендарный', cursed: 'Проклятый',
};
