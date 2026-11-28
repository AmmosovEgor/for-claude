import { Rng, hashString } from '../core/rng';
import { ARENAS, CHAMPION, NPC_TITLES, RIVAL, TRAINER_FIRST_NAMES } from '../data/arenas';
import { getBiome } from '../data/biomes';
import { modsByCategory } from '../data/modifiers';
import { evolveForLevel, getSpecies, LEGENDS, lineBases, STARTERS } from '../data/species';
import type { CreatureBuild, MatchConfig, SlotConfig } from '../sim/types';
import {
  currentArena, defaultMoves, enemyBaseLevel, playerBuild, playerTrainerBuild, rngOf, rollItem, seasonOf,
} from './run';
import type { MapNode, RunState } from './types';

export const PLAYER_SLOT = 'p1';

export interface EncounterInfo {
  config: MatchConfig;
  title: string;
  subtitle: string;
  opponentName: string;
  kind: MatchConfig['kind'];
  round?: number;
}

function enemyBuild(r: Rng, line: string, level: number, extraItems = 0, run?: RunState): CreatureBuild {
  const id = evolveForLevel(line, level);
  const sp = getSpecies(id);
  const mods: { id: string; stacks: number }[] = [];
  for (let i = 0; i < extraItems; i++) {
    const it = run ? rollItem(r, run) : r.pick(modsByCategory('item').filter((m) => m.rarity === 'common'));
    if (!mods.some((m) => m.id === it.id)) mods.push({ id: it.id, stacks: 1 });
  }
  if (level >= 18 && r.chance(0.5)) mods.push({ id: r.pick(modsByCategory('trait')).id, stacks: 1 });
  return { speciesId: sp.id, level, moves: defaultMoves(sp, level), mods };
}

function playerSlots(run: RunState): SlotConfig[] {
  const slots: SlotConfig[] = [
    { id: PLAYER_SLOT, team: 0, name: run.trainer.name, controller: 'local', skill: 1, trainer: playerTrainerBuild(run), roster: [playerBuild(run)] },
  ];
  run.allies.forEach((a, i) => {
    const { fights: _f, ...build } = a;
    slots.push({ id: `ally${i}`, team: 0, name: 'Союзник', controller: 'bot', skill: 0.6, roster: [build] });
  });
  return slots;
}

function npcTrainer(r: Rng, skill: number, potions = 0) {
  return {
    name: r.pick(TRAINER_FIRST_NAMES), look: r.int(1, 99999), traits: r.sample(modsByCategory('trainer').map((m) => m.id), 1),
    bond: r.int(20, 60), potions, superPotions: 0, tonics: 0, potionPower: 0, title: r.pick(NPC_TITLES), skill,
  };
}

function envFor(run: RunState, node: MapNode, rules: string[] = []) {
  return { biome: node.biome, weather: node.weather, timeOfDay: node.tod, season: seasonOf(run), rules };
}

