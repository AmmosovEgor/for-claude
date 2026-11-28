/**
 * Deterministic real-time battle simulation.
 *
 * - Fixed timestep (DT). Same config + same inputs => same result on every peer.
 * - All state lives in `this.state` (plain JSON, see types.ts). `serialize()`
 *   / `World.fromSnapshot()` round-trip it exactly, which is what a future
 *   server-authoritative or rollback netcode needs.
 * - The world never reads the keyboard or calls Math.random(): inputs come in
 *   through `step(inputs)` keyed by slot id, randomness from `this.rng`.
 * - Trainers are part of the simulation (they are always bots, even online).
 */
import { Rng } from '../core/rng';
import { angleDiff, clamp, dist, len, lerp, norm, pointSegDist, TAU } from '../core/math';
import type { Element } from '../data/elements';
import { typeMultiplier } from '../data/elements';
import { getMove, type MoveDef, type StatusSpec } from '../data/moves';
import { MODIFIERS, type HitInfo, type ModifierDef } from '../data/modifiers';
import '../data/biomes';
import { computeBaseStats, getSpecies } from '../data/species';
import { STAT_DEFAULTS, STAT_MODE } from '../data/stats';
import { DEFAULT_ARENA, generateArena, teamAnchor } from './arena';
import {
  BTN, EMPTY_INPUT, SLOT_BUTTONS,
  type CreatureBuild, type CreatureState, type InputCommand, type MatchConfig, type ModInstance,
  type SimEvent, type SlotState, type Stats, type WorldState, type ZoneState,
} from './types';

export const TICK_RATE = 60;
export const DT = 1 / TICK_RATE;
export const INTRO_TIME = 2.2;
export const MAX_FIGHT_TIME = 240;

const DASH_SPEED = 1050;
const DASH_TIME = 0.16;
const DASH_CD = 1.15;

export interface DamageOpts {
  power: number;
  element: Element;
  kind: 'direct' | 'dot' | 'env';
  moveId?: string;
  melee?: boolean;
  basic?: boolean;
  canCrit?: boolean;
  knock?: number;
  kx?: number;
  ky?: number;
  status?: StatusSpec | null;
  /** power is a fraction of target max HP (environment hazards) */
  percent?: boolean;
  /** use power as the final amount (thorns etc.) */
  raw?: boolean;
  drain?: number;
  stun?: number;
  noHooks?: boolean;
}

export const isActive = (c: CreatureState | undefined | null): c is CreatureState => !!c && c.alive && c.spawnDelay <= 0;

const CHEERS = ['Давай, {n}!', 'Ты сможешь!', 'Покажи им!', 'Вперёд, {n}!', 'Я верю в тебя!', 'Жми!', 'Не сдавайся!'];
const POTION_LINES = ['Держи зелье!', 'Лови!', 'Подлечись!', 'Аккуратнее!'];
const WARN_LINES = ['Уворачивайся!', 'Осторожно!', 'Сверху!', 'Отходи!'];

export class World {
  state: WorldState;
  rng: Rng;
  private events: SimEvent[] = [];

  constructor(state: WorldState) {
    this.state = state;
    this.rng = new Rng(state.rng);
  }

  // ------------------------------------------------------------------
  // Creation & serialization
  // ------------------------------------------------------------------
  static create(config: MatchConfig): World {
    const rng = new Rng(config.seed);
    const arena = generateArena(config.env.biome, rng, config.arenaSize ?? DEFAULT_ARENA);
    const globalIds = [
      config.env.weather,
      `tod_${config.env.timeOfDay}`,
      `season_${config.env.season}`,
      `b_${config.env.biome}`,
      ...config.env.rules,
      ...(config.env.extraGlobal ?? []),
    ].filter((id) => MODIFIERS[id]);

    const slots: SlotState[] = config.slots.map((sc) => ({
      id: sc.id,
      team: sc.team,
      name: sc.name,
      controller: sc.controller,
      skill: sc.skill,
      trainer: sc.trainer
        ? {
            name: sc.trainer.name, look: sc.trainer.look, traits: sc.trainer.traits.slice(), bond: sc.trainer.bond,
            potions: sc.trainer.potions, superPotions: sc.trainer.superPotions, tonics: sc.trainer.tonics,
            potionPower: sc.trainer.potionPower, potionCd: 2, cheerCd: 4, warnCd: 0, shout: null, shoutTime: 0,
            x: arena.w / 2, y: sc.team === 0 ? arena.h + 46 : -46, lastStandUsed: false, potionsUsed: 0, title: sc.trainer.title,
          }
        : null,
      roster: sc.roster.map((b) => ({ ...b, moves: b.moves.slice(), mods: b.mods.map((m) => ({ ...m })) })),
      nextIndex: 0,
      active: null,
      sendOutTimer: sc.roster[0]?.spawnDelay ?? 0,
      defeated: sc.roster.length === 0,
    }));

    const state: WorldState = {
      tick: 0, time: 0, rng: rng.state, nextId: 1, kind: config.kind, title: config.title ?? '',
      arena, env: { ...config.env, rules: config.env.rules.slice() },
      globalMods: globalIds.map((id) => ({ id, stacks: 1, time: -1 })),
      slots, creatures: [], projectiles: [], zones: [],
      phase: 'intro', phaseTime: 0, winnerTeam: null, timers: {}, vars: {}, kills: [],
    };
    const w = new World(state);
    // Creatures without spawn delay appear immediately (visible during intro).
    for (const slot of state.slots) {
      if (!slot.defeated && slot.sendOutTimer <= 0) w.sendOut(slot);
    }
    w.state.rng = w.rng.state;
    return w;
  }

  serialize(): string {
    this.state.rng = this.rng.state;
    return JSON.stringify(this.state);
  }

  static fromSnapshot(snap: string | WorldState): World {
    const state: WorldState = typeof snap === 'string' ? JSON.parse(snap) : structuredClone(snap);
    return new World(state);
  }

  drainEvents(): SimEvent[] {
    const e = this.events;
    this.events = [];
    return e;
  }

  emit(ev: SimEvent) {
    this.events.push(ev);
  }

  // ------------------------------------------------------------------
  // Queries
  // ------------------------------------------------------------------
  byId(id: number): CreatureState | undefined {
    const cs = this.state.creatures;
    for (let i = 0; i < cs.length; i++) if (cs[i].id === id) return cs[i];
    return undefined;
  }

  slot(id: string): SlotState | undefined {
    return this.state.slots.find((s) => s.id === id);
  }

  activeOf(slotId: string): CreatureState | undefined {
    const s = this.slot(slotId);
    return s && s.active !== null ? this.byId(s.active) : undefined;
  }

  living(): CreatureState[] {
    return this.state.creatures.filter(isActive);
  }

  enemiesOf(c: { team: number }): CreatureState[] {
    return this.state.creatures.filter((e) => isActive(e) && e.team !== c.team);
  }

  alliesOf(c: CreatureState): CreatureState[] {
    return this.state.creatures.filter((e) => isActive(e) && e.team === c.team && e.id !== c.id);
  }

  nearestEnemy(c: CreatureState, range = Infinity, excludeId = -1): CreatureState | null {
    let best: CreatureState | null = null;
    let bd = range;
    for (const e of this.state.creatures) {
      if (!isActive(e) || e.team === c.team || e.id === excludeId) continue;
      const d = dist(c.x, c.y, e.x, e.y);
      if (d < bd) {
        bd = d;
        best = e;
      }
    }
    return best;
  }

  elementsOf(c: CreatureState): Element[] {
    return getSpecies(c.speciesId).elements;
  }

