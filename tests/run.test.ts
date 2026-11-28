import { describe, expect, it } from 'vitest';
import { EVENTS } from '../src/data/events';
import { buildEncounter } from '../src/run/encounters';
import { resolveChoice } from '../src/run/eventRunner';
import { addXp, availableNodes, generateLeg, newRun } from '../src/run/run';
import { generateShop } from '../src/run/shop';
import type { RunState } from '../src/run/types';
import { World } from '../src/sim/world';

const fresh = (seed = 1): RunState => newRun(seed, 'ugolek', { name: 'Тест', look: 1, traits: ['tt_caring', 'tt_lucky'] });

describe('roguelike run', () => {
  it('generates connected route maps ending in an arena', () => {
    const run = fresh();
    for (let i = 0; i < 7; i++) {
      run.arenaIndex = i;
      const leg = generateLeg(run, i);
      const arena = leg.nodes.find((n) => n.type === 'arena');
      expect(arena).toBeTruthy();
      const maxLayer = Math.max(...leg.nodes.map((n) => n.layer));
      for (const n of leg.nodes) {
        if (n.layer < maxLayer) expect(n.next.length).toBeGreaterThan(0);
        if (n.layer > 0) expect(leg.nodes.some((p) => p.next.includes(n.id))).toBe(true);
      }
    }
  });

  it('levels up and evolves', () => {
    const run = fresh();
    const res = addXp(run, 50_000);
    expect(run.creature.level).toBeGreaterThanOrEqual(28);
    expect(run.creature.speciesId).toBe('pirodraks');
    expect(res.evolvedTo).toBe('pirodraks');
  });

  it('builds valid encounters for every node type and arena index', () => {
    const run = fresh(5);
    for (let i = 0; i <= 6; i++) {
      run.arenaIndex = i;
      run.leg = generateLeg(run, i);
      for (const node of run.leg.nodes) {
        for (const round of node.type === 'arena' ? [0, 1] : [0]) {
          if (!['wild', 'trainer', 'rival', 'arena'].includes(node.type)) continue;
          const info = buildEncounter(run, node, round);
          const w = World.create(info.config);
          for (let t = 0; t < 200; t++) w.step({});
          expect(w.state.creatures.length).toBeGreaterThan(1);
        }
      }
    }
    expect(availableNodes(run).length).toBeGreaterThan(0);
  });

  it('every event choice resolves without errors', () => {
    for (const ev of EVENTS) {
      ev.choices.forEach((_, i) => {
        const run = fresh(100 + i);
        run.trainer.money = 500;
        run.creature.items.push('i_claw');
        expect(() => resolveChoice(run, ev, i)).not.toThrow();
      });
    }
  });

  it('shops offer items with prices', () => {
    const run = fresh(9);
    const offers = generateShop(run);
    expect(offers.length).toBeGreaterThan(4);
    for (const o of offers) expect(o.price).toBeGreaterThan(0);
  });
});
