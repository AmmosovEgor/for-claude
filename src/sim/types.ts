/**
 * Plain-data simulation state. Everything in WorldState is JSON-serializable:
 * this is the contract that makes snapshots, rollback, late-join and
 * server-authoritative multiplayer possible. Never store functions, Maps,
 * Sets or class instances here.
 */
import type { Element } from '../data/elements';

export type StatKey =
  | 'maxHp' | 'atk' | 'def' | 'spd'
  | 'cdr' | 'attackSpeed' | 'crit' | 'critDmg' | 'lifesteal'
  | 'dmgDealt' | 'dmgTaken' | 'projSpeed' | 'projCount' | 'areaSize'
  | 'dashCd' | 'statusChance' | 'statusPower' | 'regen' | 'thorns'
  | 'heal' | 'knockback' | 'knockResist' | 'range' | 'bounce' | 'pierce'
  | `elem_${Element}` | `res_${Element}`;

export type Stats = Record<string, number>;

export interface ModInstance {
  id: string;
  stacks: number;
  /** Seconds remaining; -1 = permanent for this fight. */
  time: number;
  /** Free numeric payload (shield amount, DoT strength, counters...). */
  data?: number;
  /** Entity id that applied the modifier (for kill credit / DoT attribution). */
  src?: number;
}

export interface InputCommand {
  /** Movement direction, each in [-1, 1]. */
  mx: number;
  my: number;
  /** Aim point in world coordinates. */
  ax: number;
  ay: number;
  /** Bitmask, see BTN. */
  buttons: number;
}

export const BTN = {
  basic: 1,
  skill1: 2,
  skill2: 4,
  ult: 8,
  dash: 16,
} as const;

export const SLOT_BUTTONS = [BTN.basic, BTN.skill1, BTN.skill2, BTN.ult];

export const EMPTY_INPUT: InputCommand = { mx: 0, my: 0, ax: 0, ay: 0, buttons: 0 };

export type TimeOfDay = 'dawn' | 'day' | 'dusk' | 'night';
export type Season = 'spring' | 'summer' | 'autumn' | 'winter';

export interface Obstacle {
  x: number;
  y: number;
  r: number;
  kind: string;
  /** Passable obstacles (bushes) only slow down. */
  solid: boolean;
}

export interface TerrainPatch {
  x: number;
  y: number;
  r: number;
  kind: 'water' | 'lava' | 'ice' | 'mud' | 'grass' | 'sand' | 'snow' | 'void';
  /** Dynamic radius multiplier (tides etc.). */
  scale?: number;
}

export interface ArenaLayout {
  w: number;
  h: number;
  biome: string;
  obstacles: Obstacle[];
  terrain: TerrainPatch[];
  /** 0..1, how quickly velocity follows the input. Ice arenas are low. */
  grip: number;
  decoSeed: number;
}

/** Everything needed to spawn one creature. Sent over the network as-is. */
export interface CreatureBuild {
  speciesId: string;
  level: number;
  moves: (string | null)[];
  mods: { id: string; stacks: number }[];
  nickname?: string;
  /** Fraction of max HP to start with (HP carries over between run fights). */
  hpFrac?: number;
  boss?: boolean;
  /** For wild hordes: seconds before this creature enters. */
  spawnDelay?: number;
}

export interface TrainerBuild {
  name: string;
  /** Visual seed for the procedural trainer sprite. */
  look: number;
  traits: string[];
  bond: number;
  potions: number;
  superPotions: number;
  tonics: number;
  /** Bonus to potion healing (trainer traits, curses). */
  potionPower: number;
  title?: string;
}

export type ControllerKind = 'local' | 'bot' | 'remote';

export interface SlotConfig {
  id: string;
  team: number;
  name: string;
  controller: ControllerKind;
  trainer?: TrainerBuild;
  roster: CreatureBuild[];
  /** Bot difficulty 0..1 */
  skill: number;
}

export interface EnvConfig {
  biome: string;
  weather: string;
  timeOfDay: TimeOfDay;
  season: Season;
  rules: string[];
  /** Extra global modifiers (events, blessings that apply to everyone, etc). */
  extraGlobal?: string[];
}

export interface MatchConfig {
  seed: number;
  env: EnvConfig;
  slots: SlotConfig[];
  arenaSize?: { w: number; h: number };
  kind: 'wild' | 'trainer' | 'rival' | 'arena' | 'champion' | 'pvp';
  title?: string;
}

export interface TrainerState {
  name: string;
  look: number;
  traits: string[];
  bond: number;
  potions: number;
  superPotions: number;
  tonics: number;
  potionPower: number;
  potionCd: number;
  cheerCd: number;
  warnCd: number;
  shout: string | null;
  shoutTime: number;
  x: number;
  y: number;
  lastStandUsed: boolean;
  potionsUsed: number;
  title?: string;
}