  hasMod(c: CreatureState, id: string): boolean {
    return c.mods.some((m) => m.id === id);
  }

  randomOpenPoint(margin = 40) {
    const a = this.state.arena;
    for (let i = 0; i < 25; i++) {
      const x = this.rng.range(margin, a.w - margin);
      const y = this.rng.range(margin, a.h - margin);
      if (!a.obstacles.some((o) => o.solid && dist(o.x, o.y, x, y) < o.r + margin)) return { x, y };
    }
    return { x: a.w / 2, y: a.h / 2 };
  }

  // ------------------------------------------------------------------
  // Creature lifecycle
  // ------------------------------------------------------------------
  private spawnCreature(slot: SlotState, build: CreatureBuild, rosterIndex: number, x: number, y: number): CreatureState {
    const sp = getSpecies(build.speciesId);
    const mods: ModInstance[] = build.mods.map((m) => ({ id: m.id, stacks: m.stacks, time: -1 }));
    if (slot.trainer) {
      for (const t of slot.trainer.traits) {
        const d = MODIFIERS[t];
        if (d && (d.stats || d.hooks)) mods.push({ id: t, stacks: 1, time: -1 });
      }
    }
    const moves = [0, 1, 2, 3].map((i) => ({ id: build.moves[i] ?? null, cd: i === 0 ? 0 : 0.6 }));
    const c: CreatureState = {
      id: this.state.nextId++, slotId: slot.id, team: slot.team, rosterIndex, speciesId: sp.id,
      name: build.nickname ?? sp.name, level: build.level, x, y, vx: 0, vy: 0,
      facing: slot.team === 0 ? -Math.PI / 2 : Math.PI / 2, aimX: x, aimY: slot.team === 0 ? y - 100 : y + 100,
      radius: sp.radius, hp: 1, maxHp: 1, shield: 0, stats: {}, moves,
      dashCd: 0, dashTime: 0, dashDx: 0, dashDy: 0, dashSpeed: 0, dashStrike: null,
      invuln: 0.5, stun: 0, root: 0, cast: null, mods, alive: true, deathTime: 0, spawnDelay: 0,
      hitFlash: 0, lastHitBy: -1, kills: 0, attackCount: 0, boss: !!build.boss, moving: false, age: 0, damageDealt: 0, recoil: 0,
    };
    this.recomputeStats(c, true);
    c.hp = Math.max(1, Math.round(c.maxHp * clamp(build.hpFrac ?? 1, 0.01, 1)));
    this.state.creatures.push(c);
    slot.active = c.id;
    this.emit({ t: 'spawn', target: c.id, x, y });
    return c;
  }

  private sendOut(slot: SlotState) {
    if (slot.nextIndex >= slot.roster.length) {
      slot.defeated = true;
      return;
    }
    const build = slot.roster[slot.nextIndex];
    const a = this.state.arena;
    let pos: { x: number; y: number };
    const sameTeam = this.state.slots.filter((s) => s.team === slot.team);
    const idx = sameTeam.indexOf(slot);
    if (build.spawnDelay && build.spawnDelay > 0) {
      // Reinforcements burst out somewhere in their half.
      pos = this.randomOpenPoint(60);
      pos.y = slot.team === 0 ? clamp(pos.y, a.h * 0.55, a.h - 60) : clamp(pos.y, 60, a.h * 0.45);
    } else {
      const anchor = teamAnchor(a, slot.team);
      const off = (idx - (sameTeam.length - 1) / 2) * 130;
      pos = { x: anchor.x + off, y: anchor.y };
    }
    const c = this.spawnCreature(slot, build, slot.nextIndex, pos.x, pos.y);
    slot.nextIndex++;
    if (slot.trainer && this.state.phase !== 'intro') this.shout(slot, `Вперёд, ${c.name}!`);
  }

  recomputeStats(c: CreatureState, initial = false) {
    const sp = getSpecies(c.speciesId);
    const base = computeBaseStats(sp, c.level);
    const sums: Record<string, number> = {};
    const addDef = (d: ModifierDef | undefined, stacks: number) => {
      if (!d?.stats) return;
      for (const k in d.stats) sums[k] = (sums[k] ?? 0) + d.stats[k] * stacks;
    };
    for (const m of c.mods) addDef(MODIFIERS[m.id], m.stacks);
    for (const m of this.state.globalMods) addDef(MODIFIERS[m.id], m.stacks);

    const st: Stats = {};
    st.maxHp = Math.round(base.maxHp * Math.max(0.2, 1 + (sums.maxHp ?? 0)));
    st.atk = base.atk * Math.max(0.1, 1 + (sums.atk ?? 0));
    st.def = base.def * Math.max(0.1, 1 + (sums.def ?? 0));
    st.spd = base.spd * Math.max(0.2, 1 + (sums.spd ?? 0));
    for (const k in STAT_DEFAULTS) {
      const d = STAT_DEFAULTS[k];
      const v = sums[k] ?? 0;
      st[k] = STAT_MODE[k] === 'mult' ? d * Math.max(0, 1 + v) : d + v;
    }
    st.cdr = clamp(st.cdr, -0.5, 0.6);
    st.crit = clamp(st.crit, 0, 1);
    st.dmgTaken = Math.max(0.2, st.dmgTaken);
    st.knockResist = clamp(st.knockResist, 0, 1);
    st.attackSpeed = Math.max(0.3, st.attackSpeed);
    c.stats = st;
    if (initial) {
      c.maxHp = st.maxHp;
    } else if (st.maxHp !== c.maxHp) {
      c.hp = Math.max(1, c.hp * (st.maxHp / c.maxHp));
      c.maxHp = st.maxHp;
    }
  }

  // ------------------------------------------------------------------
  // Modifiers & statuses
  // ------------------------------------------------------------------
  addMod(c: CreatureState, id: string, time: number, stacks = 1, src = -1, data?: number) {
    const def = MODIFIERS[id];
    if (!def) return;
    const max = def.maxStacks ?? 1;
    const ex = c.mods.find((m) => m.id === id);
    if (ex) {
      ex.stacks = Math.min(max, ex.stacks + (max > 1 ? stacks : 0));
      if (ex.time !== -1) ex.time = Math.max(ex.time, time);
      if (src >= 0) ex.src = src;
      if (data !== undefined) ex.data = data;
    } else {
      c.mods.push({ id, stacks: Math.min(max, stacks), time, src, data });
    }
  }

  /** Interrupt a wind-up; the move gets a short cooldown instead of the full one. */
  cancelCast(c: CreatureState) {
    if (!c.cast) return;
    const ms = c.moves[c.cast.slot];
    if (ms && ms.cd > 100) ms.cd = 0.6;
    c.cast = null;
  }

  removeMod(c: CreatureState, id: string) {
    c.mods = c.mods.filter((m) => m.id !== id);
  }

