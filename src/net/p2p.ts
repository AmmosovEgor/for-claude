/**
 * Browser-to-browser multiplayer over WebRTC (PeerJS). No game server needed:
 * the player who creates a room runs the authoritative Room in their own tab,
 * exactly like the Node server does, and the friend connects by room code.
 * PeerJS's free public broker is used only to introduce the two browsers.
 */
import Peer, { type DataConnection, type PeerOptions } from 'peerjs';
import { Room } from './room';
import type { AnyMsg, ClientMsg, ServerMsg } from './protocol';
import { loopbackPair, type Transport } from './transport';
import { TICK_RATE } from '../sim/world';

const ID_PREFIX = 'uzy-stihiy-v1-';
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** `?peer=host:port` points at a self-hosted PeerServer (used by tests). */
function peerOptions(): PeerOptions {
  const custom = new URLSearchParams(location.search).get('peer');
  if (custom) {
    const [host, port] = custom.split(':');
    return { host, port: Number(port || 9000), path: '/', secure: false, debug: 0 };
  }
  return { debug: 0 };
}

export function makeRoomCode(): string {
  let s = '';
  for (let i = 0; i < 5; i++) s += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  return s;
}

export function normalizeCode(code: string): string {
  return code.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
}

/** A PeerJS data channel as a Transport (JSON strings over a reliable channel). */
export class PeerTransport<In extends AnyMsg, Out extends AnyMsg> implements Transport<In, Out> {
  open = true;
  private msgCbs: ((m: In) => void)[] = [];
  private closeCbs: (() => void)[] = [];

  constructor(private conn: DataConnection) {
    conn.on('data', (d) => {
      let m: In;
      try {
        m = JSON.parse(String(d)) as In;
      } catch {
        return;
      }
      for (const cb of this.msgCbs) cb(m);
    });
    const closed = () => {
      if (!this.open) return;
      this.open = false;
      for (const cb of this.closeCbs) cb();
    };
    conn.on('close', closed);
    conn.on('error', closed);
    conn.peerConnection?.addEventListener('connectionstatechange', () => {
      const st = conn.peerConnection?.connectionState;
      if (st === 'failed' || st === 'closed' || st === 'disconnected') closed();
    });
  }

  /** Whether WebRTC found a direct path or fell back to a TURN relay (slower). */
  async route(): Promise<string> {
    const pc = this.conn.peerConnection;
    if (!pc) return '';
    try {
      const stats = await pc.getStats();
      let pairId = '';
      stats.forEach((r) => {
        if (r.type === 'transport' && r.selectedCandidatePairId) pairId = r.selectedCandidatePairId;
      });
      let pair: { localCandidateId?: string; remoteCandidateId?: string } | null = null;
      stats.forEach((r) => {
        if (r.type === 'candidate-pair' && (r.id === pairId || (!pairId && r.nominated && r.state === 'succeeded'))) pair = r;
      });
      if (!pair) return '';
      const p = pair as { localCandidateId?: string; remoteCandidateId?: string };
      const local = p.localCandidateId ? stats.get(p.localCandidateId) : null;
      const remote = p.remoteCandidateId ? stats.get(p.remoteCandidateId) : null;
      const relay = local?.candidateType === 'relay' || remote?.candidateType === 'relay';
      return relay ? '⚠️ через ретранслятор' : 'напрямую';
    } catch {
      return '';
    }
  }

  send(m: Out) {
    if (!this.open) return;
    try {
      this.conn.send(JSON.stringify(m));
    } catch {
      /* channel closing */
    }
  }
  onMessage(cb: (m: In) => void) {
    this.msgCbs.push(cb);
  }
  onClose(cb: () => void) {
    this.closeCbs.push(cb);
  }
  close() {
    this.conn.close();
  }
}

function errorText(e: { type?: string } | Error): string {
  const t = (e as { type?: string }).type;
  switch (t) {
    case 'peer-unavailable': return 'Комната не найдена. Проверьте код.';
    case 'unavailable-id': return 'Код занят, попробуйте ещё раз.';
    case 'network':
    case 'server-error':
    case 'socket-error':
    case 'socket-closed': return 'Нет связи с сервисом соединения. Проверьте интернет.';
    case 'browser-incompatible': return 'Браузер не поддерживает WebRTC.';
    default: return 'Не удалось соединиться.';
  }
}

