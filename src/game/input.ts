import { BTN, type InputCommand } from '../sim/types';
import { getSettings, isBound, isPressed } from './settings';
import type { Controller } from './controller';
import type { World } from '../sim/world';

/** Keyboard + mouse -> InputCommand. */
export class InputManager {
  keys = new Set<string>();
  mouseX = 0;
  mouseY = 0;
  mouseButtons = 0;
  private handlers: [EventTarget, string, EventListener][] = [];
  onPause: (() => void) | null = null;

  attach(canvas: HTMLCanvasElement) {
    const on = (t: EventTarget, ev: string, fn: EventListener, opts?: AddEventListenerOptions) => {
      t.addEventListener(ev, fn, opts);
      this.handlers.push([t, ev, fn]);
    };
    on(window, 'keydown', (e) => {
      const ke = e as KeyboardEvent;
      // Esc always pauses, whatever the bindings say.
      if (ke.code === 'Escape' || getSettings().bindings.pause.includes(ke.code)) {
        if (!ke.repeat) this.onPause?.();
        return;
      }
      this.keys.add(ke.code);
      if (isBound(ke.code) || ['Space', 'Tab', 'ArrowUp', 'ArrowDown'].includes(ke.code)) e.preventDefault();
    });
    on(window, 'keyup', (e) => this.keys.delete((e as KeyboardEvent).code));
    on(window, 'blur', () => {
      this.keys.clear();
      this.mouseButtons = 0;
    });
    on(canvas, 'mousemove', (e) => {
      const r = canvas.getBoundingClientRect();
      this.mouseX = (e as MouseEvent).clientX - r.left;
      this.mouseY = (e as MouseEvent).clientY - r.top;
    });
    on(canvas, 'mousedown', (e) => {
      const me = e as MouseEvent;
      this.mouseButtons |= 1 << me.button;
      e.preventDefault();
    });
    // Side mouse buttons would otherwise navigate back/forward.
    on(canvas, 'auxclick', (e) => e.preventDefault());
    on(window, 'mouseup', (e) => {
      this.mouseButtons &= ~(1 << (e as MouseEvent).button);
    });
    on(canvas, 'contextmenu', (e) => e.preventDefault());
  }

  detach() {
    for (const [t, ev, fn] of this.handlers) t.removeEventListener(ev, fn);
    this.handlers = [];
    this.keys.clear();
    this.mouseButtons = 0;
  }

  command(toWorld: (x: number, y: number) => { x: number; y: number }): InputCommand {
    const k = this.keys;
    const m = this.mouseButtons;
    const mx = (isPressed('right', k, m) ? 1 : 0) - (isPressed('left', k, m) ? 1 : 0);
    const my = (isPressed('down', k, m) ? 1 : 0) - (isPressed('up', k, m) ? 1 : 0);
    const aim = toWorld(this.mouseX, this.mouseY);
    let buttons = 0;
    if (isPressed('basic', k, m)) buttons |= BTN.basic;
    if (isPressed('skill1', k, m)) buttons |= BTN.skill1;
    if (isPressed('skill2', k, m)) buttons |= BTN.skill2;
    if (isPressed('ult', k, m)) buttons |= BTN.ult;
    if (isPressed('dash', k, m)) buttons |= BTN.dash;
    return { mx, my, ax: aim.x, ay: aim.y, buttons };
  }
}

export class LocalController implements Controller {
  readonly kind = 'local' as const;
  constructor(readonly slotId: string, private input: InputManager, private toWorld: (x: number, y: number) => { x: number; y: number }) {}
  getInput(_w: World): InputCommand {
    return this.input.command(this.toWorld);
  }
}
