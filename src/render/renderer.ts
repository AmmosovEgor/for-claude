import { Rng, hashString } from '../core/rng';
import { clamp, dist } from '../core/math';
import { ELEMENTS } from '../data/elements';
import { getBiome } from '../data/biomes';
import { getMove } from '../data/moves';
import { MODIFIERS } from '../data/modifiers';
import { getSpecies } from '../data/species';
import type { CreatureState, SimEvent, WorldState } from '../sim/types';
import { isActive } from '../sim/world';
import { drawCreature } from './creatureArt';
import { Particles } from './particles';
import { getSettings } from '../game/settings';

const BORDER = 150;
const VIEW_W = 1180;
const VIEW_H = 760;

export interface Camera {
  x: number;
  y: number;
  scale: number;
}

export class Renderer {
  ctx: CanvasRenderingContext2D;
  cam: Camera = { x: 700, y: 450, scale: 1 };
  particles = new Particles();
  private ground: HTMLCanvasElement | null = null;
  private groundFor = '';
  private dark: HTMLCanvasElement = document.createElement('canvas');
  /** CSS overlay for soft weather light (composited by the browser, not redrawn per frame). */
  private overlay: HTMLDivElement;
  private overlayKey = '';
  private glowSprites = new Map<string, HTMLCanvasElement>();
  private shake = 0;
  private flash = 0;
  private flashColor = '#fff';
  private t = 0;
  private weatherParts: { x: number; y: number; s: number; v: number }[] = [];
  private cw = 0;
  private ch = 0;
  private dpr = 1;
  localSlot: string | null = null;
  /** Team of the local player (allies vs enemies colours); updated every frame. */
  private myTeam = 0;

  constructor(public canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
    this.overlay = document.createElement('div');
    this.overlay.className = 'wfx';
    canvas.insertAdjacentElement('afterend', this.overlay);
    for (let i = 0; i < 160; i++) this.weatherParts.push({ x: Math.random(), y: Math.random(), s: Math.random(), v: 0.6 + Math.random() * 0.6 });
  }

  resize() {
    this.dpr = Math.min(1.5, window.devicePixelRatio || 1);
    const r = this.canvas.getBoundingClientRect();
    this.cw = Math.max(1, r.width);
    this.ch = Math.max(1, r.height);
    this.canvas.width = Math.round(this.cw * this.dpr);
    this.canvas.height = Math.round(this.ch * this.dpr);
    this.dark.width = Math.max(1, Math.round(this.cw / 4));
    this.dark.height = Math.max(1, Math.round(this.ch / 4));
  }

  /** Remove DOM the renderer owns (the weather overlay). */
  dispose() {
    this.overlay.remove();
  }

  screenToWorld(sx: number, sy: number) {
    return {
      x: (sx - this.cw / 2) / this.cam.scale + this.cam.x,
      y: (sy - this.ch / 2) / this.cam.scale + this.cam.y,
    };
  }

  worldToScreen(x: number, y: number) {
    return { x: (x - this.cam.x) * this.cam.scale + this.cw / 2, y: (y - this.cam.y) * this.cam.scale + this.ch / 2 };
  }

  // ------------------------------------------------------------------
  // Events -> particles / juice
  // ------------------------------------------------------------------
  handleEvents(events: SimEvent[], s: WorldState) {
    const P = this.particles;
    const local = this.localSlot;
    const isLocal = (id: number) => s.creatures.find((c) => c.id === id)?.slotId === local;
    for (const e of events) {
      switch (e.t) {
        case 'damage': {
          if (e.dot) {
            if (Math.random() < 0.12) P.text(e.x, e.y, String(Math.round(e.amount)), '#ffb0a0');
            break;
          }
          const col = e.crit ? '#ffe14d' : e.eff > 1.1 ? '#ff7a5c' : e.eff < 0.9 ? '#b8b8c8' : '#ffffff';
          P.text(e.x, e.y - 6, `${Math.round(e.amount)}${e.crit ? '!' : ''}`, col, e.crit || e.eff > 1.1);
          if (e.eff > 1.1 && Math.random() < 0.5) P.text(e.x, e.y - 28, 'Сверхэффективно!', '#ffcf6b');
          P.burst(e.x, e.y + 10, e.element, e.crit ? 5 : 2, 140, 4);
          if (isLocal(e.target)) this.shake = Math.max(this.shake, Math.min(14, 3 + e.amount * 0.15));
          break;
        }
        case 'heal':
          P.text(e.x, e.y - 30, `+${Math.round(e.amount)}`, '#7dff8a');
          for (let i = 0; i < 3; i++) P.add({ x: e.x + (Math.random() - 0.5) * 30, y: e.y, vy: -60 - Math.random() * 40, life: 0.7, size: 4, color: '#9dff9d', kind: 'glow' });
          break;
        case 'faint':
          P.burst(e.x, e.y, 'neutral', 12, 220, 5);
          P.add({ x: e.x, y: e.y, life: 0.6, size: 60, color: '#ffffff', kind: 'ring' });
          this.shake = Math.max(this.shake, 8);
          break;
        case 'spawn':
          P.add({ x: e.x, y: e.y, life: 0.5, size: 50, color: '#ffffff', kind: 'ring' });
          P.burst(e.x, e.y, 'neutral', 6, 160, 4);
          break;
        case 'melee':
          P.add({ x: e.x, y: e.y, life: 0.18, size: e.reach * 0.85, color: ELEMENTS[e.element].glow, kind: 'slash', a: e.angle, a2: e.arc });
          break;
        case 'nova':
          P.add({ x: e.x, y: e.y, life: 0.45, size: e.r, color: ELEMENTS[e.element].color, kind: 'ring' });
          P.burst(e.x, e.y, e.element, 8, e.r * 2, 5);
          break;
        case 'beam':
          P.add({ x: e.x, y: e.y, x2: e.x2, y2: e.y2, life: 0.25, size: e.w * 1.3, color: ELEMENTS[e.element].color, kind: 'beam' });
          break;
        case 'explode':
          P.add({ x: e.x, y: e.y, life: 0.4, size: e.r, color: ELEMENTS[e.element].glow, kind: 'ring' });
          P.burst(e.x, e.y, e.element, 10, e.r * 2.2, 6);
          for (let i = 0; i < 2; i++) P.add({ x: e.x + (Math.random() - 0.5) * e.r, y: e.y + (Math.random() - 0.5) * e.r, vy: -30, life: 0.9, size: 14, color: '#555', kind: 'smoke' });
          this.shake = Math.max(this.shake, Math.min(10, e.r / 12));
          break;
        case 'projHit':
          P.burst(e.x, e.y, e.element, 2, 90, 3);
          break;
        case 'reaction':
          P.text(e.x, e.y - 50, e.text, '#9ff3ff', true);
          break;
        case 'lightning':
          P.add({ x: e.x, y: e.y, life: 0.25, size: 3, color: '#fff27a', kind: 'bolt' });
          this.flash = 0.35;
          this.flashColor = '#fff7c0';
          this.shake = Math.max(this.shake, 6);
          break;
        case 'potion':
          P.add({ x: e.fromX, y: e.fromY, x2: s.creatures.find((c) => c.id === e.target)?.x ?? e.fromX, y2: s.creatures.find((c) => c.id === e.target)?.y ?? e.fromY, life: 0.5, size: 1, color: '#ff6fa8', kind: 'bottle' });
          break;
        case 'laststand':
          this.flash = 0.5;
          this.flashColor = '#ffe0a0';
          break;
        case 'dash': {
          const c = s.creatures.find((x) => x.id === e.source);
          if (c) for (let i = 0; i < 3; i++) P.add({ x: c.x, y: c.y + c.radius * 0.6, vx: (Math.random() - 0.5) * 80, vy: (Math.random() - 0.5) * 40, life: 0.4, size: 8, color: '#ddd', kind: 'smoke' });
          break;
        }
        case 'gust':
          this.flash = 0.12;
          this.flashColor = '#e8fff5';
          break;
      }
    }
  }

