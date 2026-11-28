/**
 * Match rooms over WebSockets, shared by the standalone server (`npm run server`)
 * and the double-click LAN app. Each room runs the deterministic World at 60
 * ticks/s with bots in empty slots; after a match the same players are moved
 * into a fresh room so "Реванш" works without reconnecting.
 */
import type { WebSocket, WebSocketServer } from 'ws';
import type { ClientMsg, ServerMsg } from '../src/net/protocol';
import { Room } from '../src/net/room';
import type { Transport } from '../src/net/transport';
import { TICK_RATE } from '../src/sim/world';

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

interface Entry {
  room: Room;
  members: Transport<ClientMsg, ServerMsg>[];
}

export function attachMatchServer(wss: WebSocketServer, log: (s: string) => void = () => {}) {
  const rooms = new Map<string, Entry>();
  let seq = 1;

  const newEntry = (members: Transport<ClientMsg, ServerMsg>[] = []): Entry => {
    const id = `room-${seq++}`;
    const e: Entry = { room: new Room(id, { log }), members: [] };
    for (const m of members) if (m.open) { e.members.push(m); e.room.join(m); }
    rooms.set(id, e);
    return e;
  };

  wss.on('connection', (ws) => {
    let e = [...rooms.values()].find((x) => !x.room.full && !x.room.world);
    if (!e) e = newEntry();
    const t = wrap(ws);
    e.members.push(t);
    e.room.join(t);
  });

  // Fixed-timestep loop: setInterval jitters, so catch up on elapsed real time.
  const STEP_MS = 1000 / TICK_RATE;
  let last = performance.now();
  let acc = 0;
  const timer = setInterval(() => {
    const now = performance.now();
    acc = Math.min(acc + (now - last), STEP_MS * 10);
    last = now;
    while (acc >= STEP_MS) {
      acc -= STEP_MS;
      for (const e of rooms.values()) e.room.tick();
    }
    for (const [id, e] of rooms) {
      const open = e.members.filter((m) => m.open);
      if (e.room.ended) {
        rooms.delete(id);
        if (open.length) newEntry(open); // rematch room for the same players
      } else if (e.room.world && open.length === 0) {
        rooms.delete(id);
      }
    }
  }, 4);
  return { rooms, close: () => clearInterval(timer) };
}
