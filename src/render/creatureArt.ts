/**
 * Procedural creature art. Every species is described by a handful of
 * parameters (body plan, colors, ears, tail, wings...) and drawn with
 * canvas paths, so there are no external sprite assets at all.
 */
import type { CreatureArt } from '../data/species';

export interface DrawOpts {
  flip: boolean;
  t: number;
  moving: boolean;
  flash?: number;
  squash?: number;
  alpha?: number;
  /** Override all fills with a single color (hit flash, silhouettes). */
  tint?: string | null;
}

const OUT = 'rgba(25,22,35,0.9)';

interface Pal {
  c1: string;
  c2: string;
  c3: string;
  out: string;
  eye: string;
  white: string;
}

function shade(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  let r = (n >> 16) & 255;
  let g = (n >> 8) & 255;
  let b = n & 255;
  if (k < 0) {
    r = Math.round(r * (1 + k));
    g = Math.round(g * (1 + k));
    b = Math.round(b * (1 + k));
  } else {
    r = Math.round(r + (255 - r) * k);
    g = Math.round(g + (255 - g) * k);
    b = Math.round(b + (255 - b) * k);
  }
  return `rgb(${r},${g},${b})`;
}

type Ctx = CanvasRenderingContext2D;

function fillStroke(ctx: Ctx, fill: string, p: Pal, lw: number) {
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = lw;
  ctx.strokeStyle = p.out;
  ctx.stroke();
}

function ellipse(ctx: Ctx, x: number, y: number, rx: number, ry: number, rot = 0) {
  ctx.beginPath();
  ctx.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), rot, 0, Math.PI * 2);
}

function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

interface Layout {
  head: { x: number; y: number; r: number };
  tailX: number;
  tailY: number;
  backY: number;
  wingX: number;
  wingY: number;
  legs: { x: number; y: number }[];
}

function layoutFor(body: CreatureArt['body'], u: number): Layout {
  switch (body) {
    case 'beast':
      return { head: { x: 0.55 * u, y: -0.42 * u, r: 0.62 * u }, tailX: -0.95 * u, tailY: 0.05 * u, backY: -0.42 * u, wingX: -0.25 * u, wingY: -0.35 * u,
        legs: [{ x: -0.6 * u, y: 0.78 * u }, { x: -0.25 * u, y: 0.85 * u }, { x: 0.25 * u, y: 0.85 * u }, { x: 0.55 * u, y: 0.78 * u }] };
    case 'bird':
      return { head: { x: 0.32 * u, y: -0.55 * u, r: 0.55 * u }, tailX: -0.85 * u, tailY: 0.25 * u, backY: -0.5 * u, wingX: -0.15 * u, wingY: 0, legs: [{ x: -0.2 * u, y: 0.92 * u }, { x: 0.2 * u, y: 0.92 * u }] };
    case 'egg':
      return { head: { x: 0.1 * u, y: -0.35 * u, r: 0.75 * u }, tailX: -0.8 * u, tailY: 0.4 * u, backY: -1.0 * u, wingX: -0.6 * u, wingY: -0.1 * u, legs: [{ x: -0.35 * u, y: 0.95 * u }, { x: 0.35 * u, y: 0.95 * u }] };
    case 'blocky':
      return { head: { x: 0.15 * u, y: -0.35 * u, r: 0.72 * u }, tailX: -1.0 * u, tailY: 0.35 * u, backY: -0.85 * u, wingX: -0.7 * u, wingY: -0.3 * u, legs: [{ x: -0.55 * u, y: 0.92 * u }, { x: 0.55 * u, y: 0.92 * u }] };
    case 'blob':
      return { head: { x: 0.12 * u, y: -0.15 * u, r: 0.75 * u }, tailX: -0.95 * u, tailY: 0.5 * u, backY: -0.75 * u, wingX: -0.7 * u, wingY: -0.1 * u, legs: [] };
    case 'serpent':
      return { head: { x: 0.7 * u, y: -0.55 * u, r: 0.55 * u }, tailX: -1.15 * u, tailY: 0.35 * u, backY: -0.35 * u, wingX: -0.2 * u, wingY: -0.2 * u, legs: [] };
    default: // round
      return { head: { x: 0.08 * u, y: -0.1 * u, r: 0.95 * u }, tailX: -0.95 * u, tailY: 0.3 * u, backY: -0.95 * u, wingX: -0.75 * u, wingY: -0.05 * u, legs: [{ x: -0.4 * u, y: 0.92 * u }, { x: 0.4 * u, y: 0.92 * u }] };
  }
}

