import type { RunState } from './types';

const RUN_KEY = 'wildbond.run.v1';
const META_KEY = 'wildbond.meta.v1';

export interface MetaProgress {
  runs: number;
  wins: number;
  bestArena: number;
  badges: string[];
  seenSpecies: string[];
  champions: string[];
}

const emptyMeta = (): MetaProgress => ({ runs: 0, wins: 0, bestArena: 0, badges: [], seenSpecies: [], champions: [] });

function safeGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(key: string, v: string | null) {
  try {
    if (v === null) localStorage.removeItem(key);
    else localStorage.setItem(key, v);
  } catch {
    /* storage unavailable: progress simply is not kept */
  }
}

export function saveRun(run: RunState | null) {
  safeSet(RUN_KEY, run ? JSON.stringify(run) : null);
}

export function loadRun(): RunState | null {
  const raw = safeGet(RUN_KEY);
  if (!raw) return null;
  try {
    const r = JSON.parse(raw) as RunState;
    return r.version === 1 && r.status === 'active' ? r : null;
  } catch {
    return null;
  }
}

export function loadMeta(): MetaProgress {
  const raw = safeGet(META_KEY);
  if (!raw) return emptyMeta();
  try {
    return { ...emptyMeta(), ...JSON.parse(raw) };
  } catch {
    return emptyMeta();
  }
}

export function saveMeta(m: MetaProgress) {
  safeSet(META_KEY, JSON.stringify(m));
}

export function noteSpecies(ids: string[]) {
  const m = loadMeta();
  let changed = false;
  for (const id of ids) if (!m.seenSpecies.includes(id)) { m.seenSpecies.push(id); changed = true; }
  if (changed) saveMeta(m);
}
