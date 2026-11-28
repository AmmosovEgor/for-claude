import { CreatureBot } from '../ai/creatureBot';
import { Renderer } from '../render/renderer';
import type { MatchConfig, SimEvent } from '../sim/types';
import { DT, World } from '../sim/world';
import { Hud } from '../ui/hud';
import { audio } from './audio';
import { updateSettings } from './settings';
import type { Controller } from './controller';
import { InputManager, LocalController } from './input';

export interface BattleOutcome {
  won: boolean;
  world: World;
}

/**
 * Drives one battle: fixed-timestep simulation + rendering + HUD.
 * Controllers are pluggable (local keyboard, bots, or network peers).
 */
export class BattleScene {
  world: World;
  renderer: Renderer;
  input = new InputManager();
  hud: Hud;
  controllers: Controller[] = [];
  paused = false;
  private raf = 0;
  private acc = 0;
  private last = 0;
  private overT = 0;
  private ended = false;
  private onResize = () => this.renderer.resize();

  constructor(
    private canvas: HTMLCanvasElement,
    hudRoot: HTMLElement,
    config: MatchConfig,
    private localSlot: string,
    private cb: { onEnd: (o: BattleOutcome) => void; onPause: (paused: boolean) => void },
    title = '',
    private attract = false,
  ) {
    this.world = World.create(config);
    this.renderer = new Renderer(canvas);
    this.renderer.localSlot = localSlot;
    this.hud = new Hud(hudRoot, localSlot, title);
    this.hud.onPause = () => this.togglePause();
    this.hud.onMute = () => {
      updateSettings({ muted: !audio.muted });
      this.hud.setMuted(audio.muted);
    };
    const toWorld = (x: number, y: number) => this.renderer.screenToWorld(x, y);
    for (const s of config.slots) {
      if (s.id === localSlot) this.controllers.push(new LocalController(s.id, this.input, toWorld));
      else if (s.controller === 'bot' || s.controller === 'local') {
        this.controllers.push(new CreatureBot(s.id, s.skill, config.seed ^ (s.id.charCodeAt(0) * 7919 + s.id.length * 31)));
      }
    }
  }

  start() {
    this.renderer.resize();
    window.addEventListener('resize', this.onResize);
    if (!this.attract) {
      this.input.attach(this.canvas);
      this.input.onPause = () => this.togglePause();
      this.hud.build(this.world.state);
      this.hud.setMuted(audio.muted);
    }
    this.last = performance.now();
    const loop = (t: number) => {
      this.raf = requestAnimationFrame(loop);
      this.frame(t);
    };
    this.raf = requestAnimationFrame(loop);
  }

  togglePause() {
    if (this.ended) return;
    this.paused = !this.paused;
    this.cb.onPause(this.paused);
  }

  setPaused(p: boolean) {
    this.paused = p;
  }

  private frame(t: number) {
    const dt = Math.min(0.1, (t - this.last) / 1000);
    this.last = t;
    const w = this.world;
    if (!this.paused) {
      this.acc += dt;
      let steps = 0;
      while (this.acc >= DT && steps < 6) {
        const inputs: Record<string, ReturnType<Controller['getInput']>> = {};
        for (const c of this.controllers) inputs[c.slotId] = c.getInput(w);
        w.step(inputs);
        const evs = w.drainEvents();
        this.renderer.handleEvents(evs, w.state);
        if (!this.attract) this.playSounds(evs);
        this.acc -= DT;
        steps++;
      }
      if (steps === 6) this.acc = 0;
    }
    this.renderer.render(w.state, this.paused ? 0 : dt);
    if (!this.attract) this.hud.update(w.state);
    if (w.state.phase === 'over' && !this.ended) {
      this.overT += dt;
      if (this.overT > (this.attract ? 1.2 : 2.3)) {
        this.ended = true;
        this.stop();
        this.cb.onEnd({ won: w.state.winnerTeam === 0, world: w });
      }
    }
  }

  private playSounds(evs: SimEvent[]) {
    const s = this.world.state;
    const mine = (id: number) => s.creatures.find((c) => c.id === id)?.slotId === this.localSlot;
    for (const e of evs) {
      switch (e.t) {
        case 'damage':
          if (e.dot) break;
          audio.play(e.crit ? 'crit' : e.eff > 1.1 ? 'super' : 'hit');
          break;
        case 'cast':
          if (mine(e.source)) audio.play('shoot');
          break;
        case 'dash':
          if (mine(e.source)) audio.play('dash');
          break;
        case 'faint': audio.play('faint'); break;
        case 'explode': audio.play('explode'); break;
        case 'lightning': audio.play('thunder'); break;
        case 'potion': audio.play('potion'); break;
        case 'spawn': audio.play('spawn'); break;
        case 'over': audio.play(e.winnerTeam === 0 ? 'win' : 'lose'); break;
      }
    }
  }

  stop() {
    cancelAnimationFrame(this.raf);
    window.removeEventListener('resize', this.onResize);
    this.renderer.dispose();
    this.input.detach();
    if (!this.attract) this.hud.destroy();
  }

  /** Abort without result (quit to menu). */
  abort() {
    this.ended = true;
    this.stop();
    const ctx = this.canvas.getContext('2d')!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }
}
