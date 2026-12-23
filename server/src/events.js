import { EventEmitter } from 'node:events';

// In-process message bus. The simulator emits 'ball' here after a ball is
// saved; the WebSocket hub (M3) listens and fans it out to fans.
// 'broadcast' carries anything else every fan of a match should get, such as the
// new leaderboard: { type, matchId, ... }.
// For two server instances (G1) this is where Redis pub/sub plugs in.
export const bus = new EventEmitter();
bus.setMaxListeners(0); // many listeners are fine (one per subsystem)
