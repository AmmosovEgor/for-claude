import { ELEMENT_LIST, ELEMENTS } from './elements';
import type { StatKey } from '../sim/types';

/**
 * Stat model. "mult" stats are base * (1 + sum of modifiers),
 * "flat" stats are base + sum of modifiers.
 */
export const STAT_MODE: Record<string, 'mult' | 'flat'> = {
  maxHp: 'mult', atk: 'mult', def: 'mult', spd: 'mult',
  cdr: 'flat', attackSpeed: 'mult', crit: 'flat', critDmg: 'flat', lifesteal: 'flat',
  dmgDealt: 'mult', dmgTaken: 'mult', projSpeed: 'mult', projCount: 'flat', areaSize: 'mult',
  dashCd: 'mult', statusChance: 'mult', statusPower: 'mult', regen: 'flat', thorns: 'flat',
  heal: 'mult', knockback: 'mult', knockResist: 'flat', range: 'mult',
  bounce: 'flat', pierce: 'flat',
};
for (const e of ELEMENT_LIST) {
  STAT_MODE[`elem_${e}`] = 'mult';
  STAT_MODE[`res_${e}`] = 'flat';
}

export const STAT_DEFAULTS: Record<string, number> = {
  cdr: 0, attackSpeed: 1, crit: 0.05, critDmg: 1.6, lifesteal: 0,
  dmgDealt: 1, dmgTaken: 1, projSpeed: 1, projCount: 0, areaSize: 1,
  dashCd: 1, statusChance: 1, statusPower: 1, regen: 0, thorns: 0,
  heal: 1, knockback: 1, knockResist: 0, range: 1,
  bounce: 0, pierce: 0,
};
for (const e of ELEMENT_LIST) {
  STAT_DEFAULTS[`elem_${e}`] = 1;
  STAT_DEFAULTS[`res_${e}`] = 0;
}

export const STAT_LABEL: Record<string, string> = {
  maxHp: 'Здоровье', atk: 'Атака', def: 'Защита', spd: 'Скорость',
  cdr: 'Перезарядка', attackSpeed: 'Скорость атаки', crit: 'Шанс крита', critDmg: 'Урон крита',
  lifesteal: 'Вампиризм', dmgDealt: 'Урон', dmgTaken: 'Получаемый урон', projSpeed: 'Скорость снарядов',
  projCount: 'Снаряды', areaSize: 'Площадь', dashCd: 'Перезарядка рывка', statusChance: 'Шанс эффектов',
  statusPower: 'Сила эффектов', regen: 'Регенерация', thorns: 'Шипы', heal: 'Лечение',
  knockback: 'Отбрасывание', knockResist: 'Устойчивость', range: 'Дальность',
  bounce: 'Рикошеты', pierce: 'Пробивание',
};
for (const e of ELEMENT_LIST) {
  STAT_LABEL[`elem_${e}`] = `Урон: ${ELEMENTS[e].name}`;
  STAT_LABEL[`res_${e}`] = `Защита: ${ELEMENTS[e].name}`;
}

/** Human readable "+20% Атака" for a modifier stat entry. */
export function formatStat(key: StatKey | string, value: number): string {
  const label = STAT_LABEL[key] ?? key;
  const sign = value >= 0 ? '+' : '−';
  const abs = Math.abs(value);
  if (key === 'projCount' || key === 'bounce' || key === 'pierce') return `${sign}${abs} ${label.toLowerCase()}`;
  if (key === 'regen') return `${sign}${(abs * 100).toFixed(1)}% HP/с`;
  if (key === 'critDmg') return `${sign}${Math.round(abs * 100)}% ${label.toLowerCase()}`;
  return `${sign}${Math.round(abs * 100)}% ${label.toLowerCase()}`;
}

/** Run-level (out of battle) stat keys, read by the roguelike layer. */
export type RunStatKey = 'goldGain' | 'xpGain' | 'shopDiscount' | 'luck' | 'potionPower' | 'restHeal' | 'eventLuck';
