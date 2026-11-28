/**
 * Runs bot-vs-bot matches without a browser. Useful for balance checks and
 * as a proof that the simulation is fully decoupled from rendering
 * (the same code runs on the multiplayer server).
 *
 *   npm run sim:headless -- [matches] [level]
 */
import { CreatureBot } from '../src/ai/creatureBot';
import { getSpecies, STARTERS, evolveForLevel } from '../src/data/species';
import { World } from '../src/sim/world';
import type { CreatureBuild, MatchConfig } from '../src/sim/types';
import { Rng } from '../src/core/rng';

const matches = Number(process.argv[2] ?? 20);
const level = Number(process.argv[3] ?? 10);
const rng = new Rng(12345);

function build(speciesLine: string): CreatureBuild {
  const id = evolveForLevel(speciesLine, level);
  const sp = getSpecies(id);
  return { speciesId: id, level, moves: [sp.basic, ...sp.startMoves.slice(0, 3)], mods: [] };
}

const wins: Record<string, { w: number; n: number }> = {};
let totalTime = 0;
for (let i = 0; i < matches; i++) {
  const a = rng.pick(STARTERS).id;
  const b = rng.pick(STARTERS).id;
  const biome = rng.pick(['meadow', 'forest', 'volcano', 'coast', 'peaks', 'canyon', 'glacier', 'ruins', 'cliffs', 'swamp']);
  const cfg: MatchConfig = {
    seed: rng.int(1, 1e9), kind: 'trainer',
    env: { biome, weather: 'w_clear', timeOfDay: 'day', season: 'summer', rules: [] },
    slots: [
      { id: 'A', team: 0, name: 'A', controller: 'bot', skill: 0.7, roster: [build(a)],
        trainer: { name: 'A', look: 1, traits: ['tt_caring'], bond: 50, potions: 1, superPotions: 0, tonics: 0, potionPower: 0 } },
      { id: 'B', team: 1, name: 'B', controller: 'bot', skill: 0.7, roster: [build(b)],
        trainer: { name: 'B', look: 2, traits: ['tt_hothead'], bond: 50, potions: 1, superPotions: 0, tonics: 0, potionPower: 0 } },
    ],
  };
  const w = World.create(cfg);
  const bots = [new CreatureBot('A', 0.7, 1), new CreatureBot('B', 0.7, 2)];
  let ticks = 0;
  while (w.state.phase !== 'over' && ticks < 60 * 300) {
    w.step({ A: bots[0].getInput(w), B: bots[1].getInput(w) });
    w.drainEvents();
    ticks++;
  }
  totalTime += w.state.time;
  const winner = w.state.winnerTeam === 0 ? a : w.state.winnerTeam === 1 ? b : 'draw';
  for (const s of [a, b]) {
    wins[s] ??= { w: 0, n: 0 };
    wins[s].n++;
  }
  if (winner !== 'draw') wins[winner].w++;
  console.log(`#${i + 1} ${biome.padEnd(8)} ${a.padEnd(10)} vs ${b.padEnd(10)} -> ${winner.padEnd(10)} in ${w.state.time.toFixed(1)}s`);
}
console.log('\nAverage fight length:', (totalTime / matches).toFixed(1), 's');
for (const [k, v] of Object.entries(wins).sort((x, y) => y[1].w / y[1].n - x[1].w / x[1].n)) {
  console.log(k.padEnd(12), `${v.w}/${v.n}`);
}