  applyStatus(target: CreatureState, id: string, dur: number, stacks = 1, srcId = -1) {
    if (!isActive(target)) return;
    const els = this.elementsOf(target);
    const src = srcId >= 0 ? this.byId(srcId) : undefined;
    const power = src?.stats.statusPower ?? 1;
    const bossK = target.boss ? 0.6 : 1;
    if (id === 'burn' && els.includes('fire')) return;
    if (id === 'wet' && els.includes('water')) return;
    if ((id === 'chill' || id === 'frozen') && els.includes('frost')) return;
    if (id === 'shock' && els.includes('spark')) return;
    if (id === 'root' && els.includes('gale')) dur *= 0.5;

    switch (id) {
      case 'burn':
        if (this.hasMod(target, 'wet')) {
          this.removeMod(target, 'wet');
          this.emit({ t: 'reaction', target: target.id, text: 'Пар!', x: target.x, y: target.y });
          return;
        }
        this.addMod(target, 'burn', dur, stacks, srcId, 0.02 * power);
        break;
      case 'chill': {
        let add = stacks;
        if (this.hasMod(target, 'wet')) {
          add += 1;
          this.removeMod(target, 'wet');
          this.emit({ t: 'reaction', target: target.id, text: 'Обледенение!', x: target.x, y: target.y });
        }
        if (this.hasMod(target, 'frozen')) return;
        this.addMod(target, 'chill', dur, add, srcId);
        const ch = target.mods.find((m) => m.id === 'chill');
        if (ch && ch.stacks >= 4) {
          this.removeMod(target, 'chill');
          const fd = 1.3 * bossK;
          this.addMod(target, 'frozen', fd, 1, srcId);
          target.stun = Math.max(target.stun, fd);
          this.cancelCast(target);
          this.emit({ t: 'reaction', target: target.id, text: 'Заморожен!', x: target.x, y: target.y });
        }
        break;
      }
      case 'shock':
      case 'stun': {
        if (target.stun > 0) return;
        const d = dur * bossK;
        target.stun = d;
        this.cancelCast(target);
        this.addMod(target, id, d, 1, srcId);
        break;
      }
      case 'root': {
        const d = dur * bossK;
        target.root = Math.max(target.root, d);
        this.addMod(target, 'root', d, 1, srcId);
        break;
      }
      default:
        this.addMod(target, id, dur * (id === 'curse' || id === 'wet' ? 1 : power), stacks, srcId);
    }
    this.emit({ t: 'status', target: target.id, status: id });
  }

  heal(c: CreatureState, amount: number, silent = false) {
    if (!c.alive) return 0;
    const a = Math.max(0, amount * (c.stats.heal ?? 1));
    const before = c.hp;
    c.hp = Math.min(c.maxHp, c.hp + a);
    const real = c.hp - before;
    if (!silent && real >= 1) this.emit({ t: 'heal', target: c.id, amount: real, x: c.x, y: c.y });
    return real;
  }

  /** Damage over time: no crits, no hooks, still respects resistances & kill credit. */
  dot(target: CreatureState, srcId: number, amount: number, element: Element) {
    if (!isActive(target) || amount <= 0) return;
    const src = srcId >= 0 ? this.byId(srcId) ?? null : null;
    this.dealDamage(src, target, { power: amount, element, kind: 'dot', raw: true, noHooks: true });
  }

  // ------------------------------------------------------------------
  // Damage pipeline
  // ------------------------------------------------------------------
  dealDamage(src: CreatureState | null, target: CreatureState, o: DamageOpts): number {
    if (!isActive(target)) return 0;
    if (target.invuln > 0 && o.kind !== 'dot') return 0;
    const els = this.elementsOf(target);
    let amount: number;
    let eff = 1;
    let crit = false;

    if (o.raw) {
      amount = o.power;
    } else if (o.percent) {
      amount = target.maxHp * o.power;
    } else if (src) {
      const ratio = clamp(src.stats.atk / Math.max(1, target.stats.def), 0.35, 3);
      const levelScale = 0.8 + src.level * 0.02;
      amount = o.power * ratio * levelScale;
    } else {
      amount = o.power;
    }

    if (src && !o.raw) {
      eff = typeMultiplier(o.element, els);
      const stab = this.elementsOf(src).includes(o.element) ? 1.2 : 1;
      amount *= eff * stab;
      if (o.element !== 'neutral') amount *= src.stats[`elem_${o.element}`] ?? 1;
      amount *= src.stats.dmgDealt ?? 1;
      if (o.kind === 'direct' && o.canCrit !== false && this.rng.chance(src.stats.crit ?? 0)) {
        crit = true;
        amount *= src.stats.critDmg ?? 1.6;
      }
    }
    if (o.element !== 'neutral') amount *= Math.max(0, 1 - (target.stats[`res_${o.element}`] ?? 0));
    amount *= target.stats.dmgTaken ?? 1;

    // Elemental reactions
    if (o.kind === 'direct') {
      if (o.element === 'spark' && this.hasMod(target, 'wet')) {
        amount *= 1.4;
        this.removeMod(target, 'wet');
        this.emit({ t: 'reaction', target: target.id, text: 'Электрошок!', x: target.x, y: target.y });
      } else if (o.element === 'fire' && this.hasMod(target, 'wet')) {
        amount *= 0.8;
        this.removeMod(target, 'wet');
        this.emit({ t: 'reaction', target: target.id, text: 'Пар!', x: target.x, y: target.y });
      } else if ((o.element === 'fire' || o.element === 'stone') && this.hasMod(target, 'frozen')) {
        amount *= 1.5;
        this.removeMod(target, 'frozen');
        target.stun = 0;
        this.emit({ t: 'reaction', target: target.id, text: 'Раскол!', x: target.x, y: target.y });
      }
      if (o.element === 'frost' && this.hasMod(target, 'burn')) {
        this.removeMod(target, 'burn');
      }
      amount *= this.rng.range(0.92, 1.08);
    }

    const hit: HitInfo = { amount, element: o.element, kind: o.kind, moveId: o.moveId, melee: o.melee, basic: o.basic, crit };
    if (!o.noHooks) {
      if (src) {
        for (const m of src.mods.slice()) MODIFIERS[m.id]?.hooks?.outgoing?.(this, src, target, hit, m);
        for (const m of this.state.globalMods) MODIFIERS[m.id]?.hooks?.outgoing?.(this, src, target, hit, m);
      }
      for (const m of target.mods.slice()) MODIFIERS[m.id]?.hooks?.incoming?.(this, target, src, hit, m);
    }
    amount = Math.max(0, hit.amount);
    if (amount <= 0 && hit.amount <= 0 && !o.knock) return 0;

    // Shield absorbs first
    if (target.shield > 0 && amount > 0) {
      const absorbed = Math.min(target.shield, amount);
      target.shield -= absorbed;
      amount -= absorbed;
    }
    target.hp -= amount;
    if (o.kind !== 'dot') target.hitFlash = 0.12;
    if (src) {
      target.lastHitBy = src.id;
      src.damageDealt += amount;
    }
    if (amount > 0.5) {
      this.emit({ t: 'damage', target: target.id, amount, crit, eff, element: o.element, x: target.x, y: target.y - target.radius, dot: o.kind === 'dot' });
    }

    if (src && src.alive && o.kind === 'direct') {
      const ls = (src.stats.lifesteal ?? 0) + (o.drain ?? 0);
      if (ls > 0) this.heal(src, amount * ls, amount * ls < 3);
      if (o.melee && (target.stats.thorns ?? 0) > 0 && !o.noHooks) {
        this.dealDamage(target, src, { power: amount * target.stats.thorns, element: o.element, kind: 'env', raw: true, noHooks: true });
      }
    }

    if (o.status && target.alive && this.rng.chance(o.status.chance * (src?.stats.statusChance ?? 1))) {
      this.applyStatus(target, o.status.id, o.status.dur, o.status.stacks ?? 1, src?.id ?? -1);
    }
    if (o.stun && target.alive) this.applyStatus(target, 'stun', o.stun, 1, src?.id ?? -1);

    if (o.knock && target.alive) {
      let kx = o.kx;
      let ky = o.ky;
      if (kx === undefined || ky === undefined) {
        const n = src ? norm(target.x - src.x, target.y - src.y) : { x: 0, y: 0 };
        kx = n.x;
        ky = n.y;
      }
      const k = o.knock * (src?.stats.knockback ?? 1) * (1 - (target.stats.knockResist ?? 0)) * (target.boss ? 0.6 : 1);
      target.vx += kx * k;
      target.vy += ky * k;
    }

    if (!o.noHooks) {
      if (src) for (const m of src.mods.slice()) MODIFIERS[m.id]?.hooks?.onHit?.(this, src, target, hit, m);
    }
    if (o.kind !== 'dot') {
      for (const m of target.mods.slice()) MODIFIERS[m.id]?.hooks?.onDamaged?.(this, target, src, hit, m);
    }

    if (target.hp <= 0) this.kill(target, src ?? (target.lastHitBy >= 0 ? this.byId(target.lastHitBy) ?? null : null));
    return amount;
  }

