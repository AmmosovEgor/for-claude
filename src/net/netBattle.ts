import { audio } from '../game/audio';
import { InputManager } from '../game/input';
import { quantizeInput } from '../game/controller';
import { lerp } from '../core/math';
import { Renderer } from '../render/renderer';
import type { SimEvent, WorldState } from '../sim/types';
import { Hud } from '../ui/hud';
import type { ClientMsg, ServerMsg } from './protocol';
import type { Transport } from './transport';

export interface NetBattleOptions {
  /**
   * The room owner's live authoritative world. When given, it is drawn directly
   * (no snapshot buffering), so the owner plays with zero added delay.
   */
  direct?: () => WorldState | null;
  /** Describes the network path for the HUD ("напрямую" / "через ретранслятор"). */
  route?: () => Promise<string>;
}

/**
 * Client view of an authoritative match. Remote players render the latest
 * snapshots (other creatures interpolated, their own creature extrapolated for
 * responsiveness) and stream input every frame it changes.
 */
export class NetBattle {
  private renderer: Renderer;
  private input = new InputManager();
  private hud: Hud;
  private prev: { s: WorldState; at: number } | null = null;
  private cur: { s: WorldState; at: number } | null = null;
  private raf = 0;
  private last = 0;
  private lastSent = '';
  private sinceSend = 0;
  private sincePing = 0;
  private rtt = -1;
  private routeText = '';
  private onResize = () => this.renderer.resize();
  private stopped = false;
  done = false;

  constructor(
    private canvas: HTMLCanvasElement,
    hudRoot: HTMLElement,
    private transport: Transport<ServerMsg, ClientMsg>,
    private slotId: string,
    private onEnd: (winnerTeam: number | null, myTeam: number) => void,
    private opts: NetBattleOptions = {},
  ) {
    this.renderer = new Renderer(canvas);
    this.renderer.localSlot = slotId;
    this.hud = new Hud(hudRoot, slotId, 'Дуэль');
    transport.onMessage((m) => this.onMsg(m));
  }

  private onMsg(m: ServerMsg) {
    if (this.stopped) return;
    if (m.t === 'snap') {
      this.prev = this.cur;
      this.cur = { s: m.state, at: performance.now() };
      this.renderer.handleEvents(m.events, this.opts.direct?.() ?? m.state);
      this.sounds(m.events);
    } else if (m.t === 'pong') {
      const r = performance.now() - m.at;
      this.rtt = this.rtt < 0 ? r : this.rtt * 0.7 + r * 0.3;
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

      // Input: every frame it changes, plus a slow heartbeat.
      const cmd = quantizeInput(this.input.command((x, y) => this.renderer.screenToWorld(x, y)));
      const key = `${cmd.mx},${cmd.my},${cmd.ax},${cmd.ay},${cmd.buttons}`;
      this.sinceSend += dt;
      if (key !== this.lastSent || this.sinceSend > 1 / 15) {
        this.transport.send({ t: 'input', tick: this.cur?.s.tick ?? 0, cmd });
        this.lastSent = key;
        this.sinceSend = 0;
      }

      // Connection quality for remote players.
      if (!this.opts.direct) {
        this.sincePing += dt;
        if (this.sincePing > 1) {
          this.sincePing = 0;
          this.transport.send({ t: 'ping', at: performance.now() });
          void this.opts.route?.().then((r) => (this.routeText = r));
        }
      } else if (this.opts.route) {
        this.sincePing += dt;
        if (this.sincePing > 1) {
          this.sincePing = 0;
          void this.opts.route().then((r) => (this.routeText = r));
        }
      }
      const parts: string[] = [];
      if (this.rtt >= 0) parts.push(`📶 ${Math.round(this.rtt)} мс`);
      if (this.routeText) parts.push(this.routeText);
      this.hud.setNet(parts.join(' · ') || null);

      const s = this.opts.direct?.() ?? this.interpolated();
      if (s) {
        this.renderer.render(s, dt);
        this.hud.update(s);
      }
    };
    this.raf = requestAnimationFrame(loop);
  }

  /** Other creatures: blend the last two snapshots. Own creature: newest snapshot pushed forward by its velocity. */
  private interpolated(): WorldState | null {
    if (!this.cur) return null;
    const since = Math.min(0.1, (performance.now() - this.cur.at) / 1000);
    const out: WorldState = { ...this.cur.s, creatures: this.cur.s.creatures.map((c) => ({ ...c })), projectiles: this.cur.s.projectiles.map((p) => ({ ...p })) };
    const span = this.prev ? Math.max(1, this.cur.at - this.prev.at) : 1;
    const k = Math.min(1, (performance.now() - this.cur.at) / span);
    for (const c of out.creatures) {
      if (c.slotId === this.slotId) {
        c.x += c.vx * since;
        c.y += c.vy * since;
        continue;
      }
      const p = this.prev?.s.creatures.find((x) => x.id === c.id);
      if (p) {
        c.x = lerp(p.x, c.x, k);
        c.y = lerp(p.y, c.y, k);
      }
    }
    for (const pr of out.projectiles) {
      pr.x += pr.vx * since;
      pr.y += pr.vy * since;
    }
    return out;
  }

  stop() {
    this.stopped = true;
    cancelAnimationFrame(this.raf);
    window.removeEventListener('resize', this.onResize);
    this.renderer.dispose();
    this.input.detach();
    this.hud.destroy();
  }
}