export function drawCreature(ctx: Ctx, art: CreatureArt, R: number, o: DrawOpts) {
  const u = R * 1.05;
  const tint = o.tint ?? null;
  const p: Pal = tint
    ? { c1: tint, c2: tint, c3: tint, out: tint, eye: tint, white: tint }
    : { c1: art.c1, c2: art.c2, c3: art.c3, out: OUT, eye: '#1c1a28', white: '#ffffff' };
  const lw = Math.max(1.4, u * 0.075);
  const t = o.t;
  const L = layoutFor(art.body, u);

  ctx.save();
  if (o.alpha !== undefined) ctx.globalAlpha *= o.alpha;
  const bob = o.moving ? -Math.abs(Math.sin(t * 11)) * 0.13 * u : Math.sin(t * 2.6) * 0.03 * u;
  const sq = (o.squash ?? 0) + (o.moving ? 0 : Math.sin(t * 2.6) * 0.02);
  ctx.translate(0, bob);
  ctx.scale((o.flip ? -1 : 1) * (1 + sq * 0.5), 1 - sq);

  // Aura
  if (art.aura && !tint) {
    const g = ctx.createRadialGradient(0, 0, u * 0.3, 0, 0, u * 1.9);
    g.addColorStop(0, shade(art.c3, 0.3).replace('rgb', 'rgba').replace(')', ',0.45)'));
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, u * (1.9 + Math.sin(t * 3) * 0.08), 0, Math.PI * 2);
    ctx.fill();
  }

  // Wings (behind)
  if (art.wings && art.wings !== 'none') drawWings(ctx, art.wings, L, u, t, p, lw, -1);

  // Tail (behind)
  if (art.tail && art.tail !== 'none') drawTail(ctx, art.tail, L.tailX, L.tailY, u, t, p, lw, !!tint);

  // Legs
  const legSwing = o.moving ? Math.sin(t * 14) : 0;
  for (let i = 0; i < L.legs.length; i++) {
    const lg = L.legs[i];
    const s = (i % 2 === 0 ? 1 : -1) * legSwing * 0.12 * u;
    if (art.body === 'bird') {
      ctx.beginPath();
      ctx.moveTo(lg.x, lg.y - 0.25 * u);
      ctx.lineTo(lg.x + s, lg.y + 0.05 * u);
      ctx.strokeStyle = tint ?? '#e8a040';
      ctx.lineWidth = lw * 1.2;
      ctx.stroke();
    } else {
      ellipse(ctx, lg.x + s, lg.y, 0.2 * u, 0.15 * u);
      fillStroke(ctx, shade(p.c1, tint ? 0 : -0.18), p, lw);
    }
  }

  // Back spikes
  if (art.spikes) drawSpikes(ctx, art, L, u, p, lw);

  // Body
  drawBody(ctx, art, L, u, t, p, lw, !!tint);

  // Wings in front (feather wings get a front wing)
  if (art.wings === 'feather') drawWings(ctx, art.wings, L, u, t, p, lw, 1);

  // Head (separate for beast/bird/serpent)
  const h = L.head;
  if (art.body === 'beast' || art.body === 'bird' || art.body === 'serpent') {
    // ears behind head
    drawEars(ctx, art.ears, h, u, t, p, lw, !!tint);
    ellipse(ctx, h.x, h.y, h.r, h.r * 0.92);
    fillStroke(ctx, p.c1, p, lw);
    if (art.body !== 'bird') {
      ellipse(ctx, h.x + h.r * 0.45, h.y + h.r * 0.3, h.r * 0.5, h.r * 0.38);
      ctx.fillStyle = p.c2;
      ctx.fill();
    }
  } else {
    drawEars(ctx, art.ears, h, u, t, p, lw, !!tint, true);
  }

  if (art.crest && art.crest !== 'none') drawCrest(ctx, art.crest, h, u, t, p, lw, !!tint);

  if (!tint) {
    drawFace(ctx, art, h, u, t, p, lw);
  }
  ctx.restore();
}

