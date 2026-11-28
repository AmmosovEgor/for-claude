/**
 * Authoritative match room. Runs anywhere (Node server, browser, tests):
 * it only depends on the simulation and a Transport per player.
 * Empty slots are filled with bots, so "all enemies are bots" today and
 * any of them can become a human tomorrow without changing the sim.
 */
import { CreatureBot } from '../ai/creatureBot';
import { Rng } from '../core/rng';
import { getSpecies, evolveForLevel } from '../data/species';
import { getBiome } from '../data/biomes';
import { defaultMoves } from '../run/run';
import type { InputCommand, MatchConfig, SlotConfig } from '../sim/types';
import { World } from '../sim/world';
import type { Controller } from '../game/controller';
import { RemoteController } from '../game/controller';
import { PROTOCOL_VERSION, type ClientMsg, type LobbyPlayer, type ServerMsg } from './protocol';
import type { Transport } from './transport';

interface Client {
  id: string;
  transport: Transport<ClientMsg, ServerMsg>;
  name: string;
  speciesId: string;
  slotId: string;
  ready: boolean;
  vsBot: boolean;
  controller: RemoteController;
}

export interface RoomOptions {
  capacity?: number;
  level?: number;
  snapshotEvery?: number;
  seed?: number;
  log?: (s: string) => void;
}

export class Room {
  clients: Client[] = [];
  world: World | null = null;
  private controllers: Controller[] = [];
  private nextClient = 1;
  private capacity: number;
  private level: number;
  private snapEvery: number;
  private rng: Rng;
  private pendingEvents: import('../sim/types').SimEvent[] = [];
  ended = false;

  constructor(readonly id: string, private opts: RoomOptions = {}) {
    this.capacity = opts.capacity ?? 2;
    this.level = opts.level ?? 20;
    this.snapEvery = opts.snapshotEvery ?? 2;
    this.rng = new Rng(opts.seed ?? Date.now() >>> 0);
  }

  get full() {
    return this.clients.length >= this.capacity;
  }

  join(transport: Transport<ClientMsg, ServerMsg>) {
    let client: Client | null = null;
    transport.onMessage((m) => {
      if (m.t === 'hello') {
        if (client) return;
        if (m.v !== PROTOCOL_VERSION) {
          transport.send({ t: 'error', message: `Версия протокола ${m.v} не поддерживается (нужна ${PROTOCOL_VERSION})` });
          transport.close();
          return;
        }
        if (this.full || this.world) {
          transport.send({ t: 'error', message: 'Комната заполнена или бой уже идёт' });
          transport.close();
          return;
        }
        const sp = getSpecies(m.speciesId) ? m.speciesId : 'ugolek';
        const slotId = `p${this.clients.length + 1}`;
        client = {
          id: `c${this.nextClient++}`, transport, name: String(m.name).slice(0, 20) || 'Игрок', speciesId: sp, slotId,
          ready: false, vsBot: false, controller: new RemoteController(slotId),
        };
        this.clients.push(client);
        transport.send({ t: 'welcome', clientId: client.id, slotId, room: this.id });
        this.broadcastLobby();
        this.opts.log?.(`[${this.id}] ${client.name} joined as ${slotId}`);
      } else if (!client) {
        return;
      } else if (m.t === 'ready') {
        client.ready = true;
        client.vsBot = !!m.vsBot;
        this.broadcastLobby();
        this.maybeStart();
      } else if (m.t === 'input') {
        client.controller.push(sanitize(m.cmd));
      } else if (m.t === 'ping') {
        transport.send({ t: 'pong', at: m.at });
      } else if (m.t === 'leave') {
        transport.close();
      }
    });
    transport.onClose(() => {
      if (!client) return;
      this.opts.log?.(`[${this.id}] ${client.name} left`);
      this.clients = this.clients.filter((c) => c !== client);
      // A player that leaves mid-match is replaced by a bot.
      if (this.world) {
        const idx = this.controllers.findIndex((c) => c.slotId === client!.slotId);
        if (idx >= 0) this.controllers[idx] = new CreatureBot(client.slotId, 0.6, 99);
      } else this.broadcastLobby();
    });
  }