export function buildEncounter(run: RunState, node: MapNode, round = 0): EncounterInfo {
  return rngOf(run, (r) => {
    const base = enemyBaseLevel(run);
    const leg = run.leg.index;
    const seed = r.int(1, 2 ** 31);
    const slots = playerSlots(run);
    const skillBase = Math.min(0.9, 0.3 + leg * 0.09);

    if (node.type === 'wild') {
      const pool = getBiome(node.biome).wild;
      const first = node.layer === 0 && leg === 0;
      const n = first ? 1 : Math.min(4, 1 + Math.floor((leg + 1) / 2) + (leg > 0 ? r.int(0, 1) : 0) + (run.allies.length ? 1 : 0));
      for (let i = 0; i < n; i++) {
        const lvl = Math.max(3, base - 2 + r.int(-1, 1));
        const b = enemyBuild(r, getSpecies(r.pick(pool)).line, lvl);
        b.spawnDelay = i === 0 ? 0 : i === 1 ? (leg === 0 ? 5 : 0) : 4 + (i - 2) * 5;
        slots.push({ id: `w${i}`, team: 1, name: 'Дикий', controller: 'bot', skill: skillBase * (leg === 0 ? 0.6 : 0.8), roster: [b] });
      }
      return {
        config: { seed, env: envFor(run, node), slots, kind: 'wild', title: 'Дикие существа' },
        title: 'Дикие существа!', subtitle: `${getBiome(node.biome).name}: из кустов выскакивают ${n > 1 ? `${n} существа` : 'существо'}.`,
        opponentName: 'Дикие', kind: 'wild',
      };
    }

    if (node.type === 'trainer') {
      const t = npcTrainer(r, skillBase, leg >= 2 ? 1 : 0);
      const count = leg < 1 ? 1 : leg < 4 ? 2 : 3;
      const roster = Array.from({ length: count }, () => enemyBuild(r, r.pick(lineBases()).line, base + r.int(0, 1), leg >= 3 ? 1 : 0, run));
      slots.push({ id: 'e1', team: 1, name: t.name, controller: 'bot', skill: t.skill, trainer: t, roster });
      return {
        config: { seed, env: envFor(run, node), slots, kind: 'trainer', title: `${t.title} ${t.name}` },
        title: `${t.title} ${t.name}`, subtitle: 'Вызывает тебя на бой!', opponentName: t.name, kind: 'trainer',
      };
    }

    if (node.type === 'rival') {
      const lvl = base + 2;
      const roster = [enemyBuild(r, run.rival.speciesLine, lvl, 1 + Math.floor(leg / 2), run)];
      if (leg >= 2) roster.unshift(enemyBuild(r, r.pick(lineBases()).line, lvl - 1, 0, run));
      const trainer = { name: RIVAL.name, look: RIVAL.look, traits: ['tt_hothead', 'tt_tactician'], bond: 60, potions: 1 + Math.floor(leg / 2), superPotions: 0, tonics: 0, potionPower: 0, title: 'Соперник' };
      slots.push({ id: 'e1', team: 1, name: RIVAL.name, controller: 'bot', skill: Math.min(0.95, skillBase + 0.15), trainer, roster });
      return {
        config: { seed, env: envFor(run, node), slots, kind: 'rival', title: `Соперник ${RIVAL.name}` },
        title: `Соперник ${RIVAL.name}`, subtitle: r.pick(RIVAL.quotes), opponentName: RIVAL.name, kind: 'rival',
      };
    }

    // ---- Arena tournament / champion ----
    const arena = currentArena(run);
    if (!arena) {
      const lvl = Math.max(base, 38);
      const legend = r.pick(LEGENDS);
      const roster = [
        ...r.sample(STARTERS, 3).map((s) => enemyBuild(r, s.line, lvl, 2, run)),
        { ...enemyBuild(r, legend.id, lvl + 2, 2, run), boss: true },
      ];
      roster[3].mods.push({ id: 'buff_champion', stacks: 1 });
      const rule = r.pick(['r_frenzy', 'r_chaos', 'r_status', 'r_crit']);
      const trainer = { name: CHAMPION.name, look: CHAMPION.look, traits: ['tt_tactician', 'tt_caring'], bond: 90, potions: 2, superPotions: 1, tonics: 1, potionPower: 0.2, title: CHAMPION.title };
      slots.push({ id: 'e1', team: 1, name: CHAMPION.name, controller: 'bot', skill: 0.97, trainer, roster });
      return {
        config: { seed, env: { ...envFor(run, node), biome: CHAMPION.biome, rules: [rule] }, slots, kind: 'champion', title: 'Финал Лиги' },
        title: `${CHAMPION.title} ${CHAMPION.name}`, subtitle: CHAMPION.quote, opponentName: CHAMPION.name, kind: 'champion', round,
      };
    }

    const rule = run.arenaRules[run.arenaIndex];
    const arenaSkill = Math.min(0.95, 0.5 + run.arenaIndex * 0.08);
    if (round === 0) {
      // Semifinal vs another tournament participant.
      const t = npcTrainer(r, arenaSkill - 0.08, 1);
      t.title = 'Участник турнира';
      const n = run.arenaIndex < 3 ? 1 : 2;
      const roster = Array.from({ length: n }, () => enemyBuild(r, r.pick(lineBases()).line, base + (run.arenaIndex === 0 ? 0 : 1), run.arenaIndex >= 2 ? 1 : 0, run));
      slots.push({ id: 'e1', team: 1, name: t.name, controller: 'bot', skill: t.skill, trainer: t, roster });
      return {
        config: { seed, env: { ...envFor(run, node), rules: [rule] }, slots, kind: 'arena', title: `${arena.name} — полуфинал` },
        title: `Полуфинал: ${t.name}`, subtitle: `${arena.name}. Правило арены действует для всех.`, opponentName: t.name, kind: 'arena', round,
      };
    }
    const lvl = base + (run.arenaIndex === 0 ? 0 : 1);
    const size = run.arenaIndex < 3 ? 2 : 3;
    const team = arena.team.slice(arena.team.length - size);
    const roster = team.map((line, i) => {
      const ace = i === team.length - 1;
      const b = enemyBuild(r, line, lvl + (ace ? 1 : 0), ace ? 1 + Math.floor(run.arenaIndex / 2) : 0, run);
      if (ace) {
        b.boss = true;
        b.mods.push({ id: 'buff_boss', stacks: 1 });
      }
      return b;
    });
    const trainer = { name: arena.master.name, look: arena.master.look, traits: ['tt_tactician'], bond: 70, potions: 1 + (run.arenaIndex >= 3 ? 1 : 0), superPotions: 0, tonics: run.arenaIndex >= 4 ? 1 : 0, potionPower: 0, title: arena.master.title };
    slots.push({ id: 'e1', team: 1, name: arena.master.name, controller: 'bot', skill: arenaSkill, trainer, roster });
    return {
      config: { seed, env: { ...envFor(run, node), biome: arena.biome, rules: [rule] }, slots, kind: 'arena', title: `${arena.name} — финал` },
      title: `${arena.master.title} ${arena.master.name}`, subtitle: arena.master.quote, opponentName: arena.master.name, kind: 'arena', round,
    };
  });
}

/** Used by the "Стрела" event/ambush: a short wild fight. */
export function ambushEncounter(run: RunState, node: MapNode, line: string, count: number): EncounterInfo {
  return rngOf(run, (r) => {
    const slots = playerSlots(run);
    const base = enemyBaseLevel(run);
    for (let i = 0; i < count; i++) {
      const b = enemyBuild(r, getSpecies(line).line, base - 1 + r.int(0, 1));
      slots.push({ id: `w${i}`, team: 1, name: 'Дикий', controller: 'bot', skill: 0.4, roster: [b] });
    }
    return {
      config: { seed: r.int(1, 2 ** 31), env: envFor(run, node), slots, kind: 'wild', title: 'Засада' },
      title: 'Засада!', subtitle: 'Дикие существа нападают!', opponentName: 'Дикие', kind: 'wild',
    };
  });
}

export function arenaById(id: string) {
  return ARENAS.find((a) => a.id === id)!;
}

export function opponentLookFor(name: string) {
  return hashString(name);
}
