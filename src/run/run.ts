import { Rng } from '../core/rng';
import { clamp } from '../core/math';
import { ARENAS, FEMALE_NAMES, MALE_NAMES } from '../data/arenas';
import { getBiome, ROUTE_BIOMES } from '../data/biomes';
import { getMove, learnableMoves, type MoveDef } from '../data/moves';
import { MODIFIERS, getMod, modsByCategory, type ModifierDef } from '../data/modifiers';
import { getSpecies, STARTERS, xpToNext, type SpeciesDef } from '../data/species';
import type { RunStatKey } from '../data/stats';
import type { CreatureBuild, Season, TimeOfDay, TrainerBuild } from '../sim/types';
import {
  ARENA_COUNT, DAYS_PER_SEASON, SEASONS,
  type LegMap, type MapNode, type NodeType, type RunState,
} from './types';

export function rngOf<T>(run: RunState, fn: (r: Rng) => T): T {
  const r = new Rng(run.rng);
  const out = fn(r);
  run.rng = r.state;
  return out;
}

export const TRAINER_TRAITS = modsByCategory('trainer').map((m) => m.id);

export function newRun(seed: number, starterId: string, trainer: { name: string; look: number; traits: string[]; fem?: boolean }): RunState {
  const r = new Rng(seed);
  const sp = getSpecies(starterId);
  const arenaOrder = r.sample(ARENAS, ARENA_COUNT).map((a) => a.id);
  const arenaRules = arenaOrder.map((id) => r.pick(ARENAS.find((a) => a.id === id)!.rules));
  const rivalLine = r.pick(STARTERS.filter((s) => s.id !== starterId)).id;
  const run: RunState = {
    version: 1, seed, rng: r.state, day: 1, startSeason: r.int(0, 3), arenaOrder, arenaRules, arenaIndex: 0, badges: [],
    creature: {
      speciesId: sp.id, nickname: sp.name, level: 5, xp: 0, moves: [sp.basic, sp.startMoves[0] ?? null, null, null],
      items: [], traits: [], training: {}, hpFrac: 1,
    },
    trainer: { name: trainer.name, fem: !!trainer.fem, look: trainer.look, traits: trainer.traits, bond: 30, money: 60, potions: 2, superPotions: 0, tonics: 0 },
    effects: [], allies: [],
    leg: { index: 0, biome: 'meadow', nodes: [], currentId: null },
    log: [], stats: { fights: 0, wins: 0, kills: 0, damage: 0, events: 0, evolutions: 0, moneyEarned: 0 },
    rival: { speciesLine: rivalLine, wins: 0, losses: 0 }, seenEvents: [], forcedWeather: null, status: 'active',
  };
  run.leg = generateLeg(run, 0);
  addLog(run, '🎒', `${trainer.name} и ${sp.name} отправляются в путь к Лиге Шести Арен.`);
  return run;
}

export function randomTrainerProfile(r: Rng) {
  const fem = r.chance(0.5);
  return {
    name: r.pick(fem ? FEMALE_NAMES : MALE_NAMES),
    fem,
    look: r.int(1, 99999),
    traits: r.sample(TRAINER_TRAITS, 2),
  };
}

/** Pick the masculine or feminine form for the run's trainer. */
export function gt(run: RunState, male: string, female: string): string {
  return run.trainer.fem ? female : male;
}

export function addLog(run: RunState, icon: string, text: string) {
  run.log.push({ day: run.day, icon, text });
  if (run.log.length > 80) run.log.shift();
}

export function seasonOf(run: RunState, day = run.day): Season {
  return SEASONS[(run.startSeason + Math.floor((day - 1) / DAYS_PER_SEASON)) % 4];
}

export function currentArena(run: RunState) {
  if (run.arenaIndex >= ARENA_COUNT) return null;
  return ARENAS.find((a) => a.id === run.arenaOrder[run.arenaIndex])!;
}

/** All modifiers that affect the run layer (trainer traits, items, effects). */
function runMods(run: RunState): ModifierDef[] {
  const ids = [...run.trainer.traits, ...run.creature.items, ...run.effects.map((e) => e.id)];
  return ids.map((id) => MODIFIERS[id]).filter(Boolean);
}

export function runStat(run: RunState, key: RunStatKey): number {
  let v = 0;
  for (const m of runMods(run)) v += m.run?.[key] ?? 0;
  return v;
}

