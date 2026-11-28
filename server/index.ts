/**
 * Authoritative multiplayer server.
 *
 *   npm run server            # ws://localhost:8787
 *   PORT=9000 npm run server
 *
 * For play over a home network without a terminal, see server/lan-app.ts
 * (built into double-click programs by `npm run build:lan`).
 */
import { WebSocketServer } from 'ws';
import { DEFAULT_PORT } from '../src/net/protocol';
import { attachMatchServer } from './matchServer';

const port = Number(process.env.PORT ?? DEFAULT_PORT);
const log = (s: string) => console.log(new Date().toISOString().slice(11, 19), s);
const wss = new WebSocketServer({ port });
attachMatchServer(wss, log);
log(`Wildbond server listening on ws://localhost:${port}`);