function drawBody(ctx: Ctx, art: CreatureArt, L: Layout, u: number, t: number, p: Pal, lw: number, tinted: boolean) {
  switch (art.body) {
    case 'beast':
      ellipse(ctx, -0.1 * u, 0.22 * u, 1.0 * u, 0.68 * u);
      fillStroke(ctx, p.c1, p, lw);
      ellipse(ctx, 0.05 * u, 0.42 * u, 0.62 * u, 0.36 * u);
      ctx.fillStyle = p.c2;
      ctx.fill();
      break;
    case 'bird':
      ellipse(ctx, 0, 0.12 * u, 0.88 * u, 0.82 * u);
      fillStroke(ctx, p.c1, p, lw);
      ellipse(ctx, 0.18 * u, 0.32 * u, 0.52 * u, 0.5 * u);
      ctx.fillStyle = p.c2;
      ctx.fill();
      break;
    case 'egg':
      ellipse(ctx, 0, 0, 0.86 * u, 1.02 * u);
      fillStroke(ctx, p.c1, p, lw);
      ellipse(ctx, 0.12 * u, 0.35 * u, 0.55 * u, 0.55 * u);
      ctx.fillStyle = p.c2;
      ctx.fill();
      break;
    case 'blocky':
      roundRect(ctx, -1.0 * u, -0.85 * u, 2.0 * u, 1.75 * u, 0.42 * u);
      fillStroke(ctx, p.c1, p, lw);
      roundRect(ctx, -0.45 * u, 0.05 * u, 1.05 * u, 0.7 * u, 0.3 * u);
      ctx.fillStyle = p.c2;
      ctx.fill();
      break;
    case 'blob': {
      const wob = Math.sin(t * 4) * 0.04 * u;
      ctx.beginPath();
      ctx.moveTo(-1.1 * u, 0.85 * u);
      ctx.bezierCurveTo(-1.2 * u, -0.2 * u, -0.7 * u - wob, -0.95 * u, 0, -0.95 * u);
      ctx.bezierCurveTo(0.7 * u + wob, -0.95 * u, 1.2 * u, -0.2 * u, 1.1 * u, 0.85 * u);
      ctx.quadraticCurveTo(0, 1.02 * u, -1.1 * u, 0.85 * u);
      ctx.closePath();
      fillStroke(ctx, p.c1, p, lw);
      ellipse(ctx, 0.15 * u, 0.45 * u, 0.6 * u, 0.32 * u);
      ctx.fillStyle = p.c2;
      ctx.fill();
      if (!tinted) {
        ellipse(ctx, -0.45 * u, -0.45 * u, 0.18 * u, 0.12 * u, -0.6);
        ctx.fillStyle = 'rgba(255,255,255,0.55)';
        ctx.fill();
      }
      break;
    }
    case 'serpent': {
      for (let i = 4; i >= 0; i--) {
        const x = -0.95 * u + i * 0.42 * u;
        const y = 0.35 * u + Math.sin(t * 5 + i) * 0.12 * u - i * 0.08 * u;
        ellipse(ctx, x, y, 0.42 * u, 0.36 * u);
        fillStroke(ctx, i % 2 ? p.c1 : shade(p.c1, tinted ? 0 : -0.08), p, lw);
        ellipse(ctx, x + 0.05 * u, y + 0.14 * u, 0.25 * u, 0.15 * u);
        ctx.fillStyle = p.c2;
        ctx.fill();
      }
      break;
    }
    default:
      ellipse(ctx, 0, 0, 1.0 * u, 0.95 * u);
      fillStroke(ctx, p.c1, p, lw);
      ellipse(ctx, 0.15 * u, 0.38 * u, 0.6 * u, 0.45 * u);
      ctx.fillStyle = p.c2;
      ctx.fill();
  }
  if (art.pattern && art.pattern !== 'none' && !tinted) {
    ctx.save();
    ctx.globalAlpha *= 0.55;
    ctx.fillStyle = p.c3;
    if (art.pattern === 'spots') {
      for (const [x, y, r] of [[-0.55, -0.15, 0.14], [-0.3, -0.5, 0.1], [-0.7, 0.3, 0.11]]) {
        ellipse(ctx, x * u, y * u, r * u, r * u * 0.85);
        ctx.fill();
      }
    } else {
      ctx.lineWidth = u * 0.1;
      ctx.strokeStyle = p.c3;
      for (const x of [-0.65, -0.35, -0.05]) {
        ctx.beginPath();
        ctx.moveTo(x * u, L.backY * 0.85 + 0.05 * u);
        ctx.lineTo((x + 0.08) * u, L.backY * 0.85 + 0.38 * u);
        ctx.stroke();
      }
    }
    ctx.restore();
  }
}

