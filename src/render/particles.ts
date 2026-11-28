import { ELEMENTS, type Element } from '../data/elements';

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  size: number;
  color: string;
  kind: 'dot' | 'glow' | 'smoke' | 'ring' | 'text' | 'slash' | 'beam' | 'bolt' | 'leaf' | 'shard' | 'bottle';
  text?: string;
  a?: number;
  a2?: number;
  x2?: number;
  y2?: number;
  grav?: number;
  big?: boolean;
}

export class Particles {
  list: Particle[] = [];

  /** Hard cap: beyond it new particles are simply dropped (cheap and invisible in a busy fight). */
  static readonly MAX = 260;

  add(p: Partial<Particle> & { x: number; y: number }) {
    if (this.list.length >= Particles.MAX && p.kind !== 'text') return;
    this.list.push({ vx: 0, vy: 0, life: 0.5, max: p.life ?? 0.5, size: 4, color: '#fff', kind: 'dot', ...p } as Particle);
  }

  burst(x: number, y: number, element: Element, n: number, speed = 160, size = 4) {
    const col = ELEMENTS[element].color;
    const glow = ELEMENTS[element].glow;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.3 + Math.random());
      const kind: Particle['kind'] = element === 'flora' ? 'leaf' : element === 'frost' || element === 'stone' ? 'shard' : 'glow';
      this.add({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.35 + Math.random() * 0.35, size: size * (0.6 + Math.random() * 0.8), color: Math.random() < 0.5 ? col : glow, kind, a: Math.random() * 6, grav: element === 'stone' ? 500 : 0 });
    }
  }

  text(x: number, y: number, text: string, color: string, big = false) {
    this.add({ x: x + (Math.random() - 0.5) * 14, y, vx: (Math.random() - 0.5) * 30, vy: -70, life: big ? 1.1 : 0.8, size: big ? 22 : 15, color, kind: 'text', text, big });
  }

  update(dt: number) {
    const l = this.list;
    for (let i = l.length - 1; i >= 0; i--) {
      const p = l[i];
      p.life -= dt;
      if (p.life <= 0) {
        l.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.grav) p.vy += p.grav * dt;
      if (p.kind === 'text') p.vy *= 0.94;
      else if (p.kind !== 'beam' && p.kind !== 'bolt' && p.kind !== 'bottle') {
        p.vx *= 0.92;
        p.vy *= 0.92;
      }
      if (p.a !== undefined && (p.kind === 'leaf' || p.kind === 'shard')) p.a += dt * 6;
    }
  }

  draw(ctx: CanvasRenderingContext2D) {
    // Additive glows in one pass: switching composite modes per particle is expensive.
    ctx.globalCompositeOperation = 'lighter';
    for (const p of this.list) {
      if (p.kind !== 'glow') continue;
      const k = p.life / p.max;
      ctx.globalAlpha = Math.min(1, k * 1.6);
      ctx.fillStyle = p.color;
      const r = p.size * (0.5 + k * 0.5);
      ctx.fillRect(p.x - r, p.y - r, r * 2, r * 2);
    }
    ctx.globalCompositeOperation = 'source-over';
    for (const p of this.list) {
      if (p.kind === 'glow') continue;
      const k = p.life / p.max;
      ctx.globalAlpha = Math.min(1, k * 1.6);
      switch (p.kind) {
        case 'dot':
          ctx.fillStyle = p.color;
          ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
          break;
        case 'smoke':
          ctx.fillStyle = p.color;
          ctx.globalAlpha = k * 0.35;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * (1.6 - k * 0.6), 0, Math.PI * 2);
          ctx.fill();
          break;
        case 'leaf':
        case 'shard': {
          // Rotated diamond without save/restore.
          const c = Math.cos(p.a ?? 0) * p.size;
          const sn = Math.sin(p.a ?? 0) * p.size;
          const w = p.kind === 'leaf' ? 0.45 : 0.5;
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.moveTo(p.x - c, p.y - sn);
          ctx.lineTo(p.x - sn * w, p.y + c * w);
          ctx.lineTo(p.x + c, p.y + sn);
          ctx.lineTo(p.x + sn * w, p.y - c * w);
          ctx.fill();
          break;
        }
        case 'ring':
          ctx.strokeStyle = p.color;
          ctx.lineWidth = 3 + 5 * k;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * (1 - k * 0.6) + 4, 0, Math.PI * 2);
          ctx.stroke();
          break;
        case 'slash': {
          ctx.globalCompositeOperation = 'lighter';
          ctx.strokeStyle = p.color;
          ctx.lineWidth = 6 * k + 2;
          ctx.lineCap = 'round';
          ctx.beginPath();
          const a0 = (p.a ?? 0) - (p.a2 ?? 1) / 2;
          const sweep = (p.a2 ?? 1) * (1 - k * 0.6);
          ctx.arc(p.x, p.y, p.size, a0, a0 + sweep);
          ctx.stroke();
          ctx.globalCompositeOperation = 'source-over';
          break;
        }
        case 'beam': {
          ctx.globalCompositeOperation = 'lighter';
          ctx.strokeStyle = p.color;
          ctx.lineCap = 'round';
          ctx.lineWidth = p.size * k;
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x2!, p.y2!);
          ctx.stroke();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = p.size * k * 0.35;
          ctx.stroke();
          ctx.globalCompositeOperation = 'source-over';
          break;
        }
        case 'bolt': {
          ctx.strokeStyle = p.color;
          ctx.lineWidth = 3;
          ctx.beginPath();
          let x = p.x;
          let y = p.y - 700;
          ctx.moveTo(x, y);
          const steps = 8;
          for (let i = 1; i <= steps; i++) {
            x = p.x + (i === steps ? 0 : (Math.random() - 0.5) * 50);
            y = p.y - 700 + (700 * i) / steps;
            ctx.lineTo(x, y);
          }
          ctx.stroke();
          ctx.strokeStyle = '#fff';
          ctx.lineWidth = 1.5;
          ctx.stroke();
          break;
        }
        case 'bottle': {
          const t = 1 - k;
          const x = p.x + (p.x2! - p.x) * t;
          const y = p.y + (p.y2! - p.y) * t - Math.sin(t * Math.PI) * 120;
          ctx.save();
          ctx.translate(x, y);
          ctx.rotate(t * 10);
          ctx.fillStyle = p.color;
          ctx.fillRect(-5, -7, 10, 12);
          ctx.fillStyle = '#ddd';
          ctx.fillRect(-3, -11, 6, 4);
          ctx.restore();
          break;
        }
        case 'text': {
          ctx.font = `900 ${p.size}px "Nunito", system-ui, sans-serif`;
          ctx.textAlign = 'center';
          ctx.lineWidth = 4;
          ctx.strokeStyle = 'rgba(20,16,30,0.9)';
          ctx.strokeText(p.text!, p.x, p.y);
          ctx.fillStyle = p.color;
          ctx.fillText(p.text!, p.x, p.y);
          break;
        }
      }
    }
    ctx.globalAlpha = 1;
  }
}
