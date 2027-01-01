import crypto from 'crypto';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocket, WebSocketServer } from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

type MapId = 'hideout' | 'factory' | 'unrecord';
type WeaponId = 'makarov' | 'ak74m' | 'toz34' | 'ksvk' | null;

interface PlayerState {
  id: string;
  name: string;
  color: string;
  mapId: MapId;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  crouching: boolean;
  lean: number;
  flashlightOn: boolean;
  weapon: WeaponId;
}

interface ConnectedClient {
  id: string;
  ws: WebSocket;
  roomCode: string | null;
  alive: boolean;
  state: PlayerState;
  lastMoveAt: number;
}

interface CoopRoom {
  code: string;
  hostId: string;
  mapId: MapId;
  clients: Map<string, ConnectedClient>;
  createdAt: number;
}

const PORT = Number(process.env.PORT || 3000);
const MAX_PLAYERS_PER_ROOM = 4;
const ALLOWED_MAPS = new Set<MapId>(['hideout', 'factory', 'unrecord']);
const ALLOWED_WEAPONS = new Set<string>(['makarov', 'ak74m', 'toz34', 'ksvk']);
const OPERATOR_COLORS = ['#c89d54', '#72b0e0', '#8fc77f', '#d97a66'];

const rooms = new Map<string, CoopRoom>();
const ROOM_CODE_RE = /^[A-Z0-9]{4,6}$/;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateRoomCode(): string {
  for (let attempt = 0; attempt < 24; attempt++) {
    const bytes = crypto.randomBytes(5);
    let code = '';
    for (let i = 0; i < 5; i++) {
      code += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
    }
    if (!rooms.has(code)) return code;
  }
  return crypto.randomBytes(3).toString('hex').toUpperCase();
}

