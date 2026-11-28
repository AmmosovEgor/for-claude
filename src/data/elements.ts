export type Element = 'fire' | 'water' | 'flora' | 'spark' | 'stone' | 'frost' | 'shadow' | 'gale' | 'neutral';

export const ELEMENT_LIST: Element[] = ['fire', 'water', 'flora', 'spark', 'stone', 'frost', 'shadow', 'gale'];

export const ELEMENTS: Record<Element, { name: string; color: string; glow: string; icon: string }> = {
  fire: { name: 'Огонь', color: '#ff6a2b', glow: '#ffb347', icon: '🔥' },
  water: { name: 'Вода', color: '#2f8cff', glow: '#8fd3ff', icon: '💧' },
  flora: { name: 'Флора', color: '#3fbf4a', glow: '#b6f27a', icon: '🌿' },
  spark: { name: 'Искра', color: '#ffd400', glow: '#fff27a', icon: '⚡' },
  stone: { name: 'Камень', color: '#a7835a', glow: '#e0c28f', icon: '🪨' },
  frost: { name: 'Лёд', color: '#7fe3ff', glow: '#e4fbff', icon: '❄️' },
  shadow: { name: 'Тень', color: '#8a4dff', glow: '#cfa8ff', icon: '🌑' },
  gale: { name: 'Ветер', color: '#9fe6c8', glow: '#e8fff5', icon: '🌪️' },
  neutral: { name: 'Обычный', color: '#d8d8d8', glow: '#ffffff', icon: '✦' },
};

/** Attacker element -> lists of defending elements. */
const CHART: Partial<Record<Element, { strong: Element[]; weak: Element[] }>> = {
  fire: { strong: ['flora', 'frost'], weak: ['water', 'stone', 'fire'] },
  water: { strong: ['fire', 'stone'], weak: ['water', 'flora'] },
  flora: { strong: ['water', 'stone'], weak: ['fire', 'flora', 'gale'] },
  spark: { strong: ['water', 'gale'], weak: ['stone', 'spark'] },
  stone: { strong: ['fire', 'spark', 'frost'], weak: ['stone', 'flora'] },
  frost: { strong: ['flora', 'gale'], weak: ['fire', 'frost'] },
  shadow: { strong: ['shadow', 'spark'], weak: ['fire'] },
  gale: { strong: ['flora', 'shadow'], weak: ['stone', 'spark'] },
};

export const SUPER = 1.5;
export const RESIST = 0.67;

export function typeMultiplier(attack: Element, defender: readonly Element[]): number {
  const row = CHART[attack];
  if (!row) return 1;
  let m = 1;
  for (const d of defender) {
    if (row.strong.includes(d)) m *= SUPER;
    else if (row.weak.includes(d)) m *= RESIST;
  }
  return m;
}

export function strongAgainst(attack: Element): Element[] {
  return CHART[attack]?.strong ?? [];
}

export function weakTo(defender: Element): Element[] {
  return ELEMENT_LIST.filter((a) => CHART[a]?.strong.includes(defender));
}
