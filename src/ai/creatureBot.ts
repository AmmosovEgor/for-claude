import { Rng } from '../core/rng';
import { clamp, dist, lerp, norm, pointSegDist } from '../core/math';
import { getMove, type MoveDef } from '../data/moves';
import { getSpecies } from '../data/species';
import type { Controller } from '../game/controller';
import { BTN, SLOT_BUTTONS, type CreatureState, type InputCommand } from '../sim/types';
import { isActive, type World } from '../sim/world';

/**
 * Real-time combat AI. It only reads the world and produces an InputCommand,
 * exactly like a human player would — so it can run on a client, on a server,
 * or be replaced by a remote player without touching the simulation.
 */
export class CreatureBot implements Controller {
  readonly kind = 'bot' as const;
  private rng: Rng;
  private strafeDir = 1;
  private strafeTimer = 0;
  private decideTimer = 0;
  private last: InputCommand = { mx: 0, my: 0, ax: 0, ay: 0, buttons: 0 };
  private targetId = -1;
  private aimNoiseX = 0;
  private aimNoiseY = 0;
  private dodgeCheck = new Set<number>();
  private diveTimer = 0;

  constructor(readonly slotId: string, private skill: number, seed: number) {
    this.rng = new Rng(seed);
    this.skill = clamp(skill, 0, 1);
  }

  getInput(w: World): InputCommand {
    const c = w.activeOf(this.slotId);
    if (!isActive(c) || w.state.phase !== 'fight') return { mx: 0, my: 0, ax: c?.aimX ?? 0, ay: c?.aimY ?? 0, buttons: 0 };
    const dt = 1 / 60;
    this.decideTimer -= dt;
    this.strafeTimer -= dt;
    this.diveTimer -= dt;
    if (this.strafeTimer <= 0) {
      this.strafeDir = this.rng.chance(0.5) ? 1 : -1;
      this.strafeTimer = this.rng.range(1.2, 3);
    }

    const target = this.pickTarget(w, c);
    if (this.decideTimer > 0) {
      // Between decisions keep moving the same way but keep tracking the target.
      if (target) {
        const aim = this.aimAt(c, target);
        return { ...this.last, ax: aim.x, ay: aim.y, buttons: this.last.buttons & ~BTN.dash };
      }
      return this.last;
    }
    this.decideTimer = lerp(0.32, 0.07, this.skill) * this.rng.range(0.8, 1.2);
    this.aimNoiseX = this.rng.range(-1, 1) * (1 - this.skill) * 60;
    this.aimNoiseY = this.rng.range(-1, 1) * (1 - this.skill) * 60;

    const cmd: InputCommand = { mx: 0, my: 0, ax: c.aimX, ay: c.aimY, buttons: 0 };
    const a = w.state.arena;
    let mx = 0;
    let my = 0;

    if (target) {
      const sp = getSpecies(c.speciesId);
      const basic = c.moves[0].id ? getMove(c.moves[0].id) : null;
      const d = dist(c.x, c.y, target.x, target.y);
      let pref = basic && basic.kind === 'melee' ? (basic.reach ?? 60) * 0.6 + c.radius + target.radius : Math.min(330, (basic?.aiRange ?? 300) * 0.75);
      if (sp.archetype === 'skirmisher' && basic?.kind !== 'melee') pref = this.diveTimer > 0 ? 90 : 240;
      if (sp.archetype === 'skirmisher' && this.diveTimer <= -3) this.diveTimer = 1.5;
      const lowHp = c.hp / c.maxHp < 0.25 && target.hp / target.maxHp > 0.5;
      if (lowHp && basic?.kind !== 'melee') pref += 120;

      const to = norm(target.x - c.x, target.y - c.y);
      if (d > pref + 35) { mx += to.x; my += to.y; }
      else if (d < pref - 35) { mx -= to.x; my -= to.y; }
      const strafeK = basic?.kind === 'melee' ? 0.35 : 0.85;
      mx += -to.y * this.strafeDir * strafeK;
      my += to.x * this.strafeDir * strafeK;

      // Route around obstacles between us and the target.
      for (const o of a.obstacles) {
        if (!o.solid) continue;
        if (pointSegDist(o.x, o.y, c.x, c.y, target.x, target.y) < o.r + c.radius + 6 && dist(o.x, o.y, c.x, c.y) < d) {
          const side = (o.x - c.x) * to.y - (o.y - c.y) * to.x > 0 ? 1 : -1;
          mx += to.y * side * 0.9;
          my += -to.x * side * 0.9;
          break;
        }
      }

      const aim = this.aimAt(c, target);
      cmd.ax = aim.x;
      cmd.ay = aim.y;
      cmd.buttons |= this.chooseMoves(w, c, target, d);
    } else {
      mx = a.w / 2 - c.x;
      my = a.h / 2 - c.y;
      if (Math.abs(mx) + Math.abs(my) < 60) { mx = 0; my = 0; }
    }

    // Danger avoidance: telegraphs, enemy fields, lava, walls.
    const avoid = this.avoidance(w, c);
    mx += avoid.x * 2.2;
    my += avoid.y * 2.2;

    const n = norm(mx, my);
    cmd.mx = n.x;
    cmd.my = n.y;

    // Dodge
    if (c.dashCd <= 0) {
      const dodge = this.dodgeDir(w, c, avoid);
      if (dodge) {
        cmd.mx = dodge.x;
        cmd.my = dodge.y;
        cmd.buttons |= BTN.dash;
      }
    }
    this.last = cmd;
    return cmd;
  }