  private kill(target: CreatureState, src: CreatureState | null) {
    const slot = this.slot(target.slotId);
    const tr = slot?.trainer;
    if (tr && !tr.lastStandUsed && tr.bond >= 70) {
      tr.lastStandUsed = true;
      target.hp = 1;
      target.invuln = 1.5;
      this.shout(slot!, `${target.name}, держись!!!`);
      this.emit({ t: 'laststand', target: target.id });
      return;
    }
    target.alive = false;
    target.hp = 0;
    target.deathTime = this.state.time;
    this.cancelCast(target);
    target.dashTime = 0;
    this.emit({ t: 'faint', target: target.id, x: target.x, y: target.y, team: target.team });
    this.state.kills.push({
      killerSlot: src?.slotId ?? null, killerTeam: src?.team ?? -1, victimSlot: target.slotId,
      victimSpecies: target.speciesId, victimLevel: target.level, victimTeam: target.team, boss: target.boss,
    });
    if (src && src.team !== target.team) {
      src.kills++;
      for (const m of src.mods.slice()) MODIFIERS[m.id]?.hooks?.onKill?.(this, src, target, m);
    }
    if (slot) {
      slot.active = null;
      const next = slot.roster[slot.nextIndex];
      slot.sendOutTimer = next ? Math.max(1.6, next.spawnDelay ?? 0) : 0;
      if (!next) slot.defeated = true;
      if (slot.trainer && next) this.shout(slot, `${target.name}, возвращайся!`);
    }
  }

  // ------------------------------------------------------------------
  // Environment helpers (used by weather / biome / rule hooks)
  // ------------------------------------------------------------------
  everyTimer(name: string, interval: number, dt: number, fn: () => void, immediate = false) {
    const t = this.state.timers;
    if (t[name] === undefined) t[name] = immediate ? 0 : interval * this.rng.range(0.5, 1);
    t[name] -= dt;
    if (t[name] <= 0) {
      t[name] += interval * this.rng.range(0.8, 1.2);
      fn();
    }
  }

  private pushZone(z: Omit<ZoneState, 'id'>) {
    const zone = { ...z, id: this.state.nextId++ } as ZoneState;
    this.state.zones.push(zone);
    return zone;
  }

  envTelegraph(x: number, y: number, r: number, delay: number, o: { element: Element; power: number; visual: string; status?: { id: string; chance: number; dur: number }; stun?: number; knock?: number }) {
    this.pushZone({
      ownerId: -1, team: -1, kind: 'telegraph', moveId: '', element: o.element, x, y, r, time: delay, total: delay,
      tick: 0, tickTimer: 0, power: o.power, percent: true,
      status: o.status ? { id: o.status.id, chance: o.status.chance, duration: o.status.dur, stacks: 1 } : null,
      slow: 0, heal: 0, knock: o.knock ?? 0, stun: o.stun ?? 0, visual: o.visual,
    });
  }

  envField(x: number, y: number, r: number, dur: number, o: { element: Element; power: number; visual: string; status?: { id: string; chance: number; dur: number }; slow?: number }) {
    this.pushZone({
      ownerId: -1, team: -1, kind: 'field', moveId: '', element: o.element, x, y, r, time: dur, total: dur,
      tick: 0.5, tickTimer: 0.5, power: o.power, percent: true,
      status: o.status ? { id: o.status.id, chance: o.status.chance, duration: o.status.dur, stacks: 1 } : null,
      slow: o.slow ?? 0, heal: 0, knock: 0, stun: 0, visual: o.visual,
    });
  }

  spawnPickup(x: number, y: number, visual: string, healFrac: number) {
    this.pushZone({
      ownerId: -1, team: -1, kind: 'pickup', moveId: '', element: 'flora', x, y, r: 22, time: 10, total: 10,
      tick: 0, tickTimer: 0, power: 0, percent: true, status: null, slow: 0, heal: healFrac, knock: 0, stun: 0, visual,
    });
  }

  shout(slot: SlotState, text: string) {
    if (!slot.trainer) return;
    slot.trainer.shout = text;
    slot.trainer.shoutTime = 2.2;
    this.emit({ t: 'shout', slot: slot.id, text });
  }

  // ------------------------------------------------------------------
  // Main step
  // ------------------------------------------------------------------
  step(inputs: Record<string, InputCommand>) {
    const s = this.state;
    const dt = DT;
    s.tick++;
    s.phaseTime += dt;

    if (s.phase === 'intro') {
      for (const slot of s.slots) this.updateTrainerPosition(slot, dt);
      for (const c of s.creatures) if (c.alive) { c.age += dt; this.recomputeStats(c); }
      if (s.phaseTime >= INTRO_TIME) {
        s.phase = 'fight';
        s.phaseTime = 0;
      }
      s.rng = this.rng.state;
      return;
    }

    if (s.phase === 'fight') {
      s.time += dt;
      for (const m of s.globalMods) MODIFIERS[m.id]?.hooks?.onWorld?.(this, dt, m);
      for (const slot of s.slots) this.updateSlot(slot, dt);
    }

    for (const c of s.creatures) {
      if (!c.alive) continue;
      const input = s.phase === 'fight' ? inputs[c.slotId] ?? EMPTY_INPUT : EMPTY_INPUT;
      this.updateCreature(c, input, dt);
    }
    this.updateProjectiles(dt);
    this.updateZones(dt);

    if (s.phase === 'fight') this.checkOver();
    s.rng = this.rng.state;
  }

  private checkOver() {
    const s = this.state;
    const teams = [...new Set(s.slots.map((x) => x.team))];
    const alive = teams.filter((t) => s.slots.some((x) => x.team === t && !x.defeated));
    let winner: number | null | undefined;
    if (alive.length <= 1) winner = alive[0] ?? null;
    else if (s.time >= MAX_FIGHT_TIME) {
      // Time out: team with the larger remaining HP fraction wins.
      let best = -1;
      let bestV = -1;
      for (const t of alive) {
        let v = 0;
        for (const c of s.creatures) if (c.team === t && c.alive) v += c.hp / c.maxHp;
        for (const sl of s.slots) if (sl.team === t) v += sl.roster.length - sl.nextIndex;
        if (v > bestV) { bestV = v; best = t; }
      }
      winner = best;
    }
    if (winner !== undefined) {
      s.phase = 'over';
      s.phaseTime = 0;
      s.winnerTeam = winner;
      this.emit({ t: 'over', winnerTeam: winner });
    }
  }

  // ------------------------------------------------------------------
  // Slots & trainer AI (trainers are always simulated bots)
  // ------------------------------------------------------------------
  private updateTrainerPosition(slot: SlotState, dt: number) {
    const tr = slot.trainer;
    if (!tr) return;
    const a = this.state.arena;
    const c = slot.active !== null ? this.byId(slot.active) : undefined;
    const tx = clamp(c ? c.x : a.w / 2, 60, a.w - 60);
    tr.x += clamp(tx - tr.x, -200 * dt, 200 * dt);
    tr.y = slot.team === 0 ? a.h + 46 : -46;
  }

