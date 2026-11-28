import type { Rng } from '../core/rng';
import { dist } from '../core/math';
import { getBiome } from '../data/biomes';
import type { ArenaLayout, Obstacle, TerrainPatch } from './types';

export const DEFAULT_ARENA = { w: 1400, h: 900 };

/** Spawn anchor for a team (0 = bottom, 1 = top). */
export function teamAnchor(arena: { w: number; h: number }, team: number) {
  return team === 0 ? { x: arena.w / 2, y: arena.h * 0.8 } : { x: arena.w / 2, y: arena.h * 0.2 };
}

export function generateArena(biomeId: string, rng: Rng, size = DEFAULT_ARENA): ArenaLayout {
  const b = getBiome(biomeId);
  const { w, h } = size;
  const obstacles: Obstacle[] = [];
  const terrain: TerrainPatch[] = [];
  const spawns = [teamAnchor(size, 0), teamAnchor(size, 1)];
  const margin = 90;

  if (biomeId === 'hall') {
    for (const [fx, fy] of [[0.25, 0.32], [0.75, 0.32], [0.25, 0.68], [0.75, 0.68]]) {
      obstacles.push({ x: w * fx, y: h * fy, r: 30, kind: 'pillar', solid: true });
    }
  } else {
    for (const spec of b.obstacles) {
      const n = rng.int(spec.count[0], spec.count[1]);
      for (let i = 0; i < n; i++) {
        for (let tries = 0; tries < 30; tries++) {
          const r = rng.range(spec.r[0], spec.r[1]);
          const x = rng.range(margin + r, w - margin - r);
          const y = rng.range(margin + r, h - margin - r);
          if (spawns.some((s) => dist(s.x, s.y, x, y) < 150 + r)) continue;
          if (obstacles.some((o) => dist(o.x, o.y, x, y) < o.r + r + (spec.solid && o.solid ? 70 : 20))) continue;
          obstacles.push({ x, y, r, kind: spec.kind, solid: spec.solid });
          break;
        }
      }
    }
  }

  for (const spec of b.terrain) {
    const n = rng.int(spec.count[0], spec.count[1]);
    for (let i = 0; i < n; i++) {
      for (let tries = 0; tries < 20; tries++) {
        const r = rng.range(spec.r[0], spec.r[1]);
        const x = rng.range(margin, w - margin);
        const y = rng.range(margin, h - margin);
        const dangerous = spec.kind === 'lava';
        if (dangerous && spawns.some((s) => dist(s.x, s.y, x, y) < 120 + r)) continue;
        if (obstacles.some((o) => o.solid && dist(o.x, o.y, x, y) < o.r + 10)) continue;
        terrain.push({ x, y, r, kind: spec.kind, scale: 1 });
        break;
      }
    }
  }

  return { w, h, biome: biomeId, obstacles, terrain, grip: b.grip, decoSeed: rng.int(1, 1_000_000) };
}