export function hasTrait(run: RunState, id: string) {
  return run.trainer.traits.includes(id);
}

// ----------------------------------------------------------------------
// Builds for the battle simulation
// ----------------------------------------------------------------------
export function playerBuild(run: RunState): CreatureBuild {
  const c = run.creature;
  const mods: { id: string; stacks: number }[] = [];
  for (const id of c.items) mods.push({ id, stacks: 1 });
  for (const id of c.traits) mods.push({ id, stacks: 1 });
  for (const [id, n] of Object.entries(c.training)) if (n > 0) mods.push({ id, stacks: n });
  for (const e of run.effects) {
    const d = MODIFIERS[e.id];
    if (d && (d.stats || d.hooks)) mods.push({ id: e.id, stacks: 1 });
  }
  if (run.trainer.bond >= 85) mods.push({ id: 'bl_bond', stacks: 1 });
  return { speciesId: c.speciesId, level: c.level, moves: c.moves.slice(), mods, nickname: c.nickname, hpFrac: c.hpFrac };
}

export function playerTrainerBuild(run: RunState): TrainerBuild {
  const t = run.trainer;
  return {
    name: t.name, look: t.look, traits: t.traits.slice(), bond: t.bond, potions: t.potions, superPotions: t.superPotions,
    tonics: t.tonics, potionPower: runStat(run, 'potionPower'),
  };
}

export function defaultMoves(sp: SpeciesDef, level: number): (string | null)[] {
  const skills = sp.startMoves.filter((m) => getMove(m).tier === 'skill');
  const ult = sp.startMoves.find((m) => getMove(m).tier === 'ult');
  const pool = learnableMoves(sp.elements, 'skill').map((m) => m.id).filter((id) => !skills.includes(id));
  // Higher level opponents know more moves.
  const extra = level >= 12 && skills.length < 2 ? pool[(level * 7) % Math.max(1, pool.length)] ?? null : null;
  return [sp.basic, skills[0] ?? extra, skills[1] ?? (skills[0] ? extra : null), level >= 22 ? ult ?? null : null];
}

// ----------------------------------------------------------------------
// Map generation
// ----------------------------------------------------------------------
const TOD: TimeOfDay[] = ['dawn', 'day', 'day', 'dusk', 'night'];

export function rollWeather(r: Rng, biome: string, season: Season): string {
  const b = getBiome(biome);
  const w = { ...b.weather };
  const seasonal: Record<Season, Record<string, number>> = {
    spring: { w_rain: 1.5 }, summer: { w_sun: 2, w_storm: 1.3 }, autumn: { w_fog: 1.6, w_wind: 1.5 }, winter: { w_snow: 2.5, w_aurora: 1.5 },
  };
  const entries = Object.entries(w).map(([id, wt]) => [id, wt * (seasonal[season][id] ?? 1)] as const);
  if (season === 'winter' && !w.w_snow && biome !== 'volcano') (entries as (readonly [string, number])[]).push(['w_snow', 1.5]);
  return r.weighted(entries, (e) => e[1])[0];
}