function drawSpikes(ctx: Ctx, art: CreatureArt, L: Layout, u: number, p: Pal, lw: number) {
  const n = art.spikes ?? 0;
  const spikeCol = art.body === 'blocky' ? p.c3 : shade(p.c3, 0);
  for (let i = 0; i < n; i++) {
    const f = n === 1 ? 0.5 : i / (n - 1);
    const x = -0.75 * u + f * 1.0 * u;
    const y = L.backY + Math.abs(f - 0.4) * 0.25 * u + 0.08 * u;
    ctx.beginPath();
    ctx.moveTo(x - 0.14 * u, y + 0.12 * u);
    ctx.lineTo(x - 0.05 * u, y - 0.32 * u);
    ctx.lineTo(x + 0.14 * u, y + 0.12 * u);
    ctx.closePath();
    fillStroke(ctx, spikeCol, p, lw * 0.8);
  }
}

function flamePath(ctx: Ctx, x: number, y: number, s: number, t: number) {
  const f = Math.sin(t * 18) * 0.12;
  ctx.beginPath();
  ctx.moveTo(x - 0.35 * s, y + 0.3 * s);
  ctx.quadraticCurveTo(x - 0.55 * s, y - 0.4 * s, x - 0.05 * s + f * s, y - 1.0 * s);
  ctx.quadraticCurveTo(x + 0.05 * s, y - 0.45 * s, x + 0.25 * s, y - 0.6 * s - f * s);
  ctx.quadraticCurveTo(x + 0.55 * s, y - 0.1 * s, x + 0.35 * s, y + 0.3 * s);
  ctx.quadraticCurveTo(x, y + 0.5 * s, x - 0.35 * s, y + 0.3 * s);
  ctx.closePath();
}

function drawTail(ctx: Ctx, kind: string, x: number, y: number, u: number, t: number, p: Pal, lw: number, tinted: boolean) {
  const sw = Math.sin(t * 6) * 0.12;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(sw);
  switch (kind) {
    case 'flame': {
      ellipse(ctx, 0.15 * u, 0, 0.3 * u, 0.14 * u, -0.5);
      fillStroke(ctx, p.c1, p, lw);
      if (!tinted) {
        ctx.globalCompositeOperation = 'lighter';
        flamePath(ctx, -0.1 * u, -0.2 * u, 0.75 * u, t);
        ctx.fillStyle = 'rgba(255,120,30,0.9)';
        ctx.fill();
        flamePath(ctx, -0.08 * u, -0.15 * u, 0.45 * u, t + 1.3);
        ctx.fillStyle = 'rgba(255,230,90,0.95)';
        ctx.fill();
        ctx.globalCompositeOperation = 'source-over';
      }
      break;
    }
    case 'leaf':
      ctx.beginPath();
      ctx.moveTo(0.2 * u, 0);
      ctx.quadraticCurveTo(-0.35 * u, -0.7 * u, -0.8 * u, -0.55 * u);
      ctx.quadraticCurveTo(-0.5 * u, 0.15 * u, 0.2 * u, 0);
      fillStroke(ctx, tinted ? p.c3 : '#4fc04a', p, lw);
      ctx.beginPath();
      ctx.moveTo(0.1 * u, -0.02 * u);
      ctx.lineTo(-0.65 * u, -0.5 * u);
      ctx.strokeStyle = tinted ? p.c3 : '#2f7f30';
      ctx.lineWidth = lw * 0.7;
      ctx.stroke();
      break;
    case 'fin':
      ctx.beginPath();
      ctx.moveTo(0.15 * u, 0);
      ctx.lineTo(-0.55 * u, -0.45 * u);
      ctx.quadraticCurveTo(-0.35 * u, 0, -0.55 * u, 0.45 * u);
      ctx.closePath();
      fillStroke(ctx, p.c3, p, lw);
      break;
    case 'bolt':
      ctx.beginPath();
      ctx.moveTo(0.15 * u, 0);
      ctx.lineTo(-0.25 * u, -0.2 * u);
      ctx.lineTo(-0.1 * u, -0.35 * u);
      ctx.lineTo(-0.65 * u, -0.8 * u);
      ctx.lineTo(-0.35 * u, -0.25 * u);
      ctx.lineTo(-0.5 * u, -0.15 * u);
      ctx.lineTo(0.1 * u, 0.15 * u);
      ctx.closePath();
      fillStroke(ctx, tinted ? p.c1 : '#ffd93d', p, lw);
      break;
    case 'rock':
      ctx.beginPath();
      ctx.moveTo(0.15 * u, -0.15 * u);
      ctx.lineTo(-0.4 * u, -0.3 * u);
      ctx.lineTo(-0.6 * u, 0.05 * u);
      ctx.lineTo(-0.35 * u, 0.3 * u);
      ctx.lineTo(0.15 * u, 0.15 * u);
      ctx.closePath();
      fillStroke(ctx, tinted ? p.c3 : shade(p.c1, -0.2), p, lw);
      break;
    case 'fluffy':
      for (const [cx, cy, r] of [[-0.2, -0.1, 0.3], [-0.45, -0.3, 0.25], [-0.5, 0.05, 0.22]]) {
        ellipse(ctx, cx * u, cy * u, r * u, r * u);
        fillStroke(ctx, p.c2, p, lw);
      }
      break;
    case 'wisp': {
      ctx.beginPath();
      ctx.moveTo(0.2 * u, -0.2 * u);
      ctx.bezierCurveTo(-0.3 * u, -0.4 * u, -0.5 * u, 0.3 * u, -0.9 * u, -0.2 * u + Math.sin(t * 5) * 0.15 * u);
      ctx.bezierCurveTo(-0.5 * u, 0.4 * u, -0.1 * u, 0.3 * u, 0.2 * u, 0.2 * u);
      ctx.closePath();
      ctx.globalAlpha *= 0.85;
      fillStroke(ctx, p.c1, p, lw * 0.7);
      break;
    }
    case 'feather':
      for (const a of [-0.5, -0.15, 0.2]) {
        ellipse(ctx, -0.35 * u, 0, 0.45 * u, 0.13 * u, a);
        fillStroke(ctx, a === -0.15 ? p.c3 : p.c1, p, lw * 0.8);
      }
      break;
    case 'icicle':
      for (const [a, l] of [[-0.6, 0.7], [-0.15, 0.85], [0.3, 0.6]]) {
        ctx.save();
        ctx.rotate(a);
        ctx.beginPath();
        ctx.moveTo(0.1 * u, -0.1 * u);
        ctx.lineTo(-l * u, 0);
        ctx.lineTo(0.1 * u, 0.1 * u);
        ctx.closePath();
        fillStroke(ctx, tinted ? p.c2 : '#e4fbff', p, lw * 0.7);
        ctx.restore();
      }
      break;
    case 'stinger':
      ctx.beginPath();
      ctx.moveTo(0.15 * u, -0.1 * u);
      ctx.quadraticCurveTo(-0.5 * u, -0.1 * u, -0.7 * u, -0.6 * u);
      ctx.lineTo(-0.5 * u, 0.1 * u);
      ctx.closePath();
      fillStroke(ctx, p.c3, p, lw);
      break;
  }
  ctx.restore();
}