/** The room owner's side: hosts the Room, ticks it, accepts the friend. */
export class P2PHost {
  room!: Room;
  /** Client end of the owner's own connection to the room. */
  readonly local: Transport<ServerMsg, ClientMsg>;
  private localServerEnd: Transport<ClientMsg, ServerMsg>;
  private guests: PeerTransport<ClientMsg, ServerMsg>[] = [];
  private timer = 0;
  onGuestsChanged: (() => void) | null = null;

  private constructor(private peer: Peer, readonly code: string, private level: number) {
    const [client, server] = loopbackPair<ClientMsg, ServerMsg>();
    this.local = client;
    this.localServerEnd = server;
    this.newRoom();
    peer.on('connection', (conn) => {
      conn.on('open', () => {
        const t = new PeerTransport<ClientMsg, ServerMsg>(conn);
        this.guests.push(t);
        t.onClose(() => {
          this.guests = this.guests.filter((g) => g !== t);
          this.onGuestsChanged?.();
        });
        this.room.join(t);
        this.onGuestsChanged?.();
      });
    });
    this.startLoop();
  }

  static create(level = 20): Promise<P2PHost> {
    const attempt = (left: number): Promise<P2PHost> =>
      new Promise((resolve, reject) => {
        const code = makeRoomCode();
        const peer = new Peer(ID_PREFIX + code, peerOptions());
        const timeout = setTimeout(() => {
          peer.destroy();
          reject(new Error('Сервис соединения не отвечает. Проверьте интернет.'));
        }, 15000);
        peer.on('open', () => {
          clearTimeout(timeout);
          resolve(new P2PHost(peer, code, level));
        });
        peer.on('error', (e) => {
          clearTimeout(timeout);
          peer.destroy();
          if ((e as { type?: string }).type === 'unavailable-id' && left > 0) attempt(left - 1).then(resolve, reject);
          else reject(new Error(errorText(e)));
        });
      });
    return attempt(3);
  }

  get guestCount() {
    return this.guests.length;
  }

  /** Network path to the (first) friend, for the HUD. */
  route(): Promise<string> {
    return this.guests[0]?.route() ?? Promise.resolve('');
  }

  /** Fresh room for the next match; everyone connected is carried over. */
  private newRoom() {
    this.room = new Room(this.code, { capacity: 2, level: this.level, snapshotEvery: 2 });
    this.room.join(this.localServerEnd);
    for (const g of this.guests) if (g.open) this.room.join(g);
  }

  private startLoop() {
    const step = 1000 / TICK_RATE;
    let last = performance.now();
    let acc = 0;
    this.timer = window.setInterval(() => {
      const now = performance.now();
      acc = Math.min(acc + (now - last), step * 8);
      last = now;
      while (acc >= step) {
        acc -= step;
        this.room.tick();
        if (this.room.ended) this.newRoom();
      }
    }, 4);
  }

  close() {
    clearInterval(this.timer);
    for (const g of this.guests) g.close();
    this.local.close();
    this.peer.destroy();
  }
}

/** The friend's side: connect to a room by code. */
export function joinP2P(code: string): Promise<{ transport: PeerTransport<ServerMsg, ClientMsg>; close: () => void }> {
  return new Promise((resolve, reject) => {
    const peer = new Peer(peerOptions());
    let settled = false;
    const fail = (msg: string) => {
      if (settled) return;
      settled = true;
      peer.destroy();
      reject(new Error(msg));
    };
    const timeout = setTimeout(() => fail('Комната не отвечает. Проверьте код и что друг не закрыл вкладку.'), 20000);
    peer.on('error', (e) => {
      clearTimeout(timeout);
      fail(errorText(e));
    });
    peer.on('open', () => {
      const conn = peer.connect(ID_PREFIX + normalizeCode(code), { reliable: true, serialization: 'raw' });
      conn.on('open', () => {
        clearTimeout(timeout);
        settled = true;
        const transport = new PeerTransport<ServerMsg, ClientMsg>(conn);
        resolve({ transport, close: () => { transport.close(); peer.destroy(); } });
      });
    });
  });
}
