import { Rng } from '../core/rng';
import { clamp } from '../core/math';
import { EVENTS, type EventApi, type GameEvent } from '../data/events';
import { getMod } from '../data/modifiers';
import { learnableMoves } from '../data/moves';
import { evolveForLevel, getSpecies } from '../data/species';
import {
  addEffect, addItem, addLog, addMoney, addXp, changeBond, defaultMoves, enemyBaseLevel, hasTrait, rollItem, runStat,
  type LevelResult,
} from './run';
import type { RunState } from './types';

export interface EventOutcome {
  text: string;
  changes: string[];
  fight: { line: string; count: number } | null;
  level: LevelResult | null;
}

export function pickEvent(run: RunState): GameEvent {
  const r = new Rng(run.rng);
  const pool = EVENTS.filter((e) => (e.cond ? e.cond(run) : true) && (e.repeatable || !run.seenEvents.includes(e.id)));
  const ev = r.weighted(pool.length ? pool : EVENTS.filter((e) => e.id === 'letter'), (e) => (e.weight ?? 1) * (e.repeatable ? 0.4 : 1));
  run.rng = r.state;
  return ev;
}

export function makeApi(run: RunState): { api: EventApi; out: EventOutcome } {
  const r = new Rng(run.rng);
  const out: EventOutcome = { text: '', changes: [], fight: null, level: null };
  const luck = runStat(run, 'eventLuck') + runStat(run, 'luck') * 0.5;
  const api: EventApi = {
    run, r,
    T: run.trainer.name,
    C: run.creature.nickname,
    g: (m, f) => (run.trainer.fem ? f : m),
    money(n) {
      const got = addMoney(run, n);
      out.changes.push(`${got >= 0 ? '+' : '−'}${Math.abs(got)} 🪙`);
    },
    heal(f) {
      run.creature.hpFrac = clamp(run.creature.hpFrac + f, 0, 1);
      out.changes.push(`+${Math.round(f * 100)}% ❤️`);
    },
    hurt(f) {
      run.creature.hpFrac = clamp(run.creature.hpFrac - f, 0.05, 1);
      out.changes.push(`−${Math.round(f * 100)}% ❤️`);
    },
    xp(n) {
      const res = addXp(run, n);
      out.changes.push(`+${n} опыта`);
      if (res.levels) out.level = res;
    },
    item(min = 'common') {
      const it = rollItem(r, run, min);
      addItem(run, it.id);
      out.changes.push(`${it.icon} ${it.name}`);
    },
    itemId(id) {
      addItem(run, id);
      const d = getMod(id);
      out.changes.push(`${d.icon} ${d.name}`);
    },
    effect(id, fights) {
      addEffect(run, id, fights);
      const d = getMod(id);
      out.changes.push(`${d.icon} ${d.name} (${fights})`);
    },
    bond(n) {
      changeBond(run, n);
      if (n) out.changes.push(`${n > 0 ? '+' : '−'}${Math.abs(n)} 💞`);
    },
    days(n) {
      run.day += n;
      out.changes.push(`+${n} дн.`);
    },
    potion(n, kind = 'potions') {
      run.trainer[kind] = Math.max(0, run.trainer[kind] + n);
      const label = kind === 'potions' ? 'зелье' : kind === 'superPotions' ? 'суперзелье' : 'тоник';
      out.changes.push(`${n > 0 ? '+' : '−'}${Math.abs(n)} ${label}`);
    },
    ally(line, fights) {
      const lvl = Math.max(3, enemyBaseLevel(run) - 1);
      const sp = getSpecies(evolveForLevel(line, lvl));
      run.allies.push({ speciesId: sp.id, level: lvl, moves: defaultMoves(sp, lvl), mods: [], fights, nickname: sp.name });
      out.changes.push(`🤝 ${sp.name} (${fights} боя)`);
    },
    weather(id) {
      run.forcedWeather = id;
    },
    fight(line, count) {
      out.fight = { line, count };
    },
    learnMove() {
      const sp = getSpecies(run.creature.speciesId);
      const known = new Set(run.creature.moves);
      const pool = learnableMoves(sp.elements, 'skill').filter((m) => !known.has(m.id));
      if (!pool.length) return;
      const mv = r.pick(pool);
      const slot = [1, 2].find((i) => !run.creature.moves[i]) ?? (r.chance(0.5) ? 1 : 2);
      run.creature.moves[slot] = mv.id;
      addLog(run, '📖', `Выучен приём «${mv.name}».`);
      out.changes.push(`📖 ${mv.name}`);
    },
    addTrait(id) {
      const d = getMod(id);
      if (d.category === 'trainer') {
        if (run.trainer.traits.length >= 3) run.trainer.traits.shift();
        run.trainer.traits.push(id);
        out.changes.push(`Тренер: ${d.icon} ${d.name}`);
      } else {
        if (!run.creature.traits.includes(id)) run.creature.traits.push(id);
        out.changes.push(`${d.icon} ${d.name}`);
      }
      addLog(run, d.icon, `Новая черта: «${d.name}».`);
    },
    lucky(p) {
      return r.chance(clamp(p + luck, 0.05, 0.95));
    },
    has(t) {
      return hasTrait(run, t);
    },
  };
  return { api, out };
}

export function resolveChoice(run: RunState, ev: GameEvent, choiceIdx: number): EventOutcome {
  const { api, out } = makeApi(run);
  const ch = ev.choices[choiceIdx];
  out.text = ch.act(api);
  run.rng = api.r.state;
  if (!run.seenEvents.includes(ev.id)) run.seenEvents.push(ev.id);
  run.stats.events++;
  addLog(run, ev.icon, `${ev.title}: ${ch.label}.`);
  return out;
}