function drawWings(ctx: Ctx, kind: string, L: Layout, u: number, t: number, p: Pal, lw: number, side: number) {
  const flap = Math.sin(t * 9) * 0.35;
  ctx.save();
  ctx.translate(L.wingX + (side > 0 ? 0.1 * u : -0.1 * u), L.wingY - (side < 0 ? 0.15 * u : 0));
  ctx.rotate((side < 0 ? -0.6 : -0.2) + flap * (side < 0 ? 1 : 0.6));
  const s = side < 0 ? 1.15 : 0.85;
  switch (kind) {
    case 'feather':
      for (let i = 0; i < 3; i++) {
        ellipse(ctx, -0.35 * u * s - i * 0.12 * u, -0.1 * u + i * 0.18 * u, 0.55 * u * s, 0.2 * u * s, -0.3 + i * 0.25);
        fillStroke(ctx, i === 0 ? shade(p.c1, side < 0 ? -0.1 : 0.05) : p.c2, p, lw * 0.8);
      }
      break;
    case 'bat':
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(-0.5 * u * s, -0.75 * u * s);
      ctx.lineTo(-1.1 * u * s, -0.45 * u * s);
      ctx.quadraticCurveTo(-0.85 * u * s, -0.15 * u * s, -1.0 * u * s, 0.15 * u * s);
      ctx.quadraticCurveTo(-0.6 * u * s, 0, -0.55 * u * s, 0.3 * u * s);
      ctx.quadraticCurveTo(-0.3 * u * s, 0.05 * u * s, 0, 0.15 * u);
      ctx.closePath();
      fillStroke(ctx, shade(p.c1, -0.25), p, lw);
      break;
    case 'crystal':
      for (const [a, l] of [[-0.9, 0.9], [-0.4, 1.1], [0.1, 0.8]]) {
        ctx.save();
        ctx.rotate(a);
        ctx.beginPath();
        ctx.moveTo(0, -0.08 * u);
        ctx.lineTo(-l * u * s, -0.18 * u);
        ctx.lineTo(-l * 0.8 * u * s, 0.12 * u);
        ctx.lineTo(0, 0.08 * u);
        ctx.closePath();
        ctx.globalAlpha *= 0.85;
        fillStroke(ctx, p.c2, p, lw * 0.7);
        ctx.restore();
      }
      break;
    case 'leaf':
      ellipse(ctx, -0.5 * u * s, -0.2 * u, 0.6 * u * s, 0.25 * u * s, -0.4);
      fillStroke(ctx, '#4fc04a', p, lw);
      break;
  }
  ctx.restore();
}