  private updateSlot(slot: SlotState, dt: number) {
    if (!slot.defeated && slot.active === null) {
      slot.sendOutTimer -= dt;
      if (slot.sendOutTimer <= 0) this.sendOut(slot);
    }
    const tr = slot.trainer;
    if (!tr) return;
    this.updateTrainerPosition(slot, dt);
    tr.potionCd -= dt;
    tr.cheerCd -= dt;
    tr.warnCd -= dt;
    if (tr.shoutTime > 0) {
      tr.shoutTime -= dt;
      if (tr.shoutTime <= 0) tr.shout = null;
    }
    const c = slot.active !== null ? this.byId(slot.active) : undefined;
    if (!isActive(c)) return;
    const has = (t: string) => tr.traits.includes(t);
    const frac = c.hp / c.maxHp;

    // Potions
    const noHeal = this.state.globalMods.some((m) => m.id === 'r_noheal');
    const threshold = 0.33 + (has('tt_caring') ? 0.1 : 0) + (has('tt_cautious') ? 0.14 : 0) - (has('tt_hothead') ? 0.12 : 0);
    if (!noHeal && tr.potionCd <= 0 && frac < threshold && tr.potions + tr.superPotions > 0) {
      const useSuper = tr.superPotions > 0 && (frac < 0.2 || tr.potions === 0);
      if (useSuper) tr.superPotions--;
      else tr.potions--;
      tr.potionCd = 7;
      tr.potionsUsed++;
      const amount = c.maxHp * (useSuper ? 0.6 : 0.35) * Math.max(0.2, 1 + tr.potionPower);
      this.heal(c, amount);
      this.emit({ t: 'potion', slot: slot.id, target: c.id, fromX: tr.x, fromY: tr.y });
      this.shout(slot, this.rng.pick(POTION_LINES));
      return;
    }

    // Tonic: cleanse debuffs
    const debuffs = c.mods.filter((m) => MODIFIERS[m.id]?.debuff).length;
    if (tr.tonics > 0 && tr.potionCd <= 0 && (debuffs >= 2 || (c.stun > 0.6))) {
      tr.tonics--;
      tr.potionCd = 5;
      c.mods = c.mods.filter((m) => !MODIFIERS[m.id]?.debuff);
      c.stun = 0;
      c.root = 0;
      this.addMod(c, 'buff_tonic', 4);
      this.emit({ t: 'potion', slot: slot.id, target: c.id, fromX: tr.x, fromY: tr.y });
      this.shout(slot, 'Тоник! Стряхни это!');
      return;
    }

    // Warn about incoming hazards
    if (tr.warnCd <= 0) {
      const danger = this.state.zones.find(
        (z) => z.kind === 'telegraph' && z.team !== c.team && z.time < 0.7 && dist(z.x, z.y, c.x, c.y) < z.r + c.radius,
      );
      if (danger) {
        tr.warnCd = has('tt_tactician') || has('tt_cautious') ? 2.5 : 4.5;
        if (has('tt_cautious') || has('tt_tactician') || this.rng.chance(0.45 + tr.bond / 250)) {
          this.addMod(c, 'buff_warned', 0.9);
          this.shout(slot, this.rng.pick(WARN_LINES));
          return;
        }
      }
    }

    // Cheer
    if (tr.cheerCd <= 0) {
      const enemy = this.nearestEnemy(c, 520);
      if (enemy) {
        tr.cheerCd = (has('tt_tactician') ? 8 : 12) * this.rng.range(0.9, 1.15);
        const stacks = 1 + (tr.bond >= 60 ? 1 : 0) + (has('tt_hothead') ? 1 : 0);
        this.addMod(c, 'buff_cheer', 3.5, stacks);
        this.shout(slot, this.rng.pick(CHEERS).replace('{n}', c.name));
      }
    }
  }

  // ------------------------------------------------------------------
  // Creatures
  // ------------------------------------------------------------------
  private updateCreature(c: CreatureState, input: InputCommand, dt: number) {
    if (c.spawnDelay > 0) {
      c.spawnDelay -= dt;
      return;
    }
    c.age += dt;
    this.recomputeStats(c);
    const st = c.stats;
    if (c.hitFlash > 0) c.hitFlash -= dt;
    if (c.invuln > 0) c.invuln -= dt;
    if (c.stun > 0) c.stun -= dt;
    if (c.root > 0) c.root -= dt;
    if (c.dashCd > 0) c.dashCd -= dt;
    if (c.recoil > 0) c.recoil -= dt;
    for (const m of c.moves) if (m.cd > 0) m.cd -= dt;

    // Modifier timers and tick hooks
    const mods = c.mods.slice();
    for (const m of mods) {
      MODIFIERS[m.id]?.hooks?.onTick?.(this, c, dt, m);
      if (!c.alive) return;
      if (m.time > 0) {
        m.time -= dt;
        if (m.time <= 0) c.mods = c.mods.filter((x) => x !== m);
      }
    }
    if (st.regen) {
      if (st.regen > 0) this.heal(c, c.maxHp * st.regen * dt, true);
      else c.hp = Math.max(1, c.hp + c.maxHp * st.regen * dt * 0.2);
    }

    // Terrain & zones
    let slow = 0;
    let grip = this.state.arena.grip;
    const els = this.elementsOf(c);
    for (const t of this.state.arena.terrain) {
      const r = t.r * (t.scale ?? 1);
      if (dist(t.x, t.y, c.x, c.y) > r) continue;
      switch (t.kind) {
        case 'water':
          if (els.includes('water')) slow -= 0.15;
          else {
            slow += 0.22;
            if (!this.hasMod(c, 'wet') && this.state.tick % 20 === 0) this.applyStatus(c, 'wet', 1.5);
          }
          break;
        case 'lava':
          if (!els.includes('fire')) {
            this.dot(c, -1, c.maxHp * 0.05 * dt, 'fire');
            if (this.state.tick % 30 === 0) this.applyStatus(c, 'burn', 2);
          }
          break;
        case 'ice':
          if (!els.includes('frost')) grip = Math.min(grip, 0.22);
          break;
        case 'mud':
          if (!els.includes('stone')) slow += 0.3;
          break;
        case 'snow':
          if (!els.includes('frost')) slow += 0.12;
          break;
      }
    }
    for (const o of this.state.arena.obstacles) {
      if (!o.solid && dist(o.x, o.y, c.x, c.y) < o.r) slow += 0.15;
    }
    for (const z of this.state.zones) {
      if (z.kind === 'field' && z.slow > 0 && z.team !== c.team && dist(z.x, z.y, c.x, c.y) < z.r + c.radius) slow += z.slow;
    }
    slow = clamp(slow, -0.3, 0.75);

    const frozen = this.hasMod(c, 'frozen');
    const canAct = c.stun <= 0 && !frozen;

    // Aim
    if (canAct) {
      c.aimX = input.ax;
      c.aimY = input.ay;
      if (!c.cast && c.dashTime <= 0) c.facing = Math.atan2(input.ay - c.y, input.ax - c.x);
    }

    // Dash
    if (canAct && input.buttons & BTN.dash && c.dashCd <= 0 && c.root <= 0 && !c.cast && c.dashTime <= 0) {
      let d = norm(input.mx, input.my);
      if (d.x === 0 && d.y === 0) d = { x: Math.cos(c.facing), y: Math.sin(c.facing) };
      c.dashDx = d.x;
      c.dashDy = d.y;
      c.dashTime = DASH_TIME;
      c.dashSpeed = DASH_SPEED;
      c.dashStrike = null;
      c.invuln = Math.max(c.invuln, DASH_TIME + 0.06);
      c.dashCd = DASH_CD * (st.dashCd ?? 1);
      for (const m of c.mods.slice()) MODIFIERS[m.id]?.hooks?.onDash?.(this, c, m);
      this.emit({ t: 'dash', source: c.id });
    }

    // Casting
    if (c.cast) {
      if (!canAct) this.cancelCast(c);
      else {
        c.cast.time -= dt;
        if (c.cast.time <= 0) {
          const cs = c.cast;
          c.cast = null;
          this.executeMove(c, cs.slot, cs.ax, cs.ay);
        }
      }
    } else if (canAct && c.dashTime <= 0) {
      for (const i of [3, 2, 1, 0]) {
        const ms = c.moves[i];
        if (!ms.id || ms.cd > 0 || !(input.buttons & SLOT_BUTTONS[i])) continue;
        const mv = getMove(ms.id);
        if (mv.windup && mv.windup > 0) {
          c.cast = { slot: i, time: mv.windup, total: mv.windup, ax: input.ax, ay: input.ay };
          ms.cd = 999; // locked until cast completes
          this.emit({ t: 'cast', source: c.id, moveId: mv.id, x: c.x, y: c.y, ax: input.ax, ay: input.ay });
        } else {
          this.executeMove(c, i, input.ax, input.ay);
        }
        break;
      }
    }

    // Movement
    if (c.dashTime > 0) {
      c.dashTime -= dt;
      c.vx = c.dashDx * c.dashSpeed;
      c.vy = c.dashDy * c.dashSpeed;
      if (c.dashStrike) this.dashStrikeHits(c);
      if (c.dashTime <= 0) {
        c.vx *= 0.25;
        c.vy *= 0.25;
        c.dashStrike = null;
      }
    } else {
      let dx = 0;
      let dy = 0;
      if (canAct && c.root <= 0 && !this.hasMod(c, 'buff_harden')) {
        const n = norm(input.mx, input.my);
        const sp = st.spd * (1 - slow) * (c.cast ? 0.35 : 1) * (c.recoil > 0 ? 0.6 : 1);
        dx = n.x * sp;
        dy = n.y * sp;
      }
      const accel = 11 * grip;
      const k = Math.min(1, accel * dt);
      c.vx += (dx - c.vx) * k;
      c.vy += (dy - c.vy) * k;
    }
    c.x += c.vx * dt;
    c.y += c.vy * dt;
    this.collide(c);
    c.moving = len(c.vx, c.vy) > 25;
  }

