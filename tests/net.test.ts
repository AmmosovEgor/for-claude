import { describe, expect, it } from 'vitest';
import { PROTOCOL_VERSION, type ClientMsg, type ServerMsg } from '../src/net/protocol';
import { Room } from '../src/net/room';
import { loopbackPair } from '../src/net/transport';

function client(room: Room, name: string, speciesId: string) {
  const [clientEnd, serverEnd] = loopbackPair<ClientMsg, ServerMsg>();
  const inbox: ServerMsg[] = [];
  clientEnd.onMessage((m) => inbox.push(m));
  room.join(serverEnd);
  clientEnd.send({ t: 'hello', v: PROTOCOL_VERSION, name, speciesId });
  return { t: clientEnd, inbox };
}

describe('authoritative room over loopback transport', () => {
  it('runs a full match between two remote players with snapshots', () => {
    const room = new Room('test', { seed: 11, level: 12 });
    const a = client(room, 'Аня', 'ugolek');
    const b = client(room, 'Боря', 'kapelka');
    expect(a.inbox.find((m) => m.t === 'welcome')).toBeTruthy();
    a.t.send({ t: 'ready' });
    b.t.send({ t: 'ready' });
    const start = a.inbox.find((m) => m.t === 'start');
    expect(start).toBeTruthy();

    // Player B leaves mid-match and is replaced by a bot; A keeps attacking.
    for (let tick = 0; tick < 60 * 240 && !room.ended; tick++) {
      const snap = [...a.inbox].reverse().find((m) => m.t === 'snap');
      const foe = snap && snap.t === 'snap' ? snap.state.creatures.find((c) => c.team === 1 && c.alive) : undefined;
      a.t.send({ t: 'input', tick, cmd: { mx: 0, my: 0, ax: foe?.x ?? 700, ay: foe?.y ?? 200, buttons: 1 | (tick % 120 === 0 ? 2 : 0) } });
      if (tick === 300) b.t.close();
      room.tick();
    }
    expect(a.inbox.filter((m) => m.t === 'snap').length).toBeGreaterThan(50);
    expect(room.ended).toBe(true);
    expect(a.inbox.some((m) => m.t === 'end')).toBe(true);
  });

  it('rejects wrong protocol versions', () => {
    const room = new Room('v');
    const [c, s] = loopbackPair<ClientMsg, ServerMsg>();
    const inbox: ServerMsg[] = [];
    c.onMessage((m) => inbox.push(m));
    room.join(s);
    c.send({ t: 'hello', v: 999, name: 'x', speciesId: 'ugolek' });
    expect(inbox[0]?.t).toBe('error');
  });
});