  private pickTarget(w: World, c: CreatureState): CreatureState | null {
    const cur = this.targetId >= 0 ? w.byId(this.targetId) : undefined;
    const enemies = w.enemiesOf(c);
    if (!enemies.length) return null;
    if (isActive(cur) && cur.team !== c.team && this.rng.chance(0.985)) return cur;
    let best = enemies[0];
    let bs = Infinity;
    for (const e of enemies) {
      const score = dist(c.x, c.y, e.x, e.y) * (0.6 + 0.4 * (e.hp / e.maxHp));
      if (score < bs) { bs = score; best = e; }
    }
    this.targetId = best.id;
    return best;
  }

  private aimAt(c: CreatureState, t: CreatureState) {
    const basic = c.moves[0].id ? getMove(c.moves[0].id) : null;
    const speed = basic?.speed ?? 600;
    const d = dist(c.x, c.y, t.x, t.y);
    const lead = (d / speed) * this.skill;
    return { x: t.x + t.vx * lead + this.aimNoiseX, y: t.y + t.vy * lead + this.aimNoiseY };
  }

  private chooseMoves(w: World, c: CreatureState, t: CreatureState, d: number): number {
    let buttons = 0;
    const hpFrac = c.hp / c.maxHp;
    const range = c.stats.range ?? 1;
    const area = c.stats.areaSize ?? 1;
    for (const i of [3, 2, 1]) {
      const ms = c.moves[i];
      if (!ms.id || ms.cd > 0) continue;
      const mv = getMove(ms.id);
      if (!this.rng.chance(0.25 + this.skill * 0.55)) continue;
      if (this.wantsMove(mv, c, t, d, hpFrac, range, area)) {
        buttons |= SLOT_BUTTONS[i];
        if (mv.kind === 'dash' && c.moves[0].id && getMove(c.moves[0].id).kind === 'melee') this.diveTimer = 1.2;
        break;
      }
    }
    const b = c.moves[0].id ? getMove(c.moves[0].id) : null;
    if (b) {
      const reach = b.kind === 'melee' ? (b.reach ?? 60) * Math.sqrt(area) + c.radius * 0.5 + t.radius : b.aiRange * range * 1.1;
      if (d <= reach) buttons |= BTN.basic;
    }
    void w;
    return buttons;
  }

