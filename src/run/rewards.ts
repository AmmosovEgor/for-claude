import { clamp } from '../core/math';
import type { WorldState } from '../sim/types';
import { PLAYER_SLOT, type EncounterInfo } from './encounters';
import { addItem, addLog, addMoney, addXp, changeBond, gt, rngOf, rollItem, runStat, tickEffects, type LevelResult } from './run';
import type { RunState } from './types';

export interface BattleSummary {
  won: boolean;
  xp: number;
  money: number;
  kills: number;
  damage: number;
  loot: string[];
  level: LevelResult | null;
}

/** Apply the outcome of a finished battle to the run (shared by the game UI and headless tests). */
export function applyBattleResult(run: RunState, info: EncounterInfo, s: WorldState): BattleSummary {
  const won = s.winnerTeam === 0;
  const me = s.creatures.filter((c) => c.slotId === PLAYER_SLOT).pop();
  const mySlot = s.slots.find((x) => x.id === PLAYER_SLOT);
  run.stats.fights++;
  const damage = Math.round(me?.damageDealt ?? 0);
  run.stats.damage += damage;
  if (me) run.creature.hpFrac = me.alive ? clamp(me.hp / me.maxHp, 0.05, 1) : 0.05;
  if (mySlot?.trainer) {
    run.trainer.potions = mySlot.trainer.potions;
    run.trainer.superPotions = mySlot.trainer.superPotions;
    run.trainer.tonics = mySlot.trainer.tonics;
    if (mySlot.trainer.lastStandUsed) {
      changeBond(run, -15);
      addLog(run, '💞', `${run.trainer.name} ${gt(run, 'спас', 'спасла')} ${run.creature.nickname} в последний момент. Это отняло много сил.`);
    }
  }
  tickEffects(run);
  const summary: BattleSummary = { won, xp: 0, money: 0, kills: 0, damage, loot: [], level: null };
  if (!won) return summary;

  const kindMult = { wild: 1, trainer: 1.3, rival: 1.5, arena: 1.5, champion: 2, pvp: 1 }[info.kind];
  const victims = s.kills.filter((k) => k.victimTeam !== 0);
  let xp = 0;
  for (const k of victims) xp += k.victimLevel * 8 * (k.boss ? 1.8 : 1) * kindMult;
  summary.xp = Math.round(Math.round(xp) * (1 + runStat(run, 'xpGain')));
  summary.kills = victims.length;
  run.stats.wins++;
  run.stats.kills += victims.length;
  const leg = run.leg.index;
  let money = 0;
  if (info.kind === 'wild') money = victims.length * (10 + leg * 3);
  else if (info.kind === 'trainer') money = 35 + leg * 12;
  else if (info.kind === 'rival') money = 60 + leg * 15;
  else if (info.kind === 'arena') money = info.round === 0 ? 40 + leg * 10 : 0;
  summary.money = addMoney(run, money);
  const dropChance = { wild: 0.14, trainer: 0.25, rival: 0.7, arena: 0, champion: 0, pvp: 0 }[info.kind] + runStat(run, 'luck') * 0.3;
  rngOf(run, (r) => {
    if (r.chance(dropChance)) {
      const it = rollItem(r, run, info.kind === 'rival' ? 'rare' : 'common');
      addItem(run, it.id);
      summary.loot.push(it.id);
    }
  });
  if (info.kind === 'rival') {
    run.rival.wins++;
    changeBond(run, 5);
    addLog(run, '😏', `Победа над соперником ${info.opponentName}!`);
  } else changeBond(run, 2);
  run.creature.hpFrac = clamp(run.creature.hpFrac + 0.2 + runStat(run, 'restHeal') * 0.5, 0, 1);
  const lv = addXp(run, Math.round(xp));
  summary.level = lv.levels ? lv : null;
  return summary;
}