  private collide(c: CreatureState) {
    const a = this.state.arena;
    for (const o of a.obstacles) {
      if (!o.solid) continue;
      const d = dist(o.x, o.y, c.x, c.y);
      const min = o.r + c.radius * 0.85;
      if (d < min && d > 0.001) {
        const nx = (c.x - o.x) / d;
        const ny = (c.y - o.y) / d;
        c.x = o.x + nx * min;
        c.y = o.y + ny * min;
        const vn = c.vx * nx + c.vy * ny;
        if (vn < 0) {
          c.vx -= vn * nx;
          c.vy -= vn * ny;
        }
      }
    }
    for (const e of this.state.creatures) {
      if (e === c || !isActive(e)) continue;
      const d = dist(e.x, e.y, c.x, c.y);
      const min = (e.radius + c.radius) * 0.8;
      if (d < min && d > 0.001) {
        const push = (min - d) * 0.5;
        const nx = (c.x - e.x) / d;
        const ny = (c.y - e.y) / d;
        c.x += nx * push;
        c.y += ny * push;
      }
    }
    const m = c.radius;
    if (c.x < m) { c.x = m; c.vx = Math.abs(c.vx) * 0.3; }
    if (c.x > a.w - m) { c.x = a.w - m; c.vx = -Math.abs(c.vx) * 0.3; }
    if (c.y < m) { c.y = m; c.vy = Math.abs(c.vy) * 0.3; }
    if (c.y > a.h - m) { c.y = a.h - m; c.vy = -Math.abs(c.vy) * 0.3; }
  }

  private dashStrikeHits(c: CreatureState) {
    const ds = c.dashStrike!;
    const mv = getMove(ds.moveId);
    for (const e of this.enemiesOf(c)) {
      if (ds.hit.includes(e.id)) continue;
      if (dist(e.x, e.y, c.x, c.y) < e.radius + c.radius + 8) {
        ds.hit.push(e.id);
        this.dealDamage(c, e, {
          power: mv.power, element: mv.element, kind: 'direct', moveId: mv.id, melee: true,
          knock: mv.knock ?? 120, kx: c.dashDx, ky: c.dashDy, status: mv.status ?? null, stun: mv.stun,
        });
      }
    }
  }