function drawEars(ctx: Ctx, kind: CreatureArt['ears'], h: { x: number; y: number; r: number }, u: number, t: number, p: Pal, lw: number, tinted: boolean, onBody = false) {
  if (!kind || kind === 'none') return;
  const r = h.r;
  const ey = h.y - r * (onBody ? 0.75 : 0.65);
  const xs = [h.x - r * 0.5, h.x + r * 0.35];
  const tw = Math.sin(t * 3.3) * 0.06;
  for (let i = 0; i < 2; i++) {
    const x = xs[i];
    ctx.save();
    ctx.translate(x, ey);
    ctx.rotate((i === 0 ? -0.35 : 0.25) + tw);
    switch (kind) {
      case 'pointy':
        ctx.beginPath();
        ctx.moveTo(-0.28 * r, 0.2 * r);
        ctx.lineTo(0, -0.65 * r);
        ctx.lineTo(0.28 * r, 0.2 * r);
        ctx.closePath();
        fillStroke(ctx, p.c1, p, lw);
        ctx.beginPath();
        ctx.moveTo(-0.13 * r, 0.1 * r);
        ctx.lineTo(0, -0.4 * r);
        ctx.lineTo(0.13 * r, 0.1 * r);
        ctx.fillStyle = p.c2;
        ctx.fill();
        break;
      case 'round':
        ellipse(ctx, 0, -0.1 * r, 0.27 * r, 0.27 * r);
        fillStroke(ctx, p.c1, p, lw);
        ellipse(ctx, 0, -0.1 * r, 0.14 * r, 0.14 * r);
        ctx.fillStyle = p.c2;
        ctx.fill();
        break;
      case 'long':
        ellipse(ctx, 0, -0.55 * r, 0.2 * r, 0.65 * r);
        fillStroke(ctx, p.c1, p, lw);
        ellipse(ctx, 0, -0.55 * r, 0.09 * r, 0.45 * r);
        ctx.fillStyle = p.c3;
        ctx.fill();
        break;
      case 'leaf':
        ctx.beginPath();
        ctx.moveTo(0, 0.15 * r);
        ctx.quadraticCurveTo(-0.45 * r, -0.4 * r, 0, -0.75 * r);
        ctx.quadraticCurveTo(0.45 * r, -0.4 * r, 0, 0.15 * r);
        fillStroke(ctx, tinted ? p.c3 : '#56c44f', p, lw);
        break;
      case 'horns':
        ctx.beginPath();
        ctx.moveTo(-0.14 * r, 0.15 * r);
        ctx.quadraticCurveTo(-0.15 * r, -0.4 * r, 0.25 * r * (i === 0 ? -1 : 1), -0.75 * r);
        ctx.quadraticCurveTo(0.1 * r, -0.3 * r, 0.14 * r, 0.15 * r);
        ctx.closePath();
        fillStroke(ctx, tinted ? p.c3 : '#f2e6c8', p, lw);
        break;
      case 'fin':
        ctx.beginPath();
        ctx.moveTo(-0.2 * r, 0.2 * r);
        ctx.quadraticCurveTo(-0.1 * r, -0.5 * r, 0.35 * r, -0.6 * r);
        ctx.quadraticCurveTo(0.15 * r, -0.1 * r, 0.25 * r, 0.2 * r);
        ctx.closePath();
        fillStroke(ctx, p.c3, p, lw);
        break;
      case 'crystal':
        ctx.beginPath();
        ctx.moveTo(-0.16 * r, 0.15 * r);
        ctx.lineTo(-0.05 * r, -0.7 * r);
        ctx.lineTo(0.16 * r, 0.15 * r);
        ctx.closePath();
        fillStroke(ctx, tinted ? p.c2 : '#e8fdff', p, lw);
        break;
      case 'tuft':
        for (const a of [-0.3, 0.1]) {
          ellipse(ctx, a * r * 0.5, -0.35 * r, 0.09 * r, 0.32 * r, a);
          fillStroke(ctx, p.c3, p, lw * 0.7);
        }
        break;
      case 'antenna':
        ctx.beginPath();
        ctx.moveTo(0, 0.1 * r);
        ctx.quadraticCurveTo(0.1 * r, -0.4 * r, 0.05 * r, -0.65 * r);
        ctx.strokeStyle = p.out;
        ctx.lineWidth = lw;
        ctx.stroke();
        ellipse(ctx, 0.05 * r, -0.7 * r, 0.12 * r, 0.12 * r);
        fillStroke(ctx, p.c3, p, lw * 0.8);
        break;
    }
    ctx.restore();
  }
  void u;
}

