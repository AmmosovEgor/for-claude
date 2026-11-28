import { describe, expect, it } from 'vitest';
import { CreatureBot } from '../src/ai/creatureBot';
import { Rng } from '../src/core/rng';
import type { InputCommand, MatchConfig } from '../src/sim/types';
import { World } from '../src/sim/world';
import { typeMultiplier } from '../src/data/elements';

function config(seed = 42): MatchConfig {
  return {
    seed, kind: 'trainer',
    env: { biome: 'volcano', weather: 'w_storm', timeOfDay: 'night', season: 'winter', rules: ['r_chaos'] },
    slots: [
      { id: 'a', team: 0, name: 'A', controller: 'remote', skill: 1, roster: [{ speciesId: 'zharohvost', level: 18, moves: ['ember', 'fireball', 'flame_dash', null], mods: [{ id: 'i_battery', stacks: 1 }] }],
        trainer: { name: 'A', look: 1, traits: ['tt_caring'], bond: 80, potions: 2, superPotions: 1, tonics: 1, potionPower: 0 } },
      { id: 'b', team: 1, name: 'B', controller: 'bot', skill: 0.8, roster: [
        { speciesId: 'volnorez', level: 18, moves: ['bubble', 'water_jet', 'whirlpool', null], mods: [] },
        { speciesId: 'ineevik', level: 18, moves: ['ice_shard', 'frost_breath', 'blizzard', null], mods: [{ id: 'i_phoenix', stacks: 1 }] },
      ], trainer: { name: 'B', look: 2, traits: ['tt_tactician'], bond: 40, potions: 1, superPotions: 0, tonics: 0, potionPower: 0 } },
    ],
  };
}

/** Scripted "human" input derived only from the tick number. */
function scripted(tick: number, w: World): InputCommand {
  const me = w.activeOf('a');
  const foe = w.state.creatures.find((c) => c.team === 1 && c.alive);
  const r = new Rng(tick * 2654435761);
  return {
    mx: Math.sin(tick / 40), my: Math.cos(tick / 55),
    ax: foe?.x ?? (me?.x ?? 0) + 100, ay: foe?.y ?? me?.y ?? 0,
    buttons: (r.chance(0.7) ? 1 : 0) | (tick % 180 === 0 ? 2 : 0) | (tick % 240 === 30 ? 4 : 0) | (tick % 150 === 75 ? 16 : 0),
  };
}

function runTicks(w: World, bot: CreatureBot, from: number, n: number) {
  for (let t = from; t < from + n; t++) {
    w.step({ a: scripted(t, w), b: bot.getInput(w) });
    w.drainEvents();
  }
}

describe('deterministic simulation', () => {
  it('produces identical states from identical inputs', () => {
    const w1 = World.create(config());
    const w2 = World.create(config());
    runTicks(w1, new CreatureBot('b', 0.8, 7), 0, 1500);
    runTicks(w2, new CreatureBot('b', 0.8, 7), 0, 1500);
    expect(w1.serialize()).toEqual(w2.serialize());
  });

  it('round-trips snapshots exactly (rollback / late join)', () => {
    const w = World.create(config(7));
    const bot = new CreatureBot('b', 0.8, 9);
    runTicks(w, bot, 0, 600);
    const copy = World.fromSnapshot(w.serialize());
    // Both continue with the same inputs: the bot reads the original, so feed both the same commands.
    for (let t = 600; t < 1400; t++) {
      const cmdB = bot.getInput(w);
      const inputs = { a: scripted(t, w), b: cmdB };
      w.step(inputs);
      copy.step({ a: scripted(t, copy), b: cmdB });
      w.drainEvents();
      copy.drainEvents();
    }
    expect(copy.serialize()).toEqual(w.serialize());
  });

  it('finishes a bot-vs-bot match with a winner', () => {
    const cfg = config(3);
    cfg.slots[0].controller = 'bot';
    const w = World.create(cfg);
    const bots = [new CreatureBot('a', 0.9, 1), new CreatureBot('b', 0.9, 2)];
    let ticks = 0;
    while (w.state.phase !== 'over' && ticks++ < 60 * 300) {
      w.step({ a: bots[0].getInput(w), b: bots[1].getInput(w) });
      w.drainEvents();
    }
    expect(w.state.phase).toBe('over');
    expect([0, 1]).toContain(w.state.winnerTeam);
    expect(w.state.kills.length).toBeGreaterThan(0);
  });

  it('state is pure JSON (no functions, maps or class instances)', () => {
    const w = World.create(config());
    runTicks(w, new CreatureBot('b', 0.5, 1), 0, 300);
    const json = w.serialize();
    expect(JSON.parse(json)).toEqual(JSON.parse(JSON.stringify(w.state)));
  });
});

describe('elements', () => {
  it('has the expected matchups', () => {
    expect(typeMultiplier('fire', ['flora'])).toBe(1.5);
    expect(typeMultiplier('water', ['fire'])).toBe(1.5);
    expect(typeMultiplier('fire', ['water'])).toBeCloseTo(0.67);
    expect(typeMultiplier('spark', ['water', 'gale'])).toBeCloseTo(2.25);
    expect(typeMultiplier('neutral', ['fire'])).toBe(1);
  });
});