  // ------------------------------------------------------------------
  // Moves
  // ------------------------------------------------------------------
  executeMove(c: CreatureState, slotIdx: number, ax: number, ay: number) {
    const ms = c.moves[slotIdx];
    if (!ms.id) return;
    const mv = getMove(ms.id);
    const st = c.stats;
    const basic = mv.tier === 'basic';
    ms.cd = (mv.cd * (1 - (st.cdr ?? 0))) / (basic ? st.attackSpeed ?? 1 : 1);
    const ang = Math.atan2(ay - c.y, ax - c.x);
    c.facing = ang;
    const area = st.areaSize ?? 1;
    const reachK = Math.sqrt(area);

    const hitOpts = (extra: Partial<DamageOpts> = {}): DamageOpts => ({
      power: mv.power, element: mv.element, kind: 'direct', moveId: mv.id, basic,
      status: mv.status ?? null, knock: mv.knock, drain: mv.drain, stun: mv.stun, ...extra,
    });

    switch (mv.kind) {
      case 'projectile': {
        if (basic) c.recoil = 0.22;
        const ring = (mv.spread ?? 0) >= TAU - 0.01;
        const count = Math.max(1, (mv.count ?? 1) + Math.round(st.projCount ?? 0));
        const spread = ring ? TAU : mv.spread ?? (count > 1 ? 0.16 * (count - 1) : 0);
        const speed = (mv.speed ?? 500) * (st.projSpeed ?? 1);
        const life = ((mv.range ?? 400) * (st.range ?? 1)) / speed;
        for (let i = 0; i < count; i++) {
          const a = ring ? ang + (i / count) * TAU : count === 1 ? ang : ang - spread / 2 + (spread * i) / (count - 1);
          this.state.projectiles.push({
            id: this.state.nextId++, ownerId: c.id, team: c.team, moveId: mv.id, element: mv.element,
            x: c.x + Math.cos(a) * c.radius * 0.9, y: c.y + Math.sin(a) * c.radius * 0.9,
            vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, r: (mv.r ?? 8) * (mv.r && mv.r > 20 ? reachK : 1), life,
            power: mv.power, pierce: (mv.pierce ?? 0) + Math.round(st.pierce ?? 0), bounce: (mv.bounce ?? 0) + Math.round(st.bounce ?? 0),
            homing: mv.homing ?? 0, hit: [], explodeR: (mv.explodeR ?? 0) * area, knock: mv.knock ?? 0, lob: null,
          });
        }
        break;
      }
      case 'lob': {
        const maxR = (mv.castRange ?? 400) * (st.range ?? 1);
        const d = Math.min(maxR, dist(c.x, c.y, ax, ay));
        const tx = c.x + Math.cos(ang) * d;
        const ty = c.y + Math.sin(ang) * d;
        const total = Math.max(0.35, d / (mv.speed ?? 500));
        this.state.projectiles.push({
          id: this.state.nextId++, ownerId: c.id, team: c.team, moveId: mv.id, element: mv.element,
          x: c.x, y: c.y, vx: 0, vy: 0, r: 12, life: total + 1, power: mv.power, pierce: 0, bounce: 0, homing: 0, hit: [],
          explodeR: (mv.explodeR ?? 60) * area, knock: mv.knock ?? 0, lob: { sx: c.x, sy: c.y, tx, ty, t: 0, total },
        });
        break;
      }
      case 'melee': {
        const reach = (mv.reach ?? 60) * reachK;
        const arc = mv.arc ?? 1.4;
        for (const e of this.enemiesOf(c)) {
          const d = dist(c.x, c.y, e.x, e.y) - e.radius;
          if (d > reach + c.radius * 0.5) continue;
          const ea = Math.atan2(e.y - c.y, e.x - c.x);
          if (Math.abs(angleDiff(ang, ea)) > arc / 2 && d > c.radius) continue;
          this.dealDamage(c, e, hitOpts({ melee: true, kx: Math.cos(ea), ky: Math.sin(ea) }));
        }
        // Small lunge so melee attackers can stick to their target.
        c.vx += Math.cos(ang) * 200;
        c.vy += Math.sin(ang) * 200;
        this.emit({ t: 'melee', source: c.id, moveId: mv.id, x: c.x, y: c.y, angle: ang, arc, reach: reach + c.radius * 0.5, element: mv.element });
        break;
      }
      case 'dash': {
        c.dashDx = Math.cos(ang);
        c.dashDy = Math.sin(ang);
        c.dashTime = mv.dashTime ?? 0.15;
        c.dashSpeed = (mv.dist ?? 220) / c.dashTime;
        c.dashStrike = { moveId: mv.id, hit: [] };
        c.invuln = Math.max(c.invuln, c.dashTime + 0.05);
        this.emit({ t: 'dash', source: c.id });
        break;
      }
      case 'nova': {
        const r = (mv.aoe ?? 120) * area;
        for (const e of this.enemiesOf(c)) {
          if (dist(c.x, c.y, e.x, e.y) > r + e.radius) continue;
          const n = norm(e.x - c.x, e.y - c.y);
          this.dealDamage(c, e, hitOpts({ kx: n.x, ky: n.y }));
        }
        this.emit({ t: 'nova', source: c.id, x: c.x, y: c.y, r, element: mv.element });
        if (mv.buff) this.addMod(c, mv.buff.mod, mv.buff.dur);
        break;
      }
      case 'blast': {
        const maxR = (mv.castRange ?? 400) * (st.range ?? 1);
        const d = Math.min(maxR, dist(c.x, c.y, ax, ay));
        const px = c.x + Math.cos(ang) * d;
        const py = c.y + Math.sin(ang) * d;
        const r = (mv.aoe ?? 80) * area;
        const pts: { x: number; y: number; delay: number }[] = [];
        const n = mv.patternCount ?? 1;
        if (mv.pattern === 'scatter') {
          for (let i = 0; i < n; i++) {
            const a = this.rng.range(0, TAU);
            const rr = i === 0 ? 0 : this.rng.range(r * 0.6, r * 1.9);
            pts.push({ x: px + Math.cos(a) * rr, y: py + Math.sin(a) * rr, delay: (mv.delay ?? 0.6) + i * 0.14 });
          }
        } else if (mv.pattern === 'line') {
          for (let i = 0; i < n; i++) {
            const t = 60 + ((maxR - 60) * i) / Math.max(1, n - 1);
            pts.push({ x: c.x + Math.cos(ang) * t, y: c.y + Math.sin(ang) * t, delay: (mv.delay ?? 0.5) + i * 0.08 });
          }
        } else {
          pts.push({ x: px, y: py, delay: mv.delay ?? 0.6 });
        }
        for (const p of pts) {
          this.pushZone({
            ownerId: c.id, team: c.team, kind: 'telegraph', moveId: mv.id, element: mv.element, x: p.x, y: p.y, r,
            time: p.delay, total: p.delay, tick: 0, tickTimer: 0, power: mv.power, percent: false,
            status: mv.status ? { id: mv.status.id, chance: mv.status.chance, duration: mv.status.dur, stacks: mv.status.stacks ?? 1 } : null,
            slow: 0, heal: 0, knock: mv.knock ?? 0, stun: mv.stun ?? 0, visual: mv.element,
          });
        }
        break;
      }
      case 'zone': {
        const z = mv.zone!;
        const maxR = (mv.castRange ?? 400) * (st.range ?? 1);
        const d = z.onSelf ? 0 : Math.min(maxR, dist(c.x, c.y, ax, ay));
        this.pushZone({
          ownerId: c.id, team: c.team, kind: 'field', moveId: mv.id, element: mv.element,
          x: c.x + Math.cos(ang) * d, y: c.y + Math.sin(ang) * d, r: z.r * area, time: z.dur, total: z.dur,
          tick: z.tick, tickTimer: 0.05, power: z.power, percent: false,
          status: mv.status ? { id: mv.status.id, chance: mv.status.chance, duration: mv.status.dur, stacks: mv.status.stacks ?? 1 } : null,
          slow: z.slow ?? 0, heal: z.heal ?? 0, knock: z.pull ?? 0, stun: 0, visual: z.visual ?? mv.element,
        });
        break;
      }
      case 'buff': {
        const b = mv.buff!;
        this.addMod(c, b.mod, b.dur);
        if (b.shieldPct) c.shield = Math.max(c.shield, c.maxHp * b.shieldPct);
        if (b.healPct) this.heal(c, c.maxHp * b.healPct);
        this.emit({ t: 'nova', source: c.id, x: c.x, y: c.y, r: c.radius * 2.2, element: mv.element });
        break;
      }
      case 'beam': {
        const L = (mv.range ?? 400) * (st.range ?? 1);
        const x2 = c.x + Math.cos(ang) * L;
        const y2 = c.y + Math.sin(ang) * L;
        const wdt = (mv.width ?? 16) * reachK;
        for (const e of this.enemiesOf(c)) {
          if (pointSegDist(e.x, e.y, c.x, c.y, x2, y2) <= wdt / 2 + e.radius) {
            this.dealDamage(c, e, hitOpts({ kx: Math.cos(ang), ky: Math.sin(ang) }));
          }
        }
        c.recoil = 0.3;
        this.emit({ t: 'beam', source: c.id, x: c.x, y: c.y, x2, y2, w: wdt, element: mv.element });
        break;
      }
    }
    if (basic) c.attackCount++;
    if (!mv.windup) this.emit({ t: 'cast', source: c.id, moveId: mv.id, x: c.x, y: c.y, ax, ay });
    for (const m of c.mods.slice()) MODIFIERS[m.id]?.hooks?.onCast?.(this, c, mv, slotIdx, m);
  }

  // ------------------------------------------------------------------
  // Projectiles
  // ------------------------------------------------------------------
  private explode(owner: CreatureState | null, team: number, x: number, y: number, r: number, mv: MoveDef, power: number, skipId = -1) {
    for (const e of this.state.creatures) {
      if (!isActive(e) || e.team === team || e.id === skipId) continue;
      if (dist(x, y, e.x, e.y) > r + e.radius) continue;
      const n = norm(e.x - x, e.y - y);
      if (owner) {
        this.dealDamage(owner, e, {
          power: power * 0.85, element: mv.element, kind: 'direct', moveId: mv.id, status: mv.status ?? null,
          knock: (mv.knock ?? 0) + 120, kx: n.x, ky: n.y, stun: mv.stun,
        });
      }
    }
    this.emit({ t: 'explode', x, y, r, element: mv.element });
  }