export function generateLeg(run: RunState, index: number): LegMap {
  return rngOf(run, (r) => {
    const arena = ARENAS.find((a) => a.id === run.arenaOrder[index]);
    const pool = ROUTE_BIOMES.filter((b) => b !== arena?.biome);
    const biome = index === 0 ? 'meadow' : r.pick(pool);
    const nodes: MapNode[] = [];
    const layers = 4;
    const rivalLayer = index % 2 === 1 ? r.int(1, 3) : -1;
    let day = run.day;
    let shopPlaced = false;
    for (let L = 0; L < layers; L++) {
      const n = L === 0 ? 2 : r.int(2, 3);
      for (let i = 0; i < n; i++) {
        let type: NodeType = r.weighted(
          [['wild', 30], ['event', 26], ['trainer', 15], ['shop', 10], ['rest', 9], ['training', 10]] as [NodeType, number][],
          (x) => x[1],
        )[0];
        if (L === 0 && i === 0) type = 'wild';
        if (L === 0 && i === 1 && (type === 'rest' || type === 'shop')) type = 'event';
        if (L === 2 && i === 0 && !shopPlaced) type = 'shop';
        if (L === 3 && i === n - 1) type = r.chance(0.6) ? 'rest' : 'shop';
        if (L === rivalLayer && i === 0) type = 'rival';
        if (type === 'shop') shopPlaced = true;
        const nodeBiome = r.chance(0.72) ? biome : r.pick(ROUTE_BIOMES);
        const travelDays = r.int(1, 2) + (L === 0 && index > 0 ? 2 : 0);
        day += travelDays;
        nodes.push({
          id: `L${index}-${L}-${i}`, layer: L, col: n === 1 ? 0.5 : i / (n - 1), type, next: [], biome: nodeBiome,
          weather: rollWeather(r, nodeBiome, seasonOf(run, day)), tod: r.pick(TOD), travelDays,
        });
      }
    }
    const arenaBiome = arena?.biome ?? 'hall';
    nodes.push({
      id: `L${index}-arena`, layer: layers, col: 0.5, type: 'arena', next: [], biome: arenaBiome,
      weather: rollWeather(r, arenaBiome, seasonOf(run, day + 2)), tod: index >= ARENA_COUNT ? 'night' : r.pick(['day', 'dusk', 'night'] as TimeOfDay[]),
      travelDays: 1,
    });
    // Edges: connect each node to the 1-2 nearest nodes of the next layer.
    for (let L = 0; L < layers; L++) {
      const cur = nodes.filter((x) => x.layer === L);
      const nxt = nodes.filter((x) => x.layer === L + 1);
      for (const c of cur) {
        const sorted = nxt.slice().sort((a, b) => Math.abs(a.col - c.col) - Math.abs(b.col - c.col));
        c.next.push(sorted[0].id);
        if (sorted[1] && r.chance(0.55)) c.next.push(sorted[1].id);
      }
      for (const n of nxt) {
        if (!cur.some((c) => c.next.includes(n.id))) {
          const closest = cur.slice().sort((a, b) => Math.abs(a.col - n.col) - Math.abs(b.col - n.col))[0];
          closest.next.push(n.id);
        }
      }
    }
    return { index, biome, nodes, currentId: null };
  });
}

export function availableNodes(run: RunState): MapNode[] {
  const leg = run.leg;
  if (!leg.currentId) return leg.nodes.filter((n) => n.layer === 0);
  const cur = leg.nodes.find((n) => n.id === leg.currentId)!;
  // An unfinished arena (save reloaded mid-tournament) can be entered again.
  if (cur.type === 'arena' && !cur.done) return [cur];
  return leg.nodes.filter((n) => cur.next.includes(n.id));
}

export function travelTo(run: RunState, node: MapNode): { seasonChanged: Season | null } {
  const before = seasonOf(run);
  run.day += node.travelDays;
  run.leg.currentId = node.id;
  const after = seasonOf(run);
  // Time on the road heals a little.
  run.creature.hpFrac = clamp(run.creature.hpFrac + 0.06 * node.travelDays, 0, 1);
  if (run.forcedWeather) {
    node.weather = run.forcedWeather;
    run.forcedWeather = null;
  }
  if (after !== before) {
    addLog(run, '🗓️', `Наступила новая пора года.`);
    return { seasonChanged: after };
  }
  return { seasonChanged: null };
}

// ----------------------------------------------------------------------
// Progression
// ----------------------------------------------------------------------
export interface LevelResult {
  levels: number;
  evolvedFrom: string | null;
  evolvedTo: string | null;
}

export function addXp(run: RunState, amount: number): LevelResult {
  const c = run.creature;
  c.xp += Math.round(amount * (1 + runStat(run, 'xpGain')));
  let levels = 0;
  let evolvedFrom: string | null = null;
  let evolvedTo: string | null = null;
  while (c.xp >= xpToNext(c.level) && c.level < 60) {
    c.xp -= xpToNext(c.level);
    c.level++;
    levels++;
    const sp = getSpecies(c.speciesId);
    if (sp.evolvesTo && sp.evolveLevel && c.level >= sp.evolveLevel) {
      evolvedFrom = evolvedFrom ?? sp.id;
      evolvedTo = sp.evolvesTo;
      evolve(run, sp.evolvesTo);
    }
  }
  return { levels, evolvedFrom, evolvedTo };
}