  private broadcastLobby() {
    const players: LobbyPlayer[] = this.clients.map((c) => ({ id: c.id, name: c.name, speciesId: c.speciesId, ready: c.ready, slotId: c.slotId }));
    this.broadcast({ t: 'lobby', players, capacity: this.capacity });
  }

  private broadcast(m: ServerMsg) {
    for (const c of this.clients) if (c.transport.open) c.transport.send(m);
  }

  private maybeStart() {
    if (this.world) return;
    const allReady = this.clients.length > 0 && this.clients.every((c) => c.ready);
    const vsBot = this.clients.length === 1 && this.clients[0].vsBot;
    if (!allReady || (this.clients.length < this.capacity && !vsBot)) return;
    this.start();
  }

  buildConfig(): MatchConfig {
    const r = this.rng;
    const lvl = this.level;
    const mk = (speciesId: string) => {
      const sp = getSpecies(evolveForLevel(speciesId, lvl));
      return { speciesId: sp.id, level: lvl, moves: defaultMoves(sp, lvl), mods: [] };
    };
    const slots: SlotConfig[] = [];
    for (let i = 0; i < this.capacity; i++) {
      const c = this.clients[i];
      const slotId = `p${i + 1}`;
      const species = c?.speciesId ?? r.pick(['ugolek', 'kapelka', 'rostok', 'iskrik', 'kamushek', 'snezhok', 'tenek', 'pushinka']);
      slots.push({
        id: slotId, team: i, name: c?.name ?? 'Бот', controller: c ? 'remote' : 'bot', skill: 0.7, roster: [mk(species)],
        trainer: { name: c?.name ?? 'Бот', look: r.int(1, 99999), traits: ['tt_tactician'], bond: 50, potions: 1, superPotions: 0, tonics: 0, potionPower: 0 },
      });
    }
    const biome = r.pick(['meadow', 'forest', 'volcano', 'coast', 'peaks', 'canyon', 'glacier', 'ruins', 'cliffs', 'swamp']);
    const weather = r.weighted(Object.entries(getBiome(biome).weather), ([, w]) => w)[0];
    return {
      seed: r.int(1, 2 ** 31), kind: 'pvp', title: 'Дуэль',
      env: { biome, weather, timeOfDay: r.pick(['dawn', 'day', 'day', 'dusk', 'night'] as const), season: r.pick(['spring', 'summer', 'autumn', 'winter'] as const), rules: [] },
      slots,
    };
  }

  start() {
    const cfg = this.buildConfig();
    this.world = World.create(cfg);
    this.controllers = cfg.slots.map((s) => {
      const c = this.clients.find((x) => x.slotId === s.id);
      return c ? c.controller : new CreatureBot(s.id, s.skill, cfg.seed ^ s.id.length);
    });
    for (const c of this.clients) c.transport.send({ t: 'start', config: cfg, slotId: c.slotId });
    this.opts.log?.(`[${this.id}] match started (${cfg.slots.map((s) => s.controller).join(' vs ')})`);
  }

  /** Advance one simulation tick. Call at TICK_RATE. */
  tick() {
    const w = this.world;
    if (!w || this.ended) return;
    const inputs: Record<string, InputCommand> = {};
    for (const c of this.controllers) inputs[c.slotId] = c.getInput(w);
    w.step(inputs);
    this.pendingEvents.push(...w.drainEvents());
    if (w.state.tick % this.snapEvery === 0 || w.state.phase === 'over') {
      w.state.rng = w.rng.state;
      this.broadcast({ t: 'snap', tick: w.state.tick, state: w.state, events: this.pendingEvents });
      this.pendingEvents = [];
    }
    if (w.state.phase === 'over' && w.state.phaseTime > 2) {
      this.ended = true;
      this.broadcast({ t: 'end', winnerTeam: w.state.winnerTeam });
    }
  }
}

function sanitize(c: InputCommand): InputCommand {
  const n = (v: unknown, lo: number, hi: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : 0);
  return { mx: n(c?.mx, -1, 1), my: n(c?.my, -1, 1), ax: n(c?.ax, -5000, 5000), ay: n(c?.ay, -5000, 5000), buttons: n(c?.buttons, 0, 255) | 0 };
}