export interface SlotState {
  id: string;
  team: number;
  name: string;
  controller: ControllerKind;
  skill: number;
  trainer: TrainerState | null;
  roster: CreatureBuild[];
  /** Index of the next roster creature to send out. */
  nextIndex: number;
  /** Creature currently on the field for this slot (one at a time). */
  active: number | null;
  sendOutTimer: number;
  defeated: boolean;
}

export interface MoveSlotState {
  id: string | null;
  cd: number;
}

export interface CastState {
  slot: number;
  time: number;
  total: number;
  ax: number;
  ay: number;
}

export interface DashStrikeState {
  moveId: string;
  hit: number[];
}

export interface CreatureState {
  id: number;
  slotId: string;
  team: number;
  rosterIndex: number;
  speciesId: string;
  name: string;
  level: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: number;
  aimX: number;
  aimY: number;
  radius: number;
  hp: number;
  maxHp: number;
  shield: number;
  stats: Stats;
  moves: MoveSlotState[];
  dashCd: number;
  dashTime: number;
  dashDx: number;
  dashDy: number;
  dashSpeed: number;
  dashStrike: DashStrikeState | null;
  invuln: number;
  stun: number;
  root: number;
  cast: CastState | null;
  mods: ModInstance[];
  alive: boolean;
  deathTime: number;
  spawnDelay: number;
  hitFlash: number;
  lastHitBy: number;
  kills: number;
  attackCount: number;
  boss: boolean;
  moving: boolean;
  /** Seconds since the creature entered the field (spawn animation). */
  age: number;
  damageDealt: number;
  /** Seconds of reduced movement after shooting (prevents perfect kiting). */
  recoil: number;
}

export interface ProjectileState {
  id: number;
  ownerId: number;
  team: number;
  moveId: string;
  element: Element;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  life: number;
  power: number;
  pierce: number;
  bounce: number;
  homing: number;
  hit: number[];
  explodeR: number;
  knock: number;
  /** Lobbed projectiles fly over obstacles and land at a target point. */
  lob: { sx: number; sy: number; tx: number; ty: number; t: number; total: number } | null;
}

export interface ZoneState {
  id: number;
  ownerId: number;
  team: number;
  kind: 'telegraph' | 'field' | 'pickup';
  moveId: string;
  element: Element;
  x: number;
  y: number;
  r: number;
  time: number;
  total: number;
  tick: number;
  tickTimer: number;
  power: number;
  /** For env hazards: damage is a fraction of target max HP. */
  percent: boolean;
  status: { id: string; chance: number; duration: number; stacks: number } | null;
  slow: number;
  heal: number;
  knock: number;
  stun: number;
  visual: string;
}

export interface KillRecord {
  killerSlot: string | null;
  killerTeam: number;
  victimSlot: string;
  victimSpecies: string;
  victimLevel: number;
  victimTeam: number;
  boss: boolean;
}

export interface WorldState {
  tick: number;
  time: number;
  rng: number;
  nextId: number;
  kind: MatchConfig['kind'];
  title: string;
  arena: ArenaLayout;
  env: EnvConfig;
  globalMods: ModInstance[];
  slots: SlotState[];
  creatures: CreatureState[];
  projectiles: ProjectileState[];
  zones: ZoneState[];
  phase: 'intro' | 'fight' | 'over';
  phaseTime: number;
  winnerTeam: number | null;
  /** Named timers used by environment / rule hooks. */
  timers: Record<string, number>;
  /** Free numeric values used by environment hooks (wind direction etc.). */
  vars: Record<string, number>;
  kills: KillRecord[];
}

/** Transient events produced by a tick, consumed by renderer/audio. Not part of the snapshot. */
export type SimEvent =
  | { t: 'damage'; target: number; amount: number; crit: boolean; eff: number; element: Element; x: number; y: number; dot?: boolean }
  | { t: 'heal'; target: number; amount: number; x: number; y: number }
  | { t: 'faint'; target: number; x: number; y: number; team: number }
  | { t: 'spawn'; target: number; x: number; y: number }
  | { t: 'cast'; source: number; moveId: string; x: number; y: number; ax: number; ay: number }
  | { t: 'melee'; source: number; moveId: string; x: number; y: number; angle: number; arc: number; reach: number; element: Element }
  | { t: 'nova'; source: number; x: number; y: number; r: number; element: Element }
  | { t: 'beam'; source: number; x: number; y: number; x2: number; y2: number; w: number; element: Element }
  | { t: 'explode'; x: number; y: number; r: number; element: Element }
  | { t: 'projHit'; x: number; y: number; element: Element }
  | { t: 'status'; target: number; status: string }
  | { t: 'shout'; slot: string; text: string }
  | { t: 'potion'; slot: string; target: number; fromX: number; fromY: number }
  | { t: 'dash'; source: number }
  | { t: 'lightning'; x: number; y: number }
  | { t: 'gust'; dx: number; dy: number }
  | { t: 'reaction'; target: number; text: string; x: number; y: number }
  | { t: 'laststand'; target: number }
  | { t: 'over'; winnerTeam: number | null };