export function evolve(run: RunState, to: string) {
  const c = run.creature;
  const from = getSpecies(c.speciesId);
  const sp = getSpecies(to);
  if (c.nickname === from.name) c.nickname = sp.name;
  c.speciesId = to;
  run.stats.evolutions++;
  // New signature moves fill empty slots.
  for (const m of sp.startMoves) {
    if (c.moves.includes(m)) continue;
    const mv = getMove(m);
    if (mv.tier === 'ult') {
      if (!c.moves[3]) c.moves[3] = m;
    } else {
      const free = [1, 2].find((i) => !c.moves[i]);
      if (free !== undefined) c.moves[free] = m;
    }
  }
  c.hpFrac = 1;
  run.trainer.bond = clamp(run.trainer.bond + 8, 0, 100);
  addLog(run, '✨', `${from.name} эволюционировал в ${sp.name}!`);
}

export type LevelChoice =
  | { kind: 'move'; move: MoveDef }
  | { kind: 'trait'; mod: ModifierDef }
  | { kind: 'train'; mod: ModifierDef };

export function levelUpChoices(run: RunState, count = 3): LevelChoice[] {
  return rngOf(run, (r) => {
    const c = run.creature;
    const sp = getSpecies(c.speciesId);
    const known = new Set(c.moves.filter(Boolean) as string[]);
    const moves = learnableMoves(sp.elements)
      .filter((m) => m.tier !== 'basic' && !known.has(m.id) && (m.tier !== 'ult' || c.level >= 16))
      .sort((a, b) => Number(b.element !== 'neutral') - Number(a.element !== 'neutral'));
    const traits = modsByCategory('trait').filter((m) => !c.traits.includes(m.id));
    const train = modsByCategory('train');
    const out: LevelChoice[] = [];
    const emptySkill = !c.moves[1] || !c.moves[2] || (!c.moves[3] && c.level >= 16);
    const pools: (() => LevelChoice | null)[] = [
      () => (moves.length ? { kind: 'move', move: r.pick(moves.slice(0, Math.max(3, Math.ceil(moves.length * 0.7)))) } : null),
      () => (traits.length ? { kind: 'trait', mod: r.pick(traits) } : null),
      () => ({ kind: 'train', mod: r.pick(train) }),
    ];
    const order = emptySkill ? [0, 1, 2, 0, 1] : r.shuffle([0, 1, 2, 1, 0, 2]);
    for (const i of order) {
      if (out.length >= count) break;
      const ch = pools[i]();
      if (!ch) continue;
      const key = ch.kind === 'move' ? ch.move.id : ch.mod.id;
      if (out.some((o) => (o.kind === 'move' ? o.move.id : o.mod.id) === key)) continue;
      out.push(ch);
    }
    while (out.length < count) {
      const m = r.pick(train);
      if (!out.some((o) => o.kind === 'train' && o.mod.id === m.id)) out.push({ kind: 'train', mod: m });
    }
    return out;
  });
}

/** Where a move would go; returns the slot that will be replaced (or a free one). */
export function moveSlotsFor(run: RunState, move: MoveDef): number[] {
  if (move.tier === 'ult') return [3];
  if (move.tier === 'basic') return [0];
  return [1, 2];
}

export function learnMove(run: RunState, move: MoveDef, slot: number) {
  run.creature.moves[slot] = move.id;
  addLog(run, '📖', `${run.creature.nickname} выучил приём «${move.name}».`);
}

export function applyChoice(run: RunState, ch: LevelChoice, slot?: number) {
  const c = run.creature;
  if (ch.kind === 'move') {
    const slots = moveSlotsFor(run, ch.move);
    const s = slot ?? slots.find((i) => !c.moves[i]) ?? slots[0];
    learnMove(run, ch.move, s);
  } else if (ch.kind === 'trait') {
    c.traits.push(ch.mod.id);
    addLog(run, ch.mod.icon, `${c.nickname} получил черту «${ch.mod.name}».`);
  } else {
    c.training[ch.mod.id] = (c.training[ch.mod.id] ?? 0) + 1;
  }
}

// ----------------------------------------------------------------------
// Items, money, effects
// ----------------------------------------------------------------------
export function addMoney(run: RunState, amount: number) {
  if (amount > 0) {
    amount = Math.round(amount * Math.max(0.2, 1 + runStat(run, 'goldGain')));
    run.stats.moneyEarned += amount;
  }
  run.trainer.money = Math.max(0, run.trainer.money + amount);
  return amount;
}