  private wantsMove(mv: MoveDef, c: CreatureState, t: CreatureState, d: number, hpFrac: number, range: number, area: number): boolean {
    switch (mv.kind) {
      case 'buff':
        if (mv.buff?.healPct || mv.buff?.shieldPct) return hpFrac < 0.6 || (mv.buff.shieldPct ? d < 260 : false);
        return d < 420;
      case 'nova':
        return d < (mv.aoe ?? 120) * area + t.radius;
      case 'dash':
        return d < mv.aiRange * 1.1 && d > 60;
      case 'melee':
        return d < (mv.reach ?? 60) * Math.sqrt(area) + c.radius + t.radius;
      default:
        return d < mv.aiRange * range;
    }
  }

  private avoidance(w: World, c: CreatureState) {
    let x = 0;
    let y = 0;
    for (const z of w.state.zones) {
      if (z.team === c.team) continue;
      if (z.kind === 'pickup') {
        const d = dist(z.x, z.y, c.x, c.y);
        if (d < 260 && c.hp < c.maxHp * 0.8) { x += (z.x - c.x) / d * 0.6; y += (z.y - c.y) / d * 0.6; }
        continue;
      }
      if (z.kind === 'field' && z.power <= 0 && z.slow <= 0) continue;
      const d = dist(z.x, z.y, c.x, c.y);
      const r = z.r + c.radius + 12;
      if (d < r) {
        const k = (z.kind === 'telegraph' ? 1.4 : 0.6) * (1 - d / r + 0.3);
        const n = d > 1 ? { x: (c.x - z.x) / d, y: (c.y - z.y) / d } : { x: 1, y: 0 };
        x += n.x * k;
        y += n.y * k;
      }
    }
    for (const t of w.state.arena.terrain) {
      if (t.kind !== 'lava') continue;
      const d = dist(t.x, t.y, c.x, c.y);
      const r = t.r * (t.scale ?? 1) + c.radius + 10;
      if (d < r && !w.elementsOf(c).includes('fire')) {
        x += ((c.x - t.x) / (d || 1)) * 0.8;
        y += ((c.y - t.y) / (d || 1)) * 0.8;
      }
    }
    const a = w.state.arena;
    const m = 70;
    if (c.x < m) x += 0.7;
    if (c.x > a.w - m) x -= 0.7;
    if (c.y < m) y += 0.7;
    if (c.y > a.h - m) y -= 0.7;
    return { x, y };
  }

  private dodgeDir(w: World, c: CreatureState, avoid: { x: number; y: number }) {
    const dodgeSkill = 0.12 + this.skill * 0.6;
    for (const p of w.state.projectiles) {
      if (p.team === c.team || p.lob) continue;
      const d = dist(p.x, p.y, c.x, c.y);
      if (d > 260) continue;
      const sp = Math.hypot(p.vx, p.vy) || 1;
      const t = Math.min(0.45, d / sp);
      const fx = p.x + p.vx * t;
      const fy = p.y + p.vy * t;
      if (pointSegDist(c.x, c.y, p.x, p.y, fx, fy) > c.radius + p.r + 6) continue;
      if (this.dodgeCheck.has(p.id)) continue;
      this.dodgeCheck.add(p.id);
      if (this.dodgeCheck.size > 200) this.dodgeCheck.clear();
      if (!this.rng.chance(dodgeSkill)) continue;
      const side = this.rng.chance(0.5) ? 1 : -1;
      return norm(-p.vy * side, p.vx * side);
    }
    const inside = w.state.zones.find((z) => z.kind === 'telegraph' && z.team !== c.team && z.time < 0.45 && dist(z.x, z.y, c.x, c.y) < z.r + c.radius);
    if (inside && avoid.x * avoid.x + avoid.y * avoid.y > 0.01 && this.rng.chance(dodgeSkill)) return norm(avoid.x, avoid.y);
    return null;
  }
}