function sanitizeName(raw: unknown): string {
  if (typeof raw !== 'string') return 'Operátor';
  const cleaned = raw.replace(/[<>&"'`\x00-\x1f\x7f]/g, '').trim().slice(0, 18);
  return cleaned.length > 0 ? cleaned : 'Operátor';
}

function sanitizeRoomCode(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const code = raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  return ROOM_CODE_RE.test(code) ? code : null;
}

function sanitizeMapId(raw: unknown): MapId {
  return typeof raw === 'string' && ALLOWED_MAPS.has(raw as MapId) ? (raw as MapId) : 'unrecord';
}

function sanitizeWeapon(raw: unknown): WeaponId {
  if (typeof raw === 'string' && ALLOWED_WEAPONS.has(raw)) {
    return raw as WeaponId;
  }
  return null;
}

function clampFinite(raw: unknown, min: number, max: number, fallback = 0): number {
  const n = typeof raw === 'number' ? raw : Number.NaN;
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function sendJson(ws: WebSocket, payload: Record<string, unknown>): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcastRoom(room: CoopRoom, payload: Record<string, unknown>, excludeId?: string): void {
  const encoded = JSON.stringify(payload);
  for (const client of room.clients.values()) {
    if (excludeId && client.id === excludeId) continue;
    if (client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(encoded);
    }
  }
}

function removeClientFromRoom(client: ConnectedClient): void {
  const code = client.roomCode;
  if (!code) return;
  client.roomCode = null;
  const room = rooms.get(code);
  if (!room) return;
  room.clients.delete(client.id);
  if (room.clients.size === 0) {
    rooms.delete(code);
    return;
  }
  if (room.hostId === client.id) {
    const nextHost = room.clients.values().next().value;
    if (nextHost) room.hostId = nextHost.id;
  }
  broadcastRoom(room, {
    type: 'player:left',
    id: client.id,
    hostId: room.hostId,
  });
}

function serializeRoom(room: CoopRoom) {
  return {
    code: room.code,
    hostId: room.hostId,
    mapId: room.mapId,
    players: Array.from(room.clients.values()).map((c) => c.state),
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '16kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, rooms: rooms.size });
  });

  app.get('/api/coop/rooms/:code', (req, res) => {
    const code = sanitizeRoomCode(req.params.code);
    if (!code) {
      res.status(400).json({ exists: false, error: 'Érvénytelen szobakód' });
      return;
    }
    const room = rooms.get(code);
    if (!room) {
      res.json({ exists: false, playerCount: 0 });
      return;
    }
    res.json({
      exists: true,
      code: room.code,
      playerCount: room.clients.size,
      maxPlayers: MAX_PLAYERS_PER_ROOM,
      mapId: room.mapId,
    });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({
    server,
    path: '/ws',
    maxPayload: 16 * 1024,
  });

  const pingInterval = setInterval(() => {
    for (const room of rooms.values()) {
      for (const client of room.clients.values()) {
        if (!client.alive) {
          client.ws.terminate();
          removeClientFromRoom(client);
          continue;
        }
        client.alive = false;
        client.ws.ping();
      }
    }
  }, 25000);

  wss.on('close', () => {
    clearInterval(pingInterval);
  });

  wss.on('connection', (ws) => {
    const id = crypto.randomBytes(6).toString('hex');
    const client: ConnectedClient = {
      id,
      ws,
      roomCode: null,
      alive: true,
      lastMoveAt: 0,
      state: {
        id,
        name: 'Operátor',
        color: OPERATOR_COLORS[0],
        mapId: 'unrecord',
        x: 0,
        y: 1.68,
        z: 11.5,
        yaw: 0,
        pitch: 0,
        crouching: false,
        lean: 0,
        flashlightOn: false,
        weapon: 'makarov',
      },
    };

    ws.on('pong', () => {
      client.alive = true;
    });

    sendJson(ws, { type: 'welcome', id });

    ws.on('message', (rawBuf) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(rawBuf.toString('utf8')) as Record<string, unknown>;
      } catch {
        return;
      }
      if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') return;

      switch (msg.type) {
        case 'room:create': {
          removeClientFromRoom(client);
          const code = generateRoomCode();
          const mapId = sanitizeMapId(msg.mapId);
          client.state.name = sanitizeName(msg.name);
          client.state.mapId = mapId;
          client.state.color = OPERATOR_COLORS[0];
          const room: CoopRoom = {
            code,
            hostId: client.id,
            mapId,
            clients: new Map([[client.id, client]]),
            createdAt: Date.now(),
          };
          rooms.set(code, room);
          client.roomCode = code;
          sendJson(ws, { type: 'room:state', selfId: client.id, room: serializeRoom(room) });
          break;
        }

        case 'room:join': {
          const code = sanitizeRoomCode(msg.code);
          if (!code) {
            sendJson(ws, { type: 'error', message: 'Érvénytelen szobakód (4–6 betű/szám).' });
            return;
          }
          const room = rooms.get(code);
          if (!room) {
            sendJson(ws, { type: 'error', message: `Nem található szoba: ${code}` });
            return;
          }
          if (room.clients.size >= MAX_PLAYERS_PER_ROOM && !room.clients.has(client.id)) {
            sendJson(ws, { type: 'error', message: 'A szoba megtelt (max. 4 játékos).' });
            return;
          }
          removeClientFromRoom(client);
          client.state.name = sanitizeName(msg.name);
          client.state.mapId = room.mapId;
          client.state.color = OPERATOR_COLORS[room.clients.size % OPERATOR_COLORS.length];
          room.clients.set(client.id, client);
          client.roomCode = code;
          sendJson(ws, { type: 'room:state', selfId: client.id, room: serializeRoom(room) });
          broadcastRoom(room, { type: 'player:joined', player: client.state }, client.id);
          break;
        }

        case 'room:leave': {
          removeClientFromRoom(client);
          sendJson(ws, { type: 'room:left' });
          break;
        }

        case 'room:deploy': {
          if (!client.roomCode) return;
          const room = rooms.get(client.roomCode);
          if (!room) return;
          const mapId = sanitizeMapId(msg.mapId);
          room.mapId = mapId;
          for (const c of room.clients.values()) {
            c.state.mapId = mapId;
          }
          broadcastRoom(room, { type: 'room:deploy', mapId, byId: client.id }, client.id);
          break;
        }

        case 'player:move': {
          if (!client.roomCode) return;
          const now = Date.now();
          if (now - client.lastMoveAt < 30) return;
          client.lastMoveAt = now;
          const room = rooms.get(client.roomCode);
          if (!room) return;
          client.state.mapId = sanitizeMapId(msg.mapId);
          client.state.x = clampFinite(msg.x, -250, 250, client.state.x);
          client.state.y = clampFinite(msg.y, -20, 80, client.state.y);
          client.state.z = clampFinite(msg.z, -250, 250, client.state.z);
          client.state.yaw = clampFinite(msg.yaw, -100, 100, client.state.yaw);
          client.state.pitch = clampFinite(msg.pitch, -1.6, 1.6, client.state.pitch);
          client.state.crouching = Boolean(msg.crouching);
          client.state.lean = clampFinite(msg.lean, -1, 1, 0);
          client.state.flashlightOn = Boolean(msg.flashlightOn);
          client.state.weapon = sanitizeWeapon(msg.weapon);
          broadcastRoom(room, { type: 'player:moved', player: client.state }, client.id);
          break;
        }

        case 'player:shoot': {
          if (!client.roomCode) return;
          const room = rooms.get(client.roomCode);
          if (!room) return;
          broadcastRoom(
            room,
            {
              type: 'player:shot',
              id: client.id,
              mapId: client.state.mapId,
              weapon: sanitizeWeapon(msg.weapon),
              ox: clampFinite(msg.ox, -250, 250, client.state.x),
              oy: clampFinite(msg.oy, -20, 80, client.state.y),
              oz: clampFinite(msg.oz, -250, 250, client.state.z),
              dx: clampFinite(msg.dx, -1, 1, 0),
              dy: clampFinite(msg.dy, -1, 1, 0),
              dz: clampFinite(msg.dz, -1, 1, -1),
            },
            client.id,
          );
          break;
        }
      }
    });

    ws.on('close', () => {
      removeClientFromRoom(client);
    });

    ws.on('error', () => {
      removeClientFromRoom(client);
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    // Vite 8 injects /@vite/client and unconditionally attempts a WebSocket
    // connection on port 24678 even when hmr/ws are false in middlewareMode.
    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (!result) return next();
        const patched = result.code.replace(
          'transport.connect(createHMRHandler(handleMessage));',
          '/* HMR WebSocket disabled */',
        );
        res.type('application/javascript').send(patched);
      } catch (err) {
        next(err);
      }
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`PINCE-94 server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