function drawCrest(ctx: Ctx, kind: string, h: { x: number; y: number; r: number }, u: number, t: number, p: Pal, lw: number, tinted: boolean) {
  const x = h.x - h.r * 0.05;
  const y = h.y - h.r * 0.92;
  const r = h.r;
  switch (kind) {
    case 'flame':
      if (tinted) {
        ellipse(ctx, x, y - 0.2 * r, 0.2 * r, 0.35 * r);
        ctx.fillStyle = p.c1;
        ctx.fill();
        break;
      }
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      flamePath(ctx, x, y + 0.1 * r, 0.55 * r, t + 0.7);
      ctx.fillStyle = 'rgba(255,120,30,0.85)';
      ctx.fill();
      flamePath(ctx, x, y + 0.1 * r, 0.32 * r, t + 2);
      ctx.fillStyle = 'rgba(255,230,90,0.9)';
      ctx.fill();
      ctx.restore();
      break;
    case 'leaf':
      ctx.beginPath();
      ctx.moveTo(x, y + 0.15 * r);
      ctx.quadraticCurveTo(x - 0.05 * r, y - 0.35 * r, x + 0.45 * r, y - 0.55 * r);
      ctx.quadraticCurveTo(x + 0.25 * r, y - 0.05 * r, x, y + 0.15 * r);
      fillStroke(ctx, tinted ? p.c3 : '#5ad653', p, lw);
      break;
    case 'gem':
      ctx.beginPath();
      ctx.moveTo(x, y - 0.35 * r);
      ctx.lineTo(x + 0.2 * r, y);
      ctx.lineTo(x, y + 0.2 * r);
      ctx.lineTo(x - 0.2 * r, y);
      ctx.closePath();
      fillStroke(ctx, tinted ? p.c3 : p.c3, p, lw * 0.8);
      if (!tinted) {
        ctx.fillStyle = 'rgba(255,255,255,0.6)';
        ellipse(ctx, x - 0.05 * r, y - 0.1 * r, 0.05 * r, 0.08 * r);
        ctx.fill();
      }
      break;
    case 'bolt':
      ctx.beginPath();
      ctx.moveTo(x - 0.1 * r, y + 0.15 * r);
      ctx.lineTo(x + 0.1 * r, y - 0.15 * r);
      ctx.lineTo(x - 0.02 * r, y - 0.15 * r);
      ctx.lineTo(x + 0.18 * r, y - 0.55 * r);
      ctx.lineTo(x - 0.2 * r, y - 0.05 * r);
      ctx.lineTo(x - 0.05 * r, y - 0.05 * r);
      ctx.closePath();
      fillStroke(ctx, tinted ? p.c1 : '#ffe14d', p, lw * 0.8);
      break;
    case 'snow':
      ctx.save();
      ctx.translate(x, y - 0.1 * r);
      ctx.strokeStyle = tinted ? p.c1 : '#ffffff';
      ctx.lineWidth = lw * 0.9;
      for (let i = 0; i < 3; i++) {
        ctx.rotate(Math.PI / 3);
        ctx.beginPath();
        ctx.moveTo(-0.22 * r, 0);
        ctx.lineTo(0.22 * r, 0);
        ctx.stroke();
      }
      ctx.restore();
      break;
  }
  void u;
}

