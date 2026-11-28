import { describe, expect, it } from 'vitest';
import { ARENAS } from '../src/data/arenas';
import { BIOMES, ROUTE_BIOMES } from '../src/data/biomes';
import { EVENTS } from '../src/data/events';
import { MODIFIERS } from '../src/data/modifiers';
import { MOVES } from '../src/data/moves';
import { SPECIES, STARTERS } from '../src/data/species';

describe('game data integrity', () => {
  it('species reference valid moves and evolutions', () => {
    for (const s of Object.values(SPECIES)) {
      expect(MOVES[s.basic], `${s.id} basic`).toBeTruthy();
      expect(MOVES[s.basic].tier, `${s.id} basic tier`).toBe('basic');
      for (const m of s.startMoves) {
        expect(MOVES[m], `${s.id} move ${m}`).toBeTruthy();
        expect(MOVES[m].tier, `${s.id} start move ${m}`).not.toBe('basic');
      }
      if (s.evolvesTo) {
        expect(SPECIES[s.evolvesTo], `${s.id} evolvesTo`).toBeTruthy();
        expect(s.evolveLevel).toBeGreaterThan(0);
      }
    }
    expect(STARTERS.length).toBe(8);
  });

  it('moves reference existing modifiers and statuses', () => {
    for (const m of Object.values(MOVES)) {
      if (m.buff) expect(MODIFIERS[m.buff.mod], `${m.id} buff`).toBeTruthy();
      if (m.status) expect(MODIFIERS[m.status.id], `${m.id} status`).toBeTruthy();
    }
  });

  it('biomes and arenas are consistent', () => {
    for (const id of ROUTE_BIOMES) expect(BIOMES[id]).toBeTruthy();
    for (const b of Object.values(BIOMES)) {
      for (const w of Object.keys(b.weather)) expect(MODIFIERS[w], `${b.id} weather ${w}`).toBeTruthy();
      for (const s of b.wild) expect(SPECIES[s], `${b.id} wild ${s}`).toBeTruthy();
      expect(MODIFIERS[`b_${b.id}`], `biome modifier ${b.id}`).toBeTruthy();
    }
    for (const a of ARENAS) {
      expect(BIOMES[a.biome]).toBeTruthy();
      for (const r of a.rules) expect(MODIFIERS[r], `${a.id} rule ${r}`).toBeTruthy();
      for (const t of a.team) expect(SPECIES[t], `${a.id} team ${t}`).toBeTruthy();
    }
  });

  it('events have unique ids and at least one choice', () => {
    const ids = new Set<string>();
    for (const e of EVENTS) {
      expect(ids.has(e.id)).toBe(false);
      ids.add(e.id);
      expect(e.choices.length).toBeGreaterThan(0);
    }
  });
});