export function addItem(run: RunState, id: string) {
  run.creature.items.push(id);
  const d = getMod(id);
  addLog(run, d.icon, `Получен предмет «${d.name}».`);
}

export function addEffect(run: RunState, id: string, fights: number) {
  const ex = run.effects.find((e) => e.id === id);
  if (ex) ex.fights = Math.max(ex.fights, fights);
  else run.effects.push({ id, fights });
  const d = getMod(id);
  addLog(run, d.icon, `${d.category === 'curse' ? 'Проклятие' : 'Благословение'}: «${d.name}» на ${fights} бо${fights === 1 ? 'й' : fights < 5 ? 'я' : 'ёв'}.`);
}

export function changeBond(run: RunState, delta: number) {
  if (delta > 0 && hasTrait(run, 'tt_charming')) delta = Math.round(delta * 1.5);
  run.trainer.bond = clamp(run.trainer.bond + delta, 0, 100);
}

export function rollItem(r: Rng, run: RunState, minRarity: 'common' | 'rare' | 'epic' = 'common'): ModifierDef {
  const luck = runStat(run, 'luck');
  const owned = new Set(run.creature.items);
  const els = getSpecies(run.creature.speciesId).elements;
  const items = modsByCategory('item').filter((m) => !owned.has(m.id) && m.rarity !== 'cursed');
  const rank = { common: 0, rare: 1, epic: 2, legendary: 3, cursed: 0 } as const;
  const weights = { common: 10, rare: 5 + luck * 10, epic: 1.5 + luck * 6 + run.arenaIndex * 0.4, legendary: 0, cursed: 0 };
  const pool = items.filter((m) => rank[m.rarity ?? 'common'] >= rank[minRarity]);
  return r.weighted(pool.length ? pool : items, (m) => weights[m.rarity ?? 'common'] * (m.affinity ? (els.includes(m.affinity) ? 2.2 : 0.4) : 1));
}

/** After every fight: blessings/curses count down, allies leave. */
export function tickEffects(run: RunState) {
  for (const e of run.effects) e.fights--;
  const expired = run.effects.filter((e) => e.fights <= 0);
  for (const e of expired) addLog(run, '⌛', `Эффект «${getMod(e.id).name}» закончился.`);
  run.effects = run.effects.filter((e) => e.fights > 0);
  for (const a of run.allies) a.fights--;
  run.allies = run.allies.filter((a) => a.fights > 0);
}

export function enemyBaseLevel(run: RunState): number {
  return Math.round(5 + run.leg.index * 5.6);
}

export function priceOf(run: RunState, base: number) {
  const inflation = 1 + run.arenaIndex * 0.08;
  const disc = clamp(runStat(run, 'shopDiscount'), 0, 0.6);
  return Math.max(5, Math.round((base * inflation * (1 - disc)) / 5) * 5);
}

// ----------------------------------------------------------------------
// Arena milestones (shared by UI and headless simulation)
// ----------------------------------------------------------------------
export function winArena(run: RunState): { money: number; trophies: string[] } {
  const arena = currentArena(run)!;
  run.badges.push(arena.id);
  const money = addMoney(run, 140 + run.arenaIndex * 45);
  changeBond(run, 10);
  addLog(run, arena.badge.icon, `Получена ${arena.badge.name}! ${arena.master.name}: «${arena.master.defeat}»`);
  const trophies = rngOf(run, (r) => {
    const out: string[] = [];
    for (let i = 0; i < 8 && out.length < 3; i++) {
      const m = rollItem(r, run, i === 0 ? 'epic' : 'rare');
      if (!out.includes(m.id)) out.push(m.id);
    }
    return out;
  });
  return { money, trophies };
}

/** Time passes between arenas: days go by, a new route is generated. */
export function advanceAfterArena(run: RunState): { days: number; before: Season; after: Season } {
  const before = seasonOf(run);
  const days = rngOf(run, (r) => r.int(3, 7));
  run.day += days;
  run.arenaIndex++;
  run.leg = generateLeg(run, run.arenaIndex);
  run.creature.hpFrac = clamp(run.creature.hpFrac + 0.4, 0, 1);
  run.trainer.potions = Math.max(run.trainer.potions, 1);
  addLog(run, '🗓️', `Прошло ${days} дн. между аренами.`);
  return { days, before, after: seasonOf(run) };
}
