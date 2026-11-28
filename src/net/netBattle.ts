import { audio } from '../game/audio';
import { InputManager } from '../game/input';
import { quantizeInput } from '../game/controller';
import { lerp } from '../core/math';
import { Renderer } from '../render/renderer';
import type { SimEvent, WorldState } from '../sim/types';
import { Hud } from '../ui/hud';
import type { ClientMsg, ServerMsg } from './protocol';
import type { Transport } from './transport';

/**
 * Client view of a server-authoritative match. Renders snapshot-interpolated
 * state and streams local input to the server. (Client-side prediction is the
 * next step; the deterministic sim already supports it.)
 */
export class NetBattle {
  private renderer: Renderer;
  private input = new InputManager();
  private hud: Hud;
  private prev: { s: WorldState; at: number } | null = null;
  private cur: { s: WorldState; at: number } | null = null;
  private raf = 0;
  private last = 0;
  private sendAcc = 0;
  private onResize = () => this.renderer.resize();
  done = false;

  constructor(
    private canvas: HTMLCanvasElement,
    hudRoot: HTMLElement,
    private transport: Transport<ServerMsg, ClientMsg>,
    private slotId: string,
    private onEnd: (winnerTeam: number | null, myTeam: number) => void,
  ) {
    this.renderer = new Renderer(canvas);
    this.renderer.localSlot = slotId;
    this.hud = new Hud(hudRoot, slotId, 'Сетевая дуэль');
    transport.onMessage((m) => this.onMsg(m));
  }

  private onMsg(m: ServerMsg) {
    if (this.stopped) return;
    if (m.t === 'snap') {
      this.prev = this.cur;
      this.cur = { s: m.state, at: performance.now() };
      this.renderer.handleEvents(m.events, m.state);
      this.sounds(m.events);
    } else if (m.t === 'end' && !this.done) {
      this.done = true;
      const team = this.cur?.s.slots.find((x) => x.id === this.slotId)?.team ?? 0;
      this.stop();
      this.onEnd(m.winnerTeam, team);
    }
  }

  private sounds(evs: SimEvent[]) {
    for (const e of evs) {
      if (e.t === 'damage' && !e.dot) audio.play(e.crit ? 'crit' : 'hit');
      else if (e.t === 'faint') audio.play('faint');
      else if (e.t === 'explode') audio.play('explode');
    }
  }

  start() {
    this.renderer.resize();
    window.addEventListener('resize', this.onResize);
    this.input.attach(this.canvas);
    this.last = performance.now();
    const loop = (t: number) => {
      this.raf = requestAnimationFrame(loop);
      const dt = Math.min(0.1, (t - this.last) / 1000);
      this.last = t;
      this.sendAcc += dt;
      if (this.sendAcc >= 1 / 30) {
        this.sendAcc = 0;
        const cmd = quantizeInput(this.input.command((x, y) => this.renderer.screenToWorld(x, y)));
        this.transport.send({ t: 'input', tick: this.cur?.s.tick ?? 0, cmd });
      }
      const s = this.interpolated();
      if (s) {
        this.renderer.render(s, dt);
        this.hud.update(s);
      }
    };
    this.raf = requestAnimationFrame(loop);
  }

  /** Blend the last two snapshots by wall-clock time for smooth motion. */
  private interpolated(): WorldState | null {
    if (!this.cur) return null;
    if (!this.prev) return this.cur.s;
    const span = Math.max(1, this.cur.at - this.prev.at);
    const k = Math.min(1, (performance.now() - this.cur.at) / span);
    const out: WorldState = { ...this.cur.s, creatures: this.cur.s.creatures.map((c) => ({ ...c })), projectiles: this.cur.s.projectiles.map((p) => ({ ...p })) };
    for (const c of out.creatures) {
      const p = this.prev.s.creatures.find((x) => x.id === c.id);
      if (p) {
        c.x = lerp(p.x, c.x, k);
        c.y = lerp(p.y, c.y, k);
      }
    }
    for (const pr of out.projectiles) {
      const p = this.prev.s.projectiles.find((x) => x.id === pr.id);
      if (p) {
        pr.x = lerp(p.x, pr.x, k);
        pr.y = lerp(p.y, pr.y, k);
      }
    }
    return out;
  }

  private stopped = false;

  stop() {
    this.stopped = true;
    cancelAnimationFrame(this.raf);
    window.removeEventListener('resize', this.onResize);
    this.renderer.dispose();
    this.input.detach();
    this.hud.destroy();
  }
}
