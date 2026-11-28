import type { AnyMsg } from './protocol';

/** Minimal message pipe. Implemented by WebSocket (browser/Node) and an in-memory loopback. */
export interface Transport<In extends AnyMsg = AnyMsg, Out extends AnyMsg = AnyMsg> {
  send(msg: Out): void;
  onMessage(cb: (msg: In) => void): void;
  onClose(cb: () => void): void;
  close(): void;
  readonly open: boolean;
}

/** Browser WebSocket transport. */
export class WebSocketTransport<In extends AnyMsg, Out extends AnyMsg> implements Transport<In, Out> {
  private ws: WebSocket;
  private msgCbs: ((m: In) => void)[] = [];
  private closeCbs: (() => void)[] = [];
  private queue: string[] = [];
  open = false;

  constructor(url: string) {
    this.ws = new WebSocket(url);
    this.ws.onopen = () => {
      this.open = true;
      for (const q of this.queue) this.ws.send(q);
      this.queue = [];
    };
    this.ws.onmessage = (e) => {
      let m: In;
      try {
        m = JSON.parse(String(e.data));
      } catch {
        return;
      }
      for (const cb of this.msgCbs) cb(m);
    };
    this.ws.onclose = () => {
      this.open = false;
      for (const cb of this.closeCbs) cb();
    };
    this.ws.onerror = () => this.ws.close();
  }

  send(msg: Out) {
    const s = JSON.stringify(msg);
    if (this.open) this.ws.send(s);
    else this.queue.push(s);
  }

  onMessage(cb: (m: In) => void) {
    this.msgCbs.push(cb);
  }

  onClose(cb: () => void) {
    this.closeCbs.push(cb);
  }

  close() {
    this.ws.close();
  }
}

/** One end of an in-memory pipe. */
class LoopEnd<I extends AnyMsg, O extends AnyMsg> implements Transport<I, O> {
  open = true;
  peer!: LoopEnd<O, I>;
  private msgCbs: ((m: I) => void)[] = [];
  private closeCbs: (() => void)[] = [];

  send(m: O) {
    if (!this.open) return;
    // Round-trip through JSON so tests see exactly what the wire would carry.
    this.peer.deliver(JSON.parse(JSON.stringify(m)) as O);
  }
  deliver(m: I) {
    for (const cb of this.msgCbs) cb(m);
  }
  onMessage(cb: (m: I) => void) {
    this.msgCbs.push(cb);
  }
  onClose(cb: () => void) {
    this.closeCbs.push(cb);
  }
  close() {
    if (!this.open) return;
    this.open = false;
    this.peer.remoteClosed();
    for (const cb of this.closeCbs) cb();
  }
  remoteClosed() {
    if (!this.open) return;
    this.open = false;
    for (const cb of this.closeCbs) cb();
  }
}

/** In-process pair of connected transports (tests, offline server, hot-seat). */
export function loopbackPair<A extends AnyMsg, B extends AnyMsg>(): [Transport<B, A>, Transport<A, B>] {
  const a = new LoopEnd<B, A>();
  const b = new LoopEnd<A, B>();
  a.peer = b;
  b.peer = a;
  return [a, b];
}
