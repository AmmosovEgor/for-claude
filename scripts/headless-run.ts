/**
 * Plays complete roguelike runs with a bot controlling the player creature.
 * Smoke-tests every node type, event, arena and the champion fight, and
 * gives a rough difficulty curve.
 *
 *   npm run sim:run -- [runs] [playerSkill]
 */
import { CreatureBot } from '../src/ai/creatureBot';
import { Rng } from '../src/core/rng';
import { STARTERS } from '../src/data/species';
import { ambushEncounter, buildEncounter, type EncounterInfo } from '../src/run/encounters';
import { pickEvent, resolveChoice } from '../src/run/eventRunner';
import {
  addItem, addXp, advanceAfterArena, applyChoice, availableNodes, currentArena, levelUpChoices, newRun, randomTrainerProfile,
  travelTo, winArena, type LevelResult,
} from '../src/run/run';
import { applyBattleResult } from '../src/run/rewards';
import { buy, generateShop } from '../src/run/shop';
import type { RunState } from '../src/run/types';
import { World } from '../src/sim/world';

const runs = Number(process.argv[2] ?? 5);
const playerSkill = Number(process.argv[3] ?? 0.85);
const r = new Rng(Number(process.argv[4] ?? 777));

function levels(run: RunState, lv: LevelResult | null) {
  if (!lv) return;
  for (let i = 0; i < lv.levels; i++) {
    const ch = levelUpChoices(run);
    applyChoice(run, r.pick(ch));
  }
}

function fight(run: RunState, info: EncounterInfo): boolean {
  const cfg = info.config;
  for (const s of cfg.slots) if (s.id === 'p1') s.controller = 'bot';
  const w = World.create(cfg);
  const bots = cfg.slots.map((s) => new CreatureBot(s.id, s.id === 'p1' ? playerSkill : s.skill, cfg.seed ^ s.id.length));
  let ticks = 0;
  while (w.state.phase !== 'over' && ticks < 60 * 260) {
    const inputs: Record<string, ReturnType<CreatureBot['getInput']>> = {};
    for (const b of bots) inputs[b.slotId] = b.getInput(w);
    w.step(inputs);
    w.drainEvents();
    ticks++;
  }
  const sum = applyBattleResult(run, info, w.state);
  levels(run, sum.level);
  return sum.won;
}

const results: string[] = [];
for (let n = 0; n < runs; n++) {
  const starter = r.pick(STARTERS).id;
  const run = newRun(r.int(1, 1e9), starter, randomTrainerProfile(r));
  let lostTo = '';
  let steps = 0;
  const t0 = Date.now();
  while (run.status === 'active' && steps++ < 200) {
    const node = r.pick(availableNodes(run));
    const prev = run.leg.nodes.find((x) => x.id === run.leg.currentId);
    if (prev) prev.done = true;
    travelTo(run, node);
    let ok = true;
    switch (node.type) {
      case 'wild':
      case 'trainer':
      case 'rival': {
        const info = buildEncounter(run, node);
        ok = fight(run, info);
        if (!ok) lostTo = info.title;
        break;
      }
      case 'event': {
        const ev = pickEvent(run);
        const allowed = ev.choices.map((c, i) => [c, i] as const).filter(([c]) => !c.req || c.req(run));
        const out = resolveChoice(run, ev, r.pick(allowed)[1]);
        levels(run, out.level);
        if (out.fight) {
          const info = ambushEncounter(run, node, out.fight.line, out.fight.count);
          ok = fight(run, info);
          if (!ok) lostTo = `${ev.title} (засада)`;
        }
        break;
      }
      case 'shop': {
        const offers = generateShop(run);
        for (const o of r.shuffle(offers)) {
          if (run.trainer.money >= o.price && !buy(run, o) && o.kind === 'candy') levels(run, addXp(run, 120 + run.creature.level * 14));
        }
        break;
      }
      case 'rest':
        run.creature.hpFrac = Math.min(1, run.creature.hpFrac + 0.5);
        break;
      case 'training':
        applyChoice(run, levelUpChoices(run)[0]);
        break;
      case 'arena': {
        const arena = currentArena(run);
        if (!arena) {
          run.creature.hpFrac = 1;
          const info = buildEncounter(run, node);
          ok = fight(run, info);
          if (ok) run.status = 'won';
          else lostTo = info.title;
          break;
        }
        const semi = buildEncounter(run, node, 0);
        ok = fight(run, semi);
        if (!ok) { lostTo = `${arena.name}: ${semi.title}`; break; }
        run.creature.hpFrac = Math.min(1, run.creature.hpFrac + 0.35);
        const fin = buildEncounter(run, node, 1);
        ok = fight(run, fin);
        if (!ok) { lostTo = `${arena.name}: ${fin.title}`; break; }
        const { trophies } = winArena(run);
        addItem(run, r.pick(trophies));
        node.done = true;
        advanceAfterArena(run);
        const ev = pickEvent(run);
        const allowed = ev.choices.map((c, i) => [c, i] as const).filter(([c]) => !c.req || c.req(run));
        levels(run, resolveChoice(run, ev, r.pick(allowed)[1]).level);
        break;
      }
    }
    if (!ok) run.status = 'lost';
  }
  const line = `run ${n + 1}: ${starter.padEnd(9)} -> ${run.status.padEnd(6)} badges=${run.badges.length} lvl=${run.creature.level} (${run.creature.speciesId}) day=${run.day} fights=${run.stats.wins}/${run.stats.fights} items=${run.creature.items.length} ${lostTo ? `lost to: ${lostTo}` : ''} [${((Date.now() - t0) / 1000).toFixed(1)}s]`;
  console.log(line);
  results.push(line);
}
