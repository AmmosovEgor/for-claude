import type { InputCommand } from '../sim/types';
import type { World } from '../sim/world';

/**
 * Anything that can drive a slot: the local keyboard, a bot, or a remote peer.
 * The simulation does not care which one it is — this is the seam that lets
 * bots be swapped for human players over the network later.
 */
export interface Controller {
  readonly slotId: string;
  readonly kind: 'local' | 'bot' | 'remote';
  getInput(world: World): InputCommand;
}

/** Receives commands from the network; repeats the last one if a packet is late. */
export class RemoteController implements Controller {
  readonly kind = 'remote' as const;
  private last: InputCommand = { mx: 0, my: 0, ax: 0, ay: 0, buttons: 0 };
  constructor(readonly slotId: string) {}
  push(cmd: InputCommand) {
    this.last = cmd;
  }
  getInput(): InputCommand {
    return this.last;
  }
}

/** Quantize a command for the wire (and for deterministic replays). */
export function quantizeInput(c: InputCommand): InputCommand {
  const q = (v: number) => Math.round(v * 100) / 100;
  return { mx: q(c.mx), my: q(c.my), ax: Math.round(c.ax), ay: Math.round(c.ay), buttons: c.buttons | 0 };
}