  private updateProjectiles(dt: number) {
    const a = this.state.arena;
    const ps = this.state.projectiles;
    for (let i = ps.length - 1; i >= 0; i--) {
      const p = ps[i];
      const owner = this.byId(p.ownerId) ?? null;
      const mv = getMove(p.moveId);
      let dead = false;

      if (p.lob) {
        p.lob.t += dt;
        const t = Math.min(1, p.lob.t / p.lob.total);
        p.x = lerp(p.lob.sx, p.lob.tx, t);
        p.y = lerp(p.lob.sy, p.lob.ty, t);
        if (t >= 1) {
          this.explode(owner, p.team, p.x, p.y, p.explodeR, mv, p.power);
          ps.splice(i, 1);
        }
        continue;
      }

      if (p.homing > 0) {
        let best: CreatureState | null = null;
        let bd = 380;
        for (const e of this.state.creatures) {
          if (!isActive(e) || e.team === p.team || p.hit.includes(e.id)) continue;
          const d = dist(p.x, p.y, e.x, e.y);
          if (d < bd) { bd = d; best = e; }
        }
        if (best) {
          const cur = Math.atan2(p.vy, p.vx);
          const want = Math.atan2(best.y - p.y, best.x - p.x);
          const turn = clamp(angleDiff(cur, want), -p.homing * dt, p.homing * dt);
          const sp = len(p.vx, p.vy);
          p.vx = Math.cos(cur + turn) * sp;
          p.vy = Math.sin(cur + turn) * sp;
        }
      }

      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.life <= 0) dead = true;

      // Walls
      if (!dead && (p.x < 0 || p.x > a.w || p.y < 0 || p.y > a.h)) {
        if (p.bounce > 0) {
          p.bounce--;
          if (p.x < 0 || p.x > a.w) p.vx = -p.vx;
          if (p.y < 0 || p.y > a.h) p.vy = -p.vy;
          p.x = clamp(p.x, 0, a.w);
          p.y = clamp(p.y, 0, a.h);
          p.hit = [];
        } else dead = true;
      }
      // Obstacles
      if (!dead) {
        for (const o of a.obstacles) {
          if (!o.solid) continue;
          const d = dist(o.x, o.y, p.x, p.y);
          if (d < o.r + p.r * 0.5) {
            if (p.bounce > 0) {
              p.bounce--;
              const nx = (p.x - o.x) / (d || 1);
              const ny = (p.y - o.y) / (d || 1);
              const vn = p.vx * nx + p.vy * ny;
              p.vx -= 2 * vn * nx;
              p.vy -= 2 * vn * ny;
              p.x = o.x + nx * (o.r + p.r * 0.5 + 1);
              p.y = o.y + ny * (o.r + p.r * 0.5 + 1);
              p.hit = [];
            } else dead = true;
            break;
          }
        }
      }
      // Creatures
      if (!dead) {
        for (const e of this.state.creatures) {
          if (!isActive(e) || e.team === p.team || p.hit.includes(e.id)) continue;
          if (dist(p.x, p.y, e.x, e.y) > p.r + e.radius) continue;
          p.hit.push(e.id);
          const n = norm(p.vx, p.vy);
          if (owner) {
            this.dealDamage(owner, e, {
              power: p.power, element: p.element, kind: 'direct', moveId: p.moveId, basic: mv.tier === 'basic',
              knock: p.knock, kx: n.x, ky: n.y, status: mv.status ?? null, stun: mv.stun, drain: mv.drain,
            });
          }
          this.emit({ t: 'projHit', x: p.x, y: p.y, element: p.element });
          if (p.explodeR > 0) {
            this.explode(owner, p.team, p.x, p.y, p.explodeR, mv, p.power, e.id);
            dead = true;
          } else if (p.pierce > 0) {
            p.pierce--;
          } else dead = true;
          break;
        }
      }
      if (dead) {
        if (p.life <= 0 && p.explodeR > 0) this.explode(owner, p.team, p.x, p.y, p.explodeR, mv, p.power);
        else if (p.life > 0) this.emit({ t: 'projHit', x: p.x, y: p.y, element: p.element });
        ps.splice(i, 1);
      }
    }
  }

  // ------------------------------------------------------------------
  // Zones (telegraphed blasts, lingering fields, pickups)
  // ------------------------------------------------------------------
  private updateZones(dt: number) {
    const zs = this.state.zones;
    for (let i = zs.length - 1; i >= 0; i--) {
      const z = zs[i];
      z.time -= dt;
      const owner = z.ownerId >= 0 ? this.byId(z.ownerId) ?? null : null;
      if (z.kind === 'telegraph') {
        if (z.time <= 0) {
          for (const e of this.state.creatures) {
            if (!isActive(e) || (z.team >= 0 && e.team === z.team)) continue;
            if (dist(z.x, z.y, e.x, e.y) > z.r + e.radius) continue;
            const n = norm(e.x - z.x, e.y - z.y);
            const st = z.status ? { id: z.status.id, chance: z.status.chance, dur: z.status.duration, stacks: z.status.stacks } : null;
            if (z.team < 0) {
              this.dealDamage(null, e, { power: z.power, percent: true, element: z.element, kind: 'env', status: st, knock: z.knock, kx: n.x, ky: n.y, stun: z.stun });
            } else if (owner) {
              this.dealDamage(owner, e, { power: z.power, element: z.element, kind: 'direct', moveId: z.moveId, status: st, knock: z.knock, kx: n.x, ky: n.y, stun: z.stun });
            }
          }
          this.emit({ t: 'explode', x: z.x, y: z.y, r: z.r, element: z.element });
          if (z.visual === 'lightning') this.emit({ t: 'lightning', x: z.x, y: z.y });
          zs.splice(i, 1);
        }
        continue;
      }
      if (z.kind === 'pickup') {
        const taker = this.state.creatures.find((c) => isActive(c) && dist(c.x, c.y, z.x, z.y) < z.r + c.radius);
        if (taker) {
          this.heal(taker, taker.maxHp * z.heal);
          zs.splice(i, 1);
        } else if (z.time <= 0) zs.splice(i, 1);
        continue;
      }
      // Field
      for (const e of this.state.creatures) {
        if (!isActive(e) || (z.team >= 0 && e.team === z.team)) continue;
        const d = dist(z.x, z.y, e.x, e.y);
        if (d > z.r + e.radius) continue;
        if (z.knock > 0 && d > 10) {
          // Pull toward the center (whirlpool / hurricane)
          const k = 1 - (e.stats.knockResist ?? 0);
          e.vx += ((z.x - e.x) / d) * z.knock * 4 * dt * k;
          e.vy += ((z.y - e.y) / d) * z.knock * 4 * dt * k;
        }
      }
      z.tickTimer -= dt;
      if (z.tickTimer <= 0) {
        z.tickTimer += z.tick;
        for (const e of this.state.creatures) {
          if (!isActive(e)) continue;
          const d = dist(z.x, z.y, e.x, e.y);
          if (d > z.r + e.radius) continue;
          const st = z.status ? { id: z.status.id, chance: z.status.chance, dur: z.status.duration, stacks: z.status.stacks } : null;
          if (z.team >= 0 && e.team === z.team) {
            if (z.heal > 0) this.heal(e, e.maxHp * z.heal);
            continue;
          }
          if (z.team < 0) {
            this.dealDamage(null, e, { power: z.power, percent: true, element: z.element, kind: 'env', status: st });
          } else if (owner && z.power > 0) {
            this.dealDamage(owner, e, { power: z.power, element: z.element, kind: 'direct', moveId: z.moveId, status: st, canCrit: false });
          }
        }
      }
      if (z.time <= 0) zs.splice(i, 1);
    }
  }
}