  // ------------------------------------------------------------------
  // Frame
  // ------------------------------------------------------------------
  render(s: WorldState, dt: number) {
    const ctx = this.ctx;
    this.t += dt;
    this.particles.update(dt);
    const a = s.arena;
    this.myTeam = s.slots.find((x) => x.id === this.localSlot)?.team ?? 0;
    const key = `${a.biome}:${a.decoSeed}`;
    if (this.groundFor !== key) {
      this.ground = this.buildGround(s);
      this.groundFor = key;
    }

    // Camera
    const me = s.creatures.find((c) => c.slotId === this.localSlot && isActive(c)) ?? s.creatures.find((c) => c.slotId === this.localSlot && c.alive);
    const scale = Math.min(this.cw / VIEW_W, this.ch / VIEW_H) * 1.0;
    this.cam.scale = scale;
    const tx = me ? me.x : a.w / 2;
    const ty = me ? me.y : a.h / 2;
    const halfW = this.cw / 2 / scale;
    const minX = Math.min(halfW - BORDER * 0.6, a.w / 2);
    const maxX = Math.max(a.w - halfW + BORDER * 0.6, a.w / 2);
    // Leave room so both trainers' platforms stay visible above/below the HUD.
    const minY = Math.min(-66 - 20 + (this.ch / 2 - 130) / scale, a.h / 2);
    const maxY = Math.max(a.h + 66 + 20 - (this.ch / 2 - 170) / scale, a.h / 2);
    const k = Math.min(1, dt * 7);
    this.cam.x += (clamp(tx, minX, maxX) - this.cam.x) * k;
    this.cam.y += (clamp(ty, minY, maxY) - this.cam.y) * k;
    this.shake *= Math.pow(0.02, dt);

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = '#121018';
    ctx.fillRect(0, 0, this.cw, this.ch);
    ctx.save();
    const shake = getSettings().shake ? this.shake : 0;
    const sx = (Math.random() - 0.5) * shake;
    const sy = (Math.random() - 0.5) * shake;
    ctx.translate(this.cw / 2 + sx, this.ch / 2 + sy);
    ctx.scale(scale, scale);
    ctx.translate(-this.cam.x, -this.cam.y);

    if (this.ground) ctx.drawImage(this.ground, -BORDER, -BORDER);
    this.drawDynamicTerrain(s);
    this.drawZones(s);
    this.drawEntities(s);
    this.drawProjectiles(s);
    this.particles.draw(ctx);
    this.drawOverlays(s);
    ctx.restore();

    this.drawWeather(s, dt);
    this.drawDarkness(s);
    if (this.flash > 0) {
      ctx.globalAlpha = Math.min(0.6, this.flash);
      ctx.fillStyle = this.flashColor;
      ctx.fillRect(0, 0, this.cw, this.ch);
      ctx.globalAlpha = 1;
      this.flash -= dt * 1.6;
    }
  }

