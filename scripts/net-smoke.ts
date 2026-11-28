/**
 * Connects two WebSocket clients to a running server and plays a short match.
 *   npm run server   (in another terminal)
 *   npx tsx scripts/net-smoke.ts [ws://localhost:8787]
 */
import WebSocket from 'ws';
import { PROTOCOL_VERSION, type ClientMsg, type ServerMsg } from '../src/net/protocol';

const url = process.argv[2] ?? 'ws://localhost:8787';
let snaps = 0;
let ended = 0;

function player(name: string, species: string, vsBot = false) {
  const ws = new WebSocket(url);
  const send = (m: ClientMsg) => ws.send(JSON.stringify(m));
  let foe = { x: 700, y: 200 };
  ws.on('open', () => send({ t: 'hello', v: PROTOCOL_VERSION, name, speciesId: species }));
  ws.on('message', (d) => {
    const m = JSON.parse(String(d)) as ServerMsg;
    if (m.t === 'welcome') send({ t: 'ready', vsBot });
    if (m.t === 'snap') {
      snaps++;
      const me = m.state.slots.find((s) => s.name === name);
      const f = m.state.creatures.find((c) => c.team !== me?.team && c.alive);
      if (f) foe = { x: f.x, y: f.y };
      send({ t: 'input', tick: m.tick, cmd: { mx: Math.sin(m.tick / 30), my: 0, ax: foe.x, ay: foe.y, buttons: 1 | (m.tick % 200 === 0 ? 2 : 0) } });
    }
    if (m.t === 'end') {
      ended++;
      console.log(`${name}: match ended, winner team ${m.winnerTeam}`);
      ws.close();
    }
  });
  return ws;
}

player('Аня', 'ugolek');
player('Боря', 'kapelka');
const timer = setInterval(() => {
  if (ended >= 2) {
    console.log(`OK: ${snaps} snapshots received`);
    clearInterval(timer);
    process.exit(0);
  }
}, 200);
setTimeout(() => {
  console.log(`TIMEOUT: snaps=${snaps} ended=${ended}`);
  process.exit(1);
}, 240_000);
