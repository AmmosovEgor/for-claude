/**
 * Wire protocol for multiplayer. Plain JSON messages.
 *
 * Model: server-authoritative. Clients send InputCommands; the server owns
 * the World, runs bots for empty slots and broadcasts WorldState snapshots.
 * Because the simulation is deterministic and snapshots are plain data, the
 * same protocol can later be upgraded to client prediction / rollback.
 */
import type { InputCommand, MatchConfig, SimEvent, WorldState } from '../sim/types';

export const PROTOCOL_VERSION = 1;
export const DEFAULT_PORT = 8787;

export interface LobbyPlayer {
  id: string;
  name: string;
  speciesId: string;
  ready: boolean;
  slotId: string;
}

export type ClientMsg =
  | { t: 'hello'; v: number; name: string; speciesId: string; room?: string }
  | { t: 'ready'; vsBot?: boolean }
  | { t: 'input'; tick: number; cmd: InputCommand }
  | { t: 'ping'; at: number }
  | { t: 'leave' };

export type ServerMsg =
  | { t: 'welcome'; clientId: string; slotId: string; room: string }
  | { t: 'lobby'; players: LobbyPlayer[]; capacity: number }
  | { t: 'start'; config: MatchConfig; slotId: string }
  | { t: 'snap'; tick: number; state: WorldState; events: SimEvent[] }
  | { t: 'end'; winnerTeam: number | null }
  | { t: 'pong'; at: number }
  | { t: 'error'; message: string };

export type AnyMsg = ClientMsg | ServerMsg;