function drawFace(ctx: Ctx, art: CreatureArt, h: { x: number; y: number; r: number }, u: number, t: number, p: Pal, lw: number) {
  const r = h.r;
  const blink = (Math.sin(t * 0.9) > 0.985) ? 0.15 : 1;
  const eyeY = h.y - r * 0.05;
  const eyes = [h.x + r * 0.05, h.x + r * 0.55];
  const kind = art.eyes ?? 'cute';
  for (let i = 0; i < 2; i++) {
    const ex = eyes[i];
    const er = r * (i === 0 ? 0.2 : 0.18);
    if (kind === 'sleepy') {
      ctx.beginPath();
      ctx.arc(ex, eyeY, er * 0.9, 0.15 * Math.PI, 0.85 * Math.PI);
      ctx.strokeStyle = p.eye;
      ctx.lineWidth = lw * 1.1;
      ctx.stroke();
      continue;
    }
    if (kind === 'glow') {
      // Soft halo drawn as a translucent ellipse (shadowBlur is very slow on canvas).
      ctx.save();
      ctx.globalAlpha *= 0.35;
      ellipse(ctx, ex, eyeY, er * 1.7, er * 1.35 * blink, i === 0 ? 0.25 : -0.25);
      ctx.fillStyle = art.c3;
      ctx.fill();
      ctx.restore();
      ellipse(ctx, ex, eyeY, er * 1.05, er * 0.75 * blink, i === 0 ? 0.25 : -0.25);
      ctx.fillStyle = '#fffbe0';
      ctx.fill();
      ellipse(ctx, ex + er * 0.2, eyeY, er * 0.35, er * 0.45 * blink);
      ctx.fillStyle = art.c3;
      ctx.fill();
      continue;
    }
    ellipse(ctx, ex, eyeY, er * (kind === 'fierce' ? 0.85 : 1), er * 1.2 * blink);
    ctx.fillStyle = p.eye;
    ctx.fill();
    if (blink > 0.5) {
      ellipse(ctx, ex + er * 0.3, eyeY - er * 0.45, er * 0.38, er * 0.38);
      ctx.fillStyle = p.white;
      ctx.fill();
    }
    if (kind === 'fierce') {
      ctx.beginPath();
      ctx.moveTo(ex - er * 1.1, eyeY - er * (i === 0 ? 1.6 : 1.1));
      ctx.lineTo(ex + er * 1.1, eyeY - er * (i === 0 ? 1.1 : 1.6));
      ctx.strokeStyle = p.out;
      ctx.lineWidth = lw * 1.2;
      ctx.stroke();
    }
  }
  // cheeks
  if (kind === 'cute') {
    ellipse(ctx, h.x + r * 0.78, eyeY + r * 0.35, r * 0.13, r * 0.08);
    ctx.fillStyle = 'rgba(255,110,130,0.5)';
    ctx.fill();
  }
  const mx = h.x + r * 0.42;
  const my = eyeY + r * 0.42;
  switch (art.mouth) {
    case 'smile':
      ctx.beginPath();
      ctx.arc(mx, my - r * 0.08, r * 0.14, 0.15 * Math.PI, 0.85 * Math.PI);
      ctx.strokeStyle = p.out;
      ctx.lineWidth = lw * 0.9;
      ctx.stroke();
      break;
    case 'fangs':
      ctx.beginPath();
      ctx.arc(mx, my - r * 0.1, r * 0.18, 0.1 * Math.PI, 0.9 * Math.PI);
      ctx.strokeStyle = p.out;
      ctx.lineWidth = lw * 0.9;
      ctx.stroke();
      for (const fx of [-0.09, 0.09]) {
        ctx.beginPath();
        ctx.moveTo(mx + fx * r - r * 0.04, my + r * 0.04);
        ctx.lineTo(mx + fx * r, my + r * 0.16);
        ctx.lineTo(mx + fx * r + r * 0.04, my + r * 0.04);
        ctx.closePath();
        ctx.fillStyle = '#fff';
        ctx.fill();
      }
      break;
    case 'beak':
      ctx.beginPath();
      ctx.moveTo(h.x + r * 0.7, eyeY + r * 0.05);
      ctx.lineTo(h.x + r * 1.25, eyeY + r * 0.25);
      ctx.lineTo(h.x + r * 0.7, eyeY + r * 0.45);
      ctx.closePath();
      fillStroke(ctx, art.c3, p, lw * 0.8);
      break;
  }
  void t;
}

/** Small static portrait on its own canvas (UI cards, HUD). */
export function renderPortrait(art: CreatureArt, size: number, opts: { bg?: string; t?: number; silhouette?: boolean } = {}): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
  cv.width = size * dpr;
  cv.height = size * dpr;
  cv.style.width = `${size}px`;
  cv.style.height = `${size}px`;
  const ctx = cv.getContext('2d')!;
  ctx.scale(dpr, dpr);
  if (opts.bg) {
    ctx.fillStyle = opts.bg;
    ctx.fillRect(0, 0, size, size);
  }
  ctx.translate(size / 2, size * 0.54);
  drawCreature(ctx, art, size * 0.27, { flip: false, t: opts.t ?? 0.3, moving: false, tint: opts.silhouette ? '#1d1b2b' : null });
  return cv;
}
