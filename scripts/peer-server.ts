/**
 * Local PeerJS broker for offline testing of "Игра с другом":
 *   npx tsx scripts/peer-server.ts      (port 9000)
 *   open http://localhost:5173/?peer=localhost:9000 in two tabs
 * In production the game uses PeerJS's free public broker instead.
 */
import { PeerServer } from 'peer';

const port = Number(process.env.PORT ?? 9000);
PeerServer({ port, path: '/', host: process.env.HOST ?? '0.0.0.0' });
console.log(`PeerJS broker on http://localhost:${port}/`);
