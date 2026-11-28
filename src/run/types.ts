import type { CreatureBuild, Season, TimeOfDay } from '../sim/types';

export type NodeType = 'wild' | 'trainer' | 'event' | 'shop' | 'rest' | 'training' | 'rival' | 'arena';

export interface MapNode {
  id: string;
  layer: number;
  col: number;
  type: NodeType;
  next: string[];
  biome: string;
  weather: string;
  tod: TimeOfDay;
  travelDays: number;
  done?: boolean;
}

export interface LegMap {
  index: number;
  biome: string;
  nodes: MapNode[];
  currentId: string | null;
}

export interface CreatureProgress {
  speciesId: string;
  nickname: string;
  level: number;
  xp: number;
  moves: (string | null)[];
  items: string[];
  traits: string[];
  training: Record<string, number>;
  hpFrac: number;
}

export interface TrainerProgress {
  name: string;
  /** Grammatical gender for Russian text agreement. */
  fem?: boolean;
  look: number;
  traits: string[];
  bond: number;
  money: number;
  potions: number;
  superPotions: number;
  tonics: number;
}

export interface TimedEffect {
  id: string;
  fights: number;
}

export interface LogEntry {
  day: number;
  icon: string;
  text: string;
}

export interface RunStats {
  fights: number;
  wins: number;
  kills: number;
  damage: number;
  events: number;
  evolutions: number;
  moneyEarned: number;
}

export interface RunState {
  version: 1;
  seed: number;
  rng: number;
  day: number;
  startSeason: number;
  arenaOrder: string[];
  arenaRules: string[];
  arenaIndex: number;
  badges: string[];
  creature: CreatureProgress;
  trainer: TrainerProgress;
  effects: TimedEffect[];
  allies: (CreatureBuild & { fights: number })[];
  leg: LegMap;
  log: LogEntry[];
  stats: RunStats;
  rival: { speciesLine: string; wins: number; losses: number };
  seenEvents: string[];
  forcedWeather: string | null;
  status: 'active' | 'lost' | 'won';
}

export const SEASONS: Season[] = ['spring', 'summer', 'autumn', 'winter'];
export const SEASON_LABEL: Record<Season, string> = { spring: 'Весна', summer: 'Лето', autumn: 'Осень', winter: 'Зима' };
export const TOD_LABEL: Record<TimeOfDay, string> = { dawn: 'Рассвет', day: 'День', dusk: 'Закат', night: 'Ночь' };
export const DAYS_PER_SEASON = 18;
export const ARENA_COUNT = 6;