  // ------------------------------------------------------------------
  // Ground
  // ------------------------------------------------------------------
  private buildGround(s: WorldState): HTMLCanvasElement {
    const a = s.arena;
    const b = getBiome(a.biome);
    const cv = document.createElement('canvas');
    cv.width = a.w + BORDER * 2;
    cv.height = a.h + BORDER * 2;
    const g = cv.getContext('2d')!;
    const rng = new Rng(a.decoSeed);
    // Outside (stands)
    g.fillStyle = '#2a2638';
    g.fillRect(0, 0, cv.width, cv.height);
    g.fillStyle = '#332e45';
    for (let i = 0; i < 70; i++) g.fillRect(rng.range(0, cv.width), rng.range(0, cv.height), rng.range(20, 60), rng.range(6, 12));
    g.translate(BORDER, BORDER);
    // Floor
    const grad = g.createLinearGradient(0, 0, 0, a.h);
    grad.addColorStop(0, b.ground[0]);
    grad.addColorStop(1, b.ground[1]);
    g.fillStyle = grad;
    g.fillRect(0, 0, a.w, a.h);
    for (let i = 0; i < 260; i++) {
      g.fillStyle = i % 2 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.05)';
      g.beginPath();
      g.ellipse(rng.range(0, a.w), rng.range(0, a.h), rng.range(10, 60), rng.range(6, 30), rng.range(0, 3), 0, Math.PI * 2);
      g.fill();
    }
    if (a.biome === 'hall') {
      g.strokeStyle = 'rgba(120,100,160,0.25)';
      g.lineWidth = 2;
      for (let x = 0; x <= a.w; x += 100) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, a.h); g.stroke(); }
      for (let y = 0; y <= a.h; y += 100) { g.beginPath(); g.moveTo(0, y); g.lineTo(a.w, y); g.stroke(); }
      g.strokeStyle = 'rgba(200,170,80,0.6)';
      g.lineWidth = 6;
      g.beginPath();
      g.arc(a.w / 2, a.h / 2, 150, 0, Math.PI * 2);
      g.stroke();
    }
    // Static terrain
    for (const t of a.terrain) {
      if (t.kind === 'water') continue;
      drawTerrainPatch(g, t.kind, t.x, t.y, t.r, rng);
    }
    // Decorations
    for (let i = 0; i < 180; i++) {
      const x = rng.range(10, a.w - 10);
      const y = rng.range(10, a.h - 10);
      drawDeco(g, rng.pick(b.decoKinds), x, y, b.deco, rng);
    }
    // Center line & spawn circles
    g.strokeStyle = 'rgba(255,255,255,0.18)';
    g.lineWidth = 4;
    g.setLineDash([18, 14]);
    g.beginPath();
    g.moveTo(40, a.h / 2);
    g.lineTo(a.w - 40, a.h / 2);
    g.stroke();
    g.setLineDash([]);
    g.beginPath();
    g.arc(a.w / 2, a.h / 2, 80, 0, Math.PI * 2);
    g.stroke();
    // Walls
    g.lineWidth = 18;
    g.strokeStyle = 'rgba(20,16,30,0.55)';
    g.strokeRect(-9, -9, a.w + 18, a.h + 18);
    g.lineWidth = 6;
    g.strokeStyle = 'rgba(255,255,255,0.25)';
    g.strokeRect(-2, -2, a.w + 4, a.h + 4);
    // Trainer platforms
    for (const y of [-BORDER / 2 + 14, a.h + BORDER / 2 - 14]) {
      g.fillStyle = 'rgba(255,255,255,0.06)';
      g.fillRect(30, y - 34, a.w - 60, 68);
    }
    return cv;
  }

  private drawDynamicTerrain(s: WorldState) {
    const ctx = this.ctx;
    for (const t of s.arena.terrain) {
      const r = t.r * (t.scale ?? 1);
      if (t.kind === 'water') {
        ctx.fillStyle = 'rgba(40,130,230,0.55)';
        ctx.beginPath();
        ctx.arc(t.x, t.y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(200,240,255,0.6)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(t.x, t.y, r * (0.92 + Math.sin(this.t * 2 + t.x) * 0.04), 0, Math.PI * 2);
        ctx.stroke();
      } else if (t.kind === 'lava') {
        const p = 0.5 + Math.sin(this.t * 2.5 + t.y) * 0.5;
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = `rgba(255,${110 + p * 60},30,${0.15 + p * 0.12})`;
        ctx.beginPath();
        ctx.arc(t.x, t.y, r * 0.9, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalCompositeOperation = 'source-over';
        if (Math.random() < 0.02) this.particles.add({ x: t.x + (Math.random() - 0.5) * r, y: t.y + (Math.random() - 0.5) * r, vy: -50, life: 0.8, size: 4, color: '#ffb347', kind: 'glow' });
      }
    }
  }

  // ------------------------------------------------------------------
  // Zones
  // ------------------------------------------------------------------
  private drawZones(s: WorldState) {
    const ctx = this.ctx;
    for (const z of s.zones) {
      const col = ELEMENTS[z.element].color;
      if (z.kind === 'telegraph') {
        const prog = 1 - z.time / z.total;
        const envCol = z.team < 0 ? '#ff3b3b' : z.team === this.myTeam ? '#5cf28a' : col;
        ctx.fillStyle = hexA(envCol, 0.12 + prog * 0.18);
        ctx.beginPath();
        ctx.arc(z.x, z.y, z.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = hexA(col, 0.35);
        ctx.beginPath();
        ctx.arc(z.x, z.y, z.r * prog, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = hexA(envCol, 0.9);
        ctx.lineWidth = 3;
        ctx.setLineDash([10, 6]);
        ctx.beginPath();
        ctx.arc(z.x, z.y, z.r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        if (z.visual === 'rockfall' || z.visual === 'stone') {
          const h = (1 - prog) * 300;
          ctx.fillStyle = 'rgba(0,0,0,0.25)';
          ctx.beginPath();
          ctx.ellipse(z.x, z.y, 18 * prog + 6, 9 * prog + 3, 0, 0, Math.PI * 2);
          ctx.fill();
          if (z.visual === 'rockfall') {
            ctx.fillStyle = '#8a7058';
            ctx.beginPath();
            ctx.arc(z.x, z.y - h, 16, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        if (z.visual === 'fire' && z.moveId === 'meteor') {
          const h = (1 - prog) * 500;
          ctx.globalCompositeOperation = 'lighter';
          ctx.fillStyle = 'rgba(255,140,40,0.9)';
          ctx.beginPath();
          ctx.arc(z.x + h * 0.4, z.y - h, 26, 0, Math.PI * 2);
          ctx.fill();
          ctx.globalCompositeOperation = 'source-over';
        }
        continue;
      }
      if (z.kind === 'pickup') {
        const p = 1 + Math.sin(this.t * 4) * 0.1;
        ctx.save();
        ctx.translate(z.x, z.y);
        ctx.scale(p, p);
        for (let i = 0; i < 6; i++) {
          ctx.rotate(Math.PI / 3);
          ctx.fillStyle = '#ff9fd0';
          ctx.beginPath();
          ctx.ellipse(0, -10, 6, 10, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = '#ffe14d';
        ctx.beginPath();
        ctx.arc(0, 0, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        continue;
      }
      // field
      const fade = Math.min(1, z.time * 2) * Math.min(1, (z.total - z.time) * 4);
      ctx.save();
      ctx.globalAlpha = fade;
      const g = ctx.createRadialGradient(z.x, z.y, z.r * 0.2, z.x, z.y, z.r);
      const fcol = z.visual === 'miasma' ? '#8a4dff' : z.visual === 'lava' ? '#ff6a2b' : col;
      g.addColorStop(0, hexA(fcol, 0.4));
      g.addColorStop(1, hexA(fcol, 0.1));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(z.x, z.y, z.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = hexA(fcol, 0.7);
      ctx.lineWidth = 2;
      ctx.stroke();
      if (z.visual === 'whirl' || z.visual === 'hurricane') {
        ctx.strokeStyle = 'rgba(255,255,255,0.5)';
        ctx.lineWidth = 3;
        for (let i = 0; i < 3; i++) {
          ctx.beginPath();
          ctx.arc(z.x, z.y, z.r * (0.3 + i * 0.25), this.t * 4 + i * 2, this.t * 4 + i * 2 + 2.2);
          ctx.stroke();
        }
      }
      if (Math.random() < 0.07) {
        const a = Math.random() * Math.PI * 2;
        const rr = Math.random() * z.r;
        this.particles.add({ x: z.x + Math.cos(a) * rr, y: z.y + Math.sin(a) * rr, vy: -40, life: 0.6, size: 4, color: ELEMENTS[z.element].glow, kind: z.element === 'flora' ? 'leaf' : 'glow', a: a });
      }
      ctx.restore();
    }
  }

  // ------------------------------------------------------------------
  // Entities
  // ------------------------------------------------------------------
  private drawEntities(s: WorldState) {
    const ctx = this.ctx;
    type Item = { y: number; draw: () => void };
    const items: Item[] = [];
    for (const o of s.arena.obstacles) items.push({ y: o.y + (o.solid ? o.r * 0.3 : -999), draw: () => this.drawObstacle(o.kind, o.x, o.y, o.r, s) });
    for (const c of s.creatures) {
      if (!c.alive && s.time - c.deathTime > 0.8 && s.phase !== 'intro') continue;
      if (c.spawnDelay > 0) continue;
      items.push({ y: c.y, draw: () => this.drawCreatureEntity(c, s) });
    }
    for (const sl of s.slots) {
      const tr = sl.trainer;
      if (!tr) continue;
      items.push({ y: tr.y, draw: () => this.drawTrainer(tr.x, tr.y, tr.look, sl.team, tr.name, tr.shout, sl.id === this.localSlot) });
    }
    items.sort((a, b) => a.y - b.y);
    for (const it of items) it.draw();
    ctx.globalAlpha = 1;
  }

  private drawObstacle(kind: string, x: number, y: number, r: number, s: WorldState) {
    const ctx = this.ctx;
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath();
    ctx.ellipse(x, y + r * 0.55, r * 1.05, r * 0.45, 0, 0, Math.PI * 2);
    ctx.fill();
    const seed = hashString(`${x}|${y}`);
    switch (kind) {
      case 'tree': {
        ctx.fillStyle = '#6b4a2a';
        ctx.fillRect(x - r * 0.22, y - r * 0.4, r * 0.44, r * 0.9);
        const cols = ['#2f7f3a', '#3d9a48', '#4fb058'];
        for (let i = 0; i < 3; i++) {
          ctx.fillStyle = cols[i];
          ctx.beginPath();
          ctx.arc(x + Math.sin(seed + i * 2) * r * 0.35, y - r * 0.9 - i * r * 0.25, r * (1.05 - i * 0.2), 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }
      case 'bush': {
        const inside = s.creatures.some((c) => isActive(c) && dist(c.x, c.y, x, y) < r);
        ctx.globalAlpha = inside ? 0.55 : 1;
        for (let i = 0; i < 5; i++) {
          ctx.fillStyle = i % 2 ? '#3f9a40' : '#358a38';
          ctx.beginPath();
          ctx.arc(x + Math.cos(i * 1.3 + seed) * r * 0.5, y + Math.sin(i * 1.3 + seed) * r * 0.35 - r * 0.1, r * 0.55, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
        break;
      }
      case 'pillar': {
        const g = ctx.createLinearGradient(x - r, 0, x + r, 0);
        g.addColorStop(0, '#b8b0c8');
        g.addColorStop(0.5, '#eee8f6');
        g.addColorStop(1, '#9890a8');
        ctx.fillStyle = g;
        ctx.fillRect(x - r * 0.8, y - r * 2.1, r * 1.6, r * 2.3);
        ctx.fillStyle = '#d8d0e6';
        ctx.fillRect(x - r, y - r * 2.3, r * 2, r * 0.35);
        ctx.fillRect(x - r, y, r * 2, r * 0.3);
        break;
      }
      case 'crystal':
      case 'ice': {
        const col = kind === 'ice' ? '#bfeaff' : '#c9a8ff';
        ctx.fillStyle = col;
        ctx.strokeStyle = 'rgba(255,255,255,0.8)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x - r, y + r * 0.3);
        ctx.lineTo(x - r * 0.5, y - r * 1.4);
        ctx.lineTo(x + r * 0.1, y - r * 0.7);
        ctx.lineTo(x + r * 0.5, y - r * 1.7);
        ctx.lineTo(x + r, y + r * 0.3);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        break;
      }
      case 'coral': {
        ctx.strokeStyle = '#ff7aa0';
        ctx.lineWidth = r * 0.3;
        ctx.lineCap = 'round';
        for (let i = -1; i <= 1; i++) {
          ctx.beginPath();
          ctx.moveTo(x, y + r * 0.3);
          ctx.quadraticCurveTo(x + i * r * 0.6, y - r * 0.5, x + i * r * 0.8, y - r * 1.2);
          ctx.stroke();
        }
        break;
      }
      case 'grave': {
        ctx.fillStyle = '#6a6480';
        ctx.beginPath();
        ctx.moveTo(x - r * 0.8, y + r * 0.4);
        ctx.lineTo(x - r * 0.8, y - r);
        ctx.arc(x, y - r, r * 0.8, Math.PI, 0);
        ctx.lineTo(x + r * 0.8, y + r * 0.4);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#8a4dff';
        ctx.globalAlpha = 0.5 + Math.sin(this.t * 2 + x) * 0.3;
        ctx.fillRect(x - 2, y - r * 1.2, 4, r * 0.9);
        ctx.fillRect(x - r * 0.35, y - r * 0.95, r * 0.7, 4);
        ctx.globalAlpha = 1;
        break;
      }
      default: {
        // rock
        const r2 = new Rng(seed);
        ctx.fillStyle = '#7d7a86';
        ctx.beginPath();
        const n = 7;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2;
          const rr = r * r2.range(0.8, 1.1);
          const px = x + Math.cos(a) * rr;
          const py = y - r * 0.35 + Math.sin(a) * rr * 0.8;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.18)';
        ctx.beginPath();
        ctx.ellipse(x - r * 0.25, y - r * 0.7, r * 0.45, r * 0.25, -0.3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  private drawCreatureEntity(c: CreatureState, s: WorldState) {
    const ctx = this.ctx;
    const sp = getSpecies(c.speciesId);
    const isMe = c.slotId === this.localSlot;
    let alpha = 1;
    let scale = 1;
    if (!c.alive) {
      const k = clamp((s.time - c.deathTime) / 0.8, 0, 1);
      alpha = 1 - k;
      scale = 1 - k * 0.4;
    } else if (c.age < 0.35) scale = 0.3 + (c.age / 0.35) * 0.7;
    if (c.invuln > 0 && c.dashTime <= 0 && c.alive && c.age > 0.6) alpha *= 0.55 + Math.sin(this.t * 40) * 0.25;

    // Shadow
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath();
    ctx.ellipse(c.x, c.y + c.radius * 0.85, c.radius * 1.05 * scale, c.radius * 0.38 * scale, 0, 0, Math.PI * 2);
    ctx.fill();

    // Team ring
    if (c.alive) {
      ctx.strokeStyle = isMe ? 'rgba(120,255,160,0.9)' : c.team === this.myTeam ? 'rgba(120,220,255,0.7)' : c.boss ? 'rgba(255,200,60,0.9)' : 'rgba(255,90,90,0.7)';
      ctx.lineWidth = isMe ? 3 : 2;
      ctx.beginPath();
      ctx.ellipse(c.x, c.y + c.radius * 0.85, c.radius * 1.15, c.radius * 0.45, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    // Dash afterimage
    if (c.dashTime > 0) {
      ctx.save();
      ctx.globalAlpha = 0.3;
      ctx.translate(c.x - c.vx * 0.04, c.y - c.vy * 0.04);
      drawCreature(ctx, sp.art, c.radius, { flip: Math.cos(c.facing) < 0, t: this.t, moving: true, tint: '#ffffff' });
      ctx.restore();
    }

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(c.x, c.y);
    ctx.scale(scale, scale);
    const flip = Math.cos(c.facing) < 0;
    const squash = c.hitFlash > 0 ? 0.12 : c.cast ? 0.08 * Math.sin(this.t * 30) : 0;
    const frozen = c.mods.some((m) => m.id === 'frozen');
    drawCreature(ctx, sp.art, c.radius, { flip, t: frozen || c.stun > 0 ? 0.3 : this.t + c.id, moving: c.moving && !frozen, squash });
    if (c.hitFlash > 0) {
      ctx.globalAlpha = alpha * Math.min(1, c.hitFlash * 8);
      drawCreature(ctx, sp.art, c.radius, { flip, t: this.t + c.id, moving: c.moving, squash, tint: '#ffffff' });
      ctx.globalAlpha = alpha;
    }
    if (frozen) {
      ctx.fillStyle = 'rgba(170,230,255,0.45)';
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.rect(-c.radius * 1.2, -c.radius * 1.3, c.radius * 2.4, c.radius * 2.3);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();

    if (!c.alive) return;
    // Status effects visuals
    const hasMod = (id: string) => c.mods.some((m) => m.id === id);
    if (hasMod('burn') && Math.random() < 0.12) this.particles.add({ x: c.x + (Math.random() - 0.5) * c.radius * 1.4, y: c.y, vy: -70, life: 0.5, size: 5, color: '#ff8a3d', kind: 'glow' });
    if (hasMod('wet') && Math.random() < 0.05) this.particles.add({ x: c.x + (Math.random() - 0.5) * c.radius * 1.4, y: c.y - c.radius, vy: 60, life: 0.5, size: 3, color: '#6fc8ff', kind: 'dot' });
    if (hasMod('curse') && Math.random() < 0.06) this.particles.add({ x: c.x + (Math.random() - 0.5) * c.radius * 1.4, y: c.y, vy: -40, life: 0.8, size: 6, color: '#7b4dd6', kind: 'smoke' });
    if (hasMod('buff_cheer') && Math.random() < 0.04) this.particles.add({ x: c.x + (Math.random() - 0.5) * c.radius * 2, y: c.y, vy: -60, life: 0.6, size: 4, color: '#ffe14d', kind: 'glow' });
    if (c.root > 0) {
      ctx.strokeStyle = '#3f9a3a';
      ctx.lineWidth = 4;
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + 0.4;
        ctx.beginPath();
        ctx.moveTo(c.x + Math.cos(a) * c.radius * 1.2, c.y + c.radius * 0.8);
        ctx.quadraticCurveTo(c.x + Math.cos(a) * c.radius * 0.3, c.y, c.x + Math.cos(a) * c.radius * 0.6, c.y - c.radius * 0.4);
        ctx.stroke();
      }
    }
    if (c.stun > 0 && !frozen) {
      for (let i = 0; i < 3; i++) {
        const a = this.t * 6 + (i * Math.PI * 2) / 3;
        ctx.fillStyle = '#ffe14d';
        ctx.font = '14px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('★', c.x + Math.cos(a) * c.radius, c.y - c.radius * 1.5 + Math.sin(a) * 5);
      }
    }
    if (c.shield > 0) {
      ctx.strokeStyle = 'rgba(160,220,255,0.75)';
      ctx.fillStyle = 'rgba(160,220,255,0.12)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(c.x, c.y, c.radius * 1.45, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    // Cast windup ring
    if (c.cast) {
      const k = 1 - c.cast.time / c.cast.total;
      const mv = c.moves[c.cast.slot].id ? getMove(c.moves[c.cast.slot].id!) : null;
      ctx.strokeStyle = mv ? ELEMENTS[mv.element].glow : '#fff';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(c.x, c.y, c.radius * 1.6, -Math.PI / 2, -Math.PI / 2 + k * Math.PI * 2);
      ctx.stroke();
    }
    // HP bar
    const w = Math.max(44, c.radius * 2.6);
    const by = c.y - c.radius * 1.55 - 12;
    const frac = clamp(c.hp / c.maxHp, 0, 1);
    ctx.fillStyle = 'rgba(15,12,25,0.85)';
    roundRectPath(ctx, c.x - w / 2 - 2, by - 2, w + 4, 9, 4);
    ctx.fill();
    ctx.fillStyle = isMe ? '#5cf28a' : c.team === this.myTeam ? '#5cc8f2' : frac > 0.5 ? '#ff5a5a' : frac > 0.25 ? '#ff9a3d' : '#ff3030';
    roundRectPath(ctx, c.x - w / 2, by, w * frac, 5, 2.5);
    ctx.fill();
    if (c.shield > 0) {
      ctx.fillStyle = 'rgba(220,240,255,0.9)';
      ctx.fillRect(c.x - w / 2, by, w * clamp(c.shield / c.maxHp, 0, 1), 2);
    }
    if (!isMe) {
      ctx.font = '700 11px "Nunito", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = c.boss ? '#ffd86b' : 'rgba(255,255,255,0.9)';
      ctx.strokeStyle = 'rgba(15,12,25,0.8)';
      ctx.lineWidth = 3;
      const label = `${c.name} ур.${c.level}`;
      ctx.strokeText(label, c.x, by - 5);
      ctx.fillText(label, c.x, by - 5);
    }
    // Status icons
    const icons = c.mods.filter((m) => {
      const d = MODIFIERS[m.id];
      return d && (d.category === 'status' || d.category === 'buff') && m.time > 0;
    });
    if (icons.length) {
      ctx.font = '12px sans-serif';
      ctx.textAlign = 'center';
      const n = Math.min(5, icons.length);
      for (let i = 0; i < n; i++) ctx.fillText(MODIFIERS[icons[i].id].icon, c.x - ((n - 1) * 14) / 2 + i * 14, by + 22 + c.radius * 2.6);
    }
  }

  private drawTrainer(x: number, y: number, look: number, team: number, name: string, shout: string | null, me: boolean) {
    const ctx = this.ctx;
    const r = new Rng(look * 7919 + 13);
    const skin = r.pick(['#f5d0b0', '#e8b890', '#c68c5e', '#8a5a3a', '#f8dcc8']);
    const hair = r.pick(['#2a1a10', '#6a3a1a', '#d8a040', '#c03030', '#3040a0', '#f0f0f0', '#202020', '#8a50c0']);
    const shirt = r.pick(['#e04848', '#3a7ae0', '#40b060', '#f0a020', '#8a50c0', '#20a0a0', '#f06090', '#404050']);
    const pants = r.pick(['#303048', '#4a3a2a', '#2a4a6a', '#5a5a5a']);
    const cap = r.chance(0.6);
    const bob = Math.sin(this.t * 4 + look) * 1.5;
    ctx.save();
    ctx.translate(x, y + bob);
    const s = 1.25;
    ctx.scale(s, s);
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.ellipse(0, 20, 14, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = pants;
    ctx.fillRect(-7, 6, 6, 14);
    ctx.fillRect(1, 6, 6, 14);
    ctx.fillStyle = shirt;
    roundRectPath(ctx, -10, -10, 20, 19, 5);
    ctx.fill();
    ctx.fillStyle = skin;
    ctx.beginPath();
    ctx.arc(0, -18, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = hair;
    ctx.beginPath();
    ctx.arc(0, -20, 9.5, Math.PI, Math.PI * 2);
    ctx.fill();
    if (cap) {
      ctx.fillStyle = shirt;
      ctx.beginPath();
      ctx.arc(0, -21, 9.5, Math.PI, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(team === 0 ? -2 : -12, -22, 14, 3);
    }
    ctx.fillStyle = '#1c1a28';
    if (team === 0) {
      ctx.fillRect(-4, -23 + 6, 2, 2);
      ctx.fillRect(2, -23 + 6, 2, 2);
    } else {
      ctx.fillRect(-4, -17, 2, 2);
      ctx.fillRect(2, -17, 2, 2);
    }
    ctx.restore();
    ctx.font = '700 12px "Nunito", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(15,12,25,0.85)';
    ctx.fillStyle = me ? '#9dffb8' : team === this.myTeam ? '#a8e4ff' : '#ffb0b0';
    ctx.strokeText(name, x, y + 42);
    ctx.fillText(name, x, y + 42);
    if (shout) {
      ctx.font = '800 14px "Nunito", system-ui, sans-serif';
      const w = ctx.measureText(shout).width + 18;
      const bx = x - w / 2;
      const byy = y - 64;
      ctx.fillStyle = 'rgba(255,255,255,0.95)';
      roundRectPath(ctx, bx, byy, w, 26, 10);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(x - 6, byy + 26);
      ctx.lineTo(x, byy + 34);
      ctx.lineTo(x + 6, byy + 26);
      ctx.fill();
      ctx.fillStyle = '#1c1a28';
      ctx.fillText(shout, x, byy + 18);
    }
  }

  /** Pre-rendered soft glow per element (gradients are too costly to rebuild per projectile per frame). */
  private glowSprite(element: string): HTMLCanvasElement {
    let c = this.glowSprites.get(element);
    if (c) return c;
    c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d')!;
    const el = ELEMENTS[element as keyof typeof ELEMENTS];
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, hexA(el.glow, 0.9));
    gr.addColorStop(1, hexA(el.color, 0));
    g.fillStyle = gr;
    g.fillRect(0, 0, 64, 64);
    this.glowSprites.set(element, c);
    return c;
  }

  private drawProjectiles(s: WorldState) {
    const ctx = this.ctx;
    const trails = s.projectiles.length < 16;
    for (const p of s.projectiles) {
      const col = ELEMENTS[p.element].color;
      const glow = ELEMENTS[p.element].glow;
      if (p.lob) {
        const k = p.lob.t / p.lob.total;
        const h = Math.sin(k * Math.PI) * 120;
        ctx.fillStyle = 'rgba(0,0,0,0.3)';
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, 12, 5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = hexA(col, 0.6);
        ctx.setLineDash([6, 6]);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(p.lob.tx, p.lob.ty, p.explodeR, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = p.element === 'stone' ? '#8a7058' : col;
        ctx.beginPath();
        ctx.arc(p.x, p.y - h, 13, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#3a2a1a';
        ctx.lineWidth = 2;
        ctx.stroke();
        continue;
      }
      const a = Math.atan2(p.vy, p.vx);
      if (trails && Math.random() < 0.18) this.particles.add({ x: p.x, y: p.y, vx: -p.vx * 0.05, vy: -p.vy * 0.05, life: 0.22, size: p.r * 0.6, color: glow, kind: 'glow' });
      const gr = p.r * 2.2;
      ctx.globalCompositeOperation = 'lighter';
      ctx.drawImage(this.glowSprite(p.element), p.x - gr, p.y - gr, gr * 2, gr * 2);
      ctx.globalCompositeOperation = 'source-over';
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(a);
      switch (p.element) {
        case 'water':
          ctx.fillStyle = 'rgba(120,200,255,0.75)';
          ctx.beginPath();
          ctx.arc(0, 0, p.r, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = 'rgba(255,255,255,0.8)';
          ctx.beginPath();
          ctx.arc(-p.r * 0.3, -p.r * 0.35, p.r * 0.3, 0, Math.PI * 2);
          ctx.fill();
          break;
        case 'gale':
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(-p.r * 0.4, 0, p.r, -1.2, 1.2);
          ctx.stroke();
          if (p.r > 18) {
            for (let i = 0; i < 3; i++) {
              ctx.beginPath();
              ctx.arc(0, 0, p.r * (0.4 + i * 0.25), this.t * 8 + i, this.t * 8 + i + 3);
              ctx.stroke();
            }
          }
          break;
        case 'frost':
          ctx.fillStyle = '#e8fbff';
          ctx.beginPath();
          ctx.moveTo(p.r * 1.6, 0);
          ctx.lineTo(0, -p.r * 0.6);
          ctx.lineTo(-p.r * 1.2, 0);
          ctx.lineTo(0, p.r * 0.6);
          ctx.closePath();
          ctx.fill();
          break;
        case 'flora':
          ctx.fillStyle = '#5ad653';
          ctx.beginPath();
          ctx.ellipse(0, 0, p.r * 1.4, p.r * 0.6, 0, 0, Math.PI * 2);
          ctx.fill();
          break;
        default:
          ctx.fillStyle = col;
          ctx.beginPath();
          ctx.arc(0, 0, p.r, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(0, 0, p.r * 0.45, 0, Math.PI * 2);
          ctx.fill();
      }
      ctx.restore();
    }
  }

  private drawOverlays(s: WorldState) {
    const ctx = this.ctx;
    const me = s.creatures.find((c) => c.slotId === this.localSlot && isActive(c));
    if (me && s.phase === 'fight') {
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 8]);
      ctx.beginPath();
      ctx.moveTo(me.x, me.y);
      const d = Math.min(140, dist(me.x, me.y, me.aimX, me.aimY));
      ctx.lineTo(me.x + Math.cos(me.facing) * d, me.y + Math.sin(me.facing) * d);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.strokeStyle = 'rgba(255,255,255,0.7)';
      ctx.beginPath();
      ctx.arc(me.aimX, me.aimY, 9, 0, Math.PI * 2);
      ctx.moveTo(me.aimX - 14, me.aimY);
      ctx.lineTo(me.aimX - 5, me.aimY);
      ctx.moveTo(me.aimX + 5, me.aimY);
      ctx.lineTo(me.aimX + 14, me.aimY);
      ctx.stroke();
    }
  }

  // ------------------------------------------------------------------
  // Weather & light (screen space)
  // ------------------------------------------------------------------
  /**
   * Weather is split in two layers:
   *  - soft, low-frequency light (fog, sun glow, aurora, tints) lives in a CSS
   *    overlay (see weatherLayers) that the browser composites on the GPU, so it
   *    costs nothing per frame; fog drift is a CSS transform animation;
   *  - sharp detail (rain, snow, sand, wind lines) is batched into one canvas path.
   * Full-screen canvas gradients every frame were what made fog unplayable.
   */
  private drawWeather(s: WorldState, dt: number) {
    const ctx = this.ctx;
    const W = this.cw;
    const H = this.ch;
    const weather = s.env.weather;
    const dark = darknessLevel(s);
    const key = `${weather}|${s.env.timeOfDay}|${dark}`;
    if (key !== this.overlayKey) {
      this.overlayKey = key;
      // Light dimming needs no light holes: a flat CSS tint is enough.
      const tint = dark >= 0.04 && dark < DARK_LIGHTS ? `<i style="background:rgba(8,6,22,${dark.toFixed(2)})"></i>` : '';
      this.overlay.innerHTML = tint + weatherLayers(weather, s.env.timeOfDay);
    }

    // ---- sharp layer (batched) ----
    const parts = this.weatherParts;
    switch (weather) {
      case 'w_rain':
      case 'w_storm': {
        ctx.strokeStyle = 'rgba(180,210,255,0.45)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        for (let i = 0; i < 90; i++) {
          const p = parts[i];
          p.y += dt * 1.6 * p.v;
          p.x += dt * 0.25 * p.v;
          if (p.y > 1) { p.y -= 1; p.x = Math.random(); }
          if (p.x > 1) p.x -= 1;
          const x = p.x * W;
          const y = p.y * H;
          ctx.moveTo(x, y);
          ctx.lineTo(x + 6, y + 18);
        }
        ctx.stroke();
        break;
      }
      case 'w_snow':
      case 'w_aurora': {
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.beginPath();
        for (let i = 0; i < 90; i++) {
          const p = parts[i];
          p.y += dt * 0.12 * p.v;
          p.x += Math.sin(this.t + p.s * 10) * dt * 0.03;
          if (p.y > 1) { p.y -= 1; p.x = Math.random(); }
          if (p.x > 1) p.x -= 1;
          if (p.x < 0) p.x += 1;
          const r = 1.5 + p.s * 2.5;
          ctx.rect(p.x * W - r / 2, p.y * H - r / 2, r, r);
        }
        ctx.fill();
        break;
      }
      case 'w_sandstorm': {
        ctx.strokeStyle = 'rgba(240,200,130,0.5)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let i = 0; i < 70; i++) {
          const p = parts[i];
          p.x += dt * 0.8 * p.v;
          if (p.x > 1) { p.x -= 1; p.y = Math.random(); }
          ctx.moveTo(p.x * W, p.y * H);
          ctx.lineTo(p.x * W + 26, p.y * H + 2);
        }
        ctx.stroke();
        break;
      }
      case 'w_wind': {
        const a = s.vars.windA ?? 0;
        ctx.strokeStyle = 'rgba(255,255,255,0.35)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (let i = 0; i < 40; i++) {
          const p = parts[i];
          p.x = (p.x + Math.cos(a) * dt * 0.5 * p.v + 1) % 1;
          p.y = (p.y + Math.sin(a) * dt * 0.5 * p.v + 1) % 1;
          ctx.moveTo(p.x * W, p.y * H);
          ctx.lineTo(p.x * W + Math.cos(a) * 40, p.y * H + Math.sin(a) * 40);
        }
        ctx.stroke();
        break;
      }
    }
    if (s.vars.gustT && s.vars.gustT > 0) {
      ctx.strokeStyle = 'rgba(255,255,255,0.5)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      for (let i = 0; i < 30; i++) {
        const p = parts[i + 100];
        p.x = (p.x + (s.vars.gustX ?? 0) * dt * 1.2 + 1) % 1;
        p.y = (p.y + (s.vars.gustY ?? 0) * dt * 1.2 + 1) % 1;
        ctx.moveTo(p.x * W, p.y * H);
        ctx.lineTo(p.x * W + (s.vars.gustX ?? 0) * 60, p.y * H + (s.vars.gustY ?? 0) * 60);
      }
      ctx.stroke();
    }
  }

  /** Real darkness with light around creatures; only for night and very dark places. */
  private drawDarkness(s: WorldState) {
    const level = darknessLevel(s);
    if (level < DARK_LIGHTS) return;
    const d = this.dark;
    const g = d.getContext('2d')!;
    const k = d.width / Math.max(1, this.cw);
    g.globalCompositeOperation = 'source-over';
    g.clearRect(0, 0, d.width, d.height);
    g.fillStyle = `rgba(8,6,22,${level})`;
    g.fillRect(0, 0, d.width, d.height);
    g.globalCompositeOperation = 'destination-out';
    let budget = 24;
    const light = (x: number, y: number, r: number, strength = 1) => {
      if (budget-- <= 0) return;
      const p = this.worldToScreen(x, y);
      const rr = r * this.cam.scale * k;
      const px = p.x * k;
      const py = p.y * k;
      if (px + rr < 0 || py + rr < 0 || px - rr > d.width || py - rr > d.height) return;
      const gr = g.createRadialGradient(px, py, 0, px, py, rr);
      gr.addColorStop(0, `rgba(0,0,0,${strength})`);
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr;
      g.fillRect(px - rr, py - rr, rr * 2, rr * 2);
    };
    for (const c of s.creatures) {
      if (!isActive(c)) continue;
      light(c.x, c.y, c.slotId === this.localSlot ? 300 : 120, c.slotId === this.localSlot ? 1 : 0.8);
    }
    for (const sl of s.slots) if (sl.trainer) light(sl.trainer.x, sl.trainer.y, 90, 0.6);
    for (const t of s.arena.terrain) if (t.kind === 'lava') light(t.x, t.y, t.r * 1.6, 0.7);
    for (const z of s.zones) light(z.x, z.y, z.r * 1.2, 0.6);
    for (const p of s.projectiles) light(p.x, p.y, 70, 0.9);
    this.ctx.drawImage(d, 0, 0, this.cw, this.ch);
  }
}

/** Below this level darkness is a flat CSS tint; above it creatures carry their own light. */
const DARK_LIGHTS = 0.25;

function darknessLevel(s: WorldState): number {
  const b = getBiome(s.arena.biome);
  const level = b.dark + (s.env.timeOfDay === 'night' ? 0.42 : 0) + (s.env.weather === 'w_storm' ? 0.08 : 0);
  return Math.round(Math.min(0.78, level) * 100) / 100;
}

/** Static CSS layers for soft light. Animated only via transforms (GPU-composited). */
function weatherLayers(weather: string, tod: string): string {
  const l: string[] = [];
  if (tod === 'dawn') l.push('<i style="background:rgba(255,150,120,.1)"></i>');
  else if (tod === 'dusk') l.push('<i style="background:rgba(255,110,60,.12)"></i>');
  switch (weather) {
    case 'w_rain': l.push('<i style="background:rgba(40,60,100,.12)"></i>'); break;
    case 'w_storm': l.push('<i style="background:rgba(30,30,60,.22)"></i>'); break;
    case 'w_sandstorm': l.push('<i style="background:rgba(210,160,80,.2)"></i>'); break;
    case 'w_sun': l.push('<i style="background:radial-gradient(120% 120% at 85% -10%, rgba(255,230,150,.25), rgba(255,230,150,0) 70%)"></i>'); break;
    case 'w_fog':
      l.push(`<i class="fog"${tod === 'night' ? ' style="opacity:.45"' : ''}></i>`);
      break;
    case 'w_aurora': l.push('<i class="aurora"></i>'); break;
  }
  return l.join('');
}

function hexA(hex: string, a: number): string {
  if (hex.startsWith('rgb')) return hex;
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  r = Math.min(r, h / 2, Math.max(0, w / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawTerrainPatch(g: CanvasRenderingContext2D, kind: string, x: number, y: number, r: number, rng: Rng) {
  const blob = (col: string, rr: number) => {
    g.fillStyle = col;
    g.beginPath();
    const n = 12;
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2;
      const k = rr * (0.85 + 0.15 * Math.sin(i * 2.3 + x));
      const px = x + Math.cos(a) * k;
      const py = y + Math.sin(a) * k * 0.85;
      if (i === 0) g.moveTo(px, py);
      else g.lineTo(px, py);
    }
    g.closePath();
    g.fill();
  };
  switch (kind) {
    case 'lava':
      blob('#3a1a10', r * 1.08);
      blob('#ff5a1f', r);
      blob('#ffb347', r * 0.55);
      break;
    case 'ice':
      blob('rgba(200,240,255,0.85)', r);
      g.strokeStyle = 'rgba(255,255,255,0.8)';
      g.lineWidth = 2;
      for (let i = 0; i < 4; i++) {
        g.beginPath();
        g.moveTo(x + rng.range(-r, r) * 0.6, y + rng.range(-r, r) * 0.5);
        g.lineTo(x + rng.range(-r, r) * 0.6, y + rng.range(-r, r) * 0.5);
        g.stroke();
      }
      break;
    case 'mud':
      blob('rgba(80,55,35,0.75)', r);
      for (let i = 0; i < 5; i++) {
        g.fillStyle = 'rgba(40,25,15,0.4)';
        g.beginPath();
        g.arc(x + rng.range(-r, r) * 0.6, y + rng.range(-r, r) * 0.5, rng.range(4, 10), 0, Math.PI * 2);
        g.fill();
      }
      break;
    case 'grass':
      blob('rgba(40,110,40,0.25)', r);
      break;
    case 'sand':
      blob('rgba(240,210,150,0.35)', r);
      break;
    case 'snow':
      blob('rgba(255,255,255,0.7)', r);
      break;
  }
}

function drawDeco(g: CanvasRenderingContext2D, kind: string, x: number, y: number, col: string, rng: Rng) {
  switch (kind) {
    case 'grass':
      g.strokeStyle = col;
      g.lineWidth = 2;
      g.beginPath();
      for (let i = -1; i <= 1; i++) {
        g.moveTo(x + i * 3, y);
        g.lineTo(x + i * 5, y - 8 - rng.range(0, 4));
      }
      g.stroke();
      break;
    case 'flower':
      g.fillStyle = rng.pick(['#fff', '#ffe14d', '#ff9fd0', '#a8c8ff']);
      for (let i = 0; i < 4; i++) {
        g.beginPath();
        g.arc(x + Math.cos(i * 1.57) * 3, y + Math.sin(i * 1.57) * 3, 2.5, 0, Math.PI * 2);
        g.fill();
      }
      break;
    case 'leaf':
      g.fillStyle = rng.pick(['#5a9a3a', '#8aa040', '#c0a040']);
      g.beginPath();
      g.ellipse(x, y, 5, 2.5, rng.range(0, 3), 0, Math.PI * 2);
      g.fill();
      break;
    case 'mushroom':
      g.fillStyle = '#eee';
      g.fillRect(x - 1.5, y - 4, 3, 5);
      g.fillStyle = rng.pick(['#e04848', '#c080ff', '#f0a020']);
      g.beginPath();
      g.arc(x, y - 4, 5, Math.PI, 0);
      g.fill();
      break;
    case 'crack':
      g.strokeStyle = col;
      g.globalAlpha = 0.5;
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(x, y);
      for (let i = 0; i < 3; i++) g.lineTo(x + rng.range(-25, 25), y + rng.range(-12, 12));
      g.stroke();
      g.globalAlpha = 1;
      break;
    case 'ash':
      g.fillStyle = 'rgba(30,20,20,0.4)';
      g.beginPath();
      g.arc(x, y, rng.range(2, 6), 0, Math.PI * 2);
      g.fill();
      break;
    case 'shell':
      g.fillStyle = rng.pick(['#fff0e0', '#ffc0b0', '#f0d0a0']);
      g.beginPath();
      g.arc(x, y, 4, Math.PI, 0);
      g.fill();
      break;
    case 'pebble':
      g.fillStyle = 'rgba(80,70,60,0.4)';
      g.beginPath();
      g.ellipse(x, y, rng.range(2, 5), rng.range(2, 4), 0, 0, Math.PI * 2);
      g.fill();
      break;
    case 'snow':
      g.fillStyle = 'rgba(255,255,255,0.8)';
      g.beginPath();
      g.arc(x, y, rng.range(1.5, 3.5), 0, Math.PI * 2);
      g.fill();
      break;
    case 'rune':
      g.strokeStyle = col;
      g.globalAlpha = 0.35;
      g.lineWidth = 2;
      g.beginPath();
      g.arc(x, y, 7, 0, Math.PI * 2);
      g.moveTo(x - 5, y);
      g.lineTo(x + 5, y);
      g.moveTo(x, y - 5);
      g.lineTo(x, y + 5);
      g.stroke();
      g.globalAlpha = 1;
      break;
    case 'cloud':
      g.fillStyle = 'rgba(255,255,255,0.15)';
      g.beginPath();
      g.ellipse(x, y, rng.range(20, 40), rng.range(8, 14), 0, 0, Math.PI * 2);
      g.fill();
      break;
    case 'tile':
      break;
  }
}
