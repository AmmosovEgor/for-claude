/**
 * Authoritative multiplayer server (experimental).
 *
 *   npm run server            # ws://localhost:8787
 *   PORT=9000 npm run server
 *
 * Every room runs the exact same deterministic World as the browser game,
 * at 60 ticks/s, with bots in any slot that has no human.
 */
import { WebSocketServer, type WebSocket } from 'ws';
import { DEFAULT_PORT, type ClientMsg, type ServerMsg } from '../src/net/protocol';
import { Room } from '../src/net/room';
import type { Transport } from '../src/net/transport';
import { TICK_RATE } from '../src/sim/world';

const port = Number(process.env.PORT ?? DEFAULT_PORT);
const wss = new WebSocketServer({ port });
const rooms = new Map<string, Room>();
let roomSeq = 1;
const log = (s: string) => console.log(new Date().toISOString().slice(11, 19), s);

function wrap(ws: WebSocket): Transport<ClientMsg, ServerMsg> {
  const t = {
    open: true,
    send(m: ServerMsg) {
      if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(m));
    },
    onMessage(cb: (m: ClientMsg) => void) {
      ws.on('message', (data) => {
        try {
          cb(JSON.parse(String(data)) as ClientMsg);
        } catch {
          /* ignore malformed */
        }
      });
    },
    onClose(cb: () => void) {
      ws.on('close', () => {
        t.open = false;
        cb();
      });
    },
    close() {
      ws.close();
    },
  };
  return t;
}

function findRoom(): Room {
  for (const r of rooms.values()) if (!r.full && !r.world) return r;
  const id = `room-${roomSeq++}`;
  const r = new Room(id, { log });
  rooms.set(id, r);
  return r;
}

wss.on('connection', (ws) => {
  const room = findRoom();
  room.join(wrap(ws));
});

// Fixed-timestep loop: setInterval jitters, so catch up on elapsed real time.
const STEP_MS = 1000 / TICK_RATE;
let last = performance.now();
let acc = 0;
setInterval(() => {
  const now = performance.now();
  acc = Math.min(acc + (now - last), STEP_MS * 10);
  last = now;
  while (acc >= STEP_MS) {
    acc -= STEP_MS;
    for (const r of rooms.values()) r.tick();
  }
  for (const [id, r] of rooms) {
    const nobody = r.clients.every((c) => !c.transport.open);
    if ((r.ended || r.world) && nobody) rooms.delete(id);
  }
}, 4);

log(`Wildbond server listening on ws://localhost:${port}`);
