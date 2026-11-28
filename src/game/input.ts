import { BTN, type InputCommand } from '../sim/types';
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
      if (ke.code === 'Escape' || ke.code === 'KeyP') {
        this.onPause?.();
        return;
      }
      this.keys.add(ke.code);
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(ke.code)) e.preventDefault();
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
    let mx = 0;
    let my = 0;
    if (k.has('KeyW') || k.has('ArrowUp')) my -= 1;
    if (k.has('KeyS') || k.has('ArrowDown')) my += 1;
    if (k.has('KeyA') || k.has('ArrowLeft')) mx -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) mx += 1;
    const aim = toWorld(this.mouseX, this.mouseY);
    let buttons = 0;
    if (this.mouseButtons & 1 || k.has('KeyJ')) buttons |= BTN.basic;
    if (this.mouseButtons & 4 || k.has('KeyQ') || k.has('Digit1')) buttons |= BTN.skill1;
    if (this.mouseButtons & 2 || k.has('KeyE') || k.has('Digit2')) buttons |= BTN.skill2;
    if (k.has('KeyR') || k.has('KeyF') || k.has('Digit3')) buttons |= BTN.ult;
    if (k.has('Space') || k.has('ShiftLeft') || k.has('ShiftRight')) buttons |= BTN.dash;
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
