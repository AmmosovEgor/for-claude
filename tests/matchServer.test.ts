import { afterAll, describe, expect, it } from 'vitest';
import WebSocket, { WebSocketServer } from 'ws';
import { attachMatchServer } from '../server/matchServer';
import { PROTOCOL_VERSION, type ClientMsg, type ServerMsg } from '../src/net/protocol';

const wss = new WebSocketServer({ port: 0, host: '127.0.0.1' });
await new Promise<void>((r) => wss.on('listening', () => r()));
const srv = attachMatchServer(wss);
const port = (wss.address() as { port: number }).port;

afterAll(() => {
  srv.close();
  wss.close();
});

function client() {
  const ws = new WebSocket(`ws://127.0.0.1:${port}`);
  const inbox: ServerMsg[] = [];
  ws.on('message', (d) => inbox.push(JSON.parse(String(d))));
  const send = (m: ClientMsg) => ws.send(JSON.stringify(m));
  const opened = new Promise<void>((r) => ws.on('open', () => r()));
  return { ws, inbox, send, opened };
}

const waitFor = async (fn: () => boolean, ms = 8000) => {
  const t0 = Date.now();
  while (!fn()) {
    if (Date.now() - t0 > ms) throw new Error('timeout');
    await new Promise((r) => setTimeout(r, 20));
  }
};

describe('websocket match server', () => {
  it('starts a duel and offers a rematch to the same players', async () => {
    const a = client();
    const b = client();
    await Promise.all([a.opened, b.opened]);
    a.send({ t: 'hello', v: PROTOCOL_VERSION, name: 'A', speciesId: 'ugolek' });
    b.send({ t: 'hello', v: PROTOCOL_VERSION, name: 'B', speciesId: 'kapelka' });
    await waitFor(() => a.inbox.some((m) => m.t === 'lobby' && m.players.length === 2));
    a.send({ t: 'ready' });
    b.send({ t: 'ready' });
    await waitFor(() => a.inbox.some((m) => m.t === 'start') && b.inbox.some((m) => m.t === 'start'));
    await waitFor(() => a.inbox.some((m) => m.t === 'snap'));

    // Finish the match quickly.
    const entry = [...srv.rooms.values()].find((e) => e.room.world);
    entry!.room.world!.state.phase = 'over';
    entry!.room.world!.state.winnerTeam = 0;
    await waitFor(() => a.inbox.some((m) => m.t === 'end') && b.inbox.some((m) => m.t === 'end'));

    // Rematch: both say hello again and land in a fresh room together.
    const startsBefore = a.inbox.filter((m) => m.t === 'start').length;
    await new Promise((r) => setTimeout(r, 50));
    a.send({ t: 'hello', v: PROTOCOL_VERSION, name: 'A', speciesId: 'ugolek' });
    b.send({ t: 'hello', v: PROTOCOL_VERSION, name: 'B', speciesId: 'kapelka' });
    a.send({ t: 'ready' });
    b.send({ t: 'ready' });
    await waitFor(() => a.inbox.filter((m) => m.t === 'start').length > startsBefore);
    expect(b.inbox.filter((m) => m.t === 'start').length).toBe(startsBefore + 1);
    a.ws.close();
    b.ws.close();
  }, 20000);
});
