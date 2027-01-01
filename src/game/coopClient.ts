import { MapId, WeaponId } from './types';

export interface CoopPlayerState {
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
  weapon: WeaponId | null;
}

export interface CoopShotEvent {
  id: string;
  mapId: MapId;
  weapon: WeaponId | null;
  ox: number;
  oy: number;
  oz: number;
  dx: number;
  dy: number;
  dz: number;
}

export interface CoopRoomSnapshot {
  code: string;
  hostId: string;
  mapId: MapId;
  players: CoopPlayerState[];
}

export interface CoopClientCallbacks {
  onStatusChange: (status: 'disconnected' | 'connecting' | 'connected') => void;
  onRoomUpdate: (room: CoopRoomSnapshot | null, selfId: string | null) => void;
  onPlayerMoved: (player: CoopPlayerState) => void;
  onPlayerLeft: (id: string) => void;
  onPlayerShot: (shot: CoopShotEvent) => void;
  onDeployMap: (mapId: MapId, byId: string) => void;
  onError: (message: string) => void;
}

export class CoopClient {
  private ws: WebSocket | null = null;
  private selfId: string | null = null;
  private room: CoopRoomSnapshot | null = null;
  private callbacks: CoopClientCallbacks;
  private intentionalClose = false;
  private reconnectTimer: number | null = null;
  private pendingAction: Record<string, unknown> | null = null;
  private lastSendAt = 0;

  constructor(callbacks: CoopClientCallbacks) {
    this.callbacks = callbacks;
  }

  public getRoom(): CoopRoomSnapshot | null {
    return this.room;
  }

  public getSelfId(): string | null {
    return this.selfId;
  }

  private ensureSocket(): void {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    this.intentionalClose = false;
    this.callbacks.onStatusChange('connecting');
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
    this.ws = ws;

    ws.onopen = () => {
      this.callbacks.onStatusChange('connected');
      if (this.pendingAction) {
        this.sendRaw(this.pendingAction);
        this.pendingAction = null;
      } else if (this.room) {
        this.sendRaw({ type: 'room:join', code: this.room.code, name: this.getSelfName() });
      }
    };

    ws.onmessage = (evt) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(evt.data)) as Record<string, unknown>;
      } catch {
        return;
      }
      if (!msg || typeof msg.type !== 'string') return;

      switch (msg.type) {
        case 'welcome':
          this.selfId = typeof msg.id === 'string' ? msg.id : null;
          break;
        case 'room:state': {
          this.selfId = typeof msg.selfId === 'string' ? msg.selfId : this.selfId;
          const room = msg.room as CoopRoomSnapshot | undefined;
          if (room) {
            this.room = room;
            this.callbacks.onRoomUpdate(room, this.selfId);
          }
          break;
        }
        case 'room:left':
          this.room = null;
          this.callbacks.onRoomUpdate(null, this.selfId);
          break;
        case 'player:joined': {
          const p = msg.player as CoopPlayerState | undefined;
          if (p && this.room) {
            if (!this.room.players.some((it) => it.id === p.id)) {
              this.room = { ...this.room, players: [...this.room.players, p] };
              this.callbacks.onRoomUpdate(this.room, this.selfId);
            }
            this.callbacks.onPlayerMoved(p);
          }
          break;
        }
        case 'player:moved': {
          const p = msg.player as CoopPlayerState | undefined;
          if (p) {
            if (this.room) {
              const idx = this.room.players.findIndex((it) => it.id === p.id);
              if (idx >= 0) this.room.players[idx] = p;
              else this.room.players.push(p);
            }
            this.callbacks.onPlayerMoved(p);
          }
          break;
        }
        case 'player:left': {
          const id = typeof msg.id === 'string' ? msg.id : '';
          if (id) {
            if (this.room) {
              this.room = {
                ...this.room,
                hostId: typeof msg.hostId === 'string' ? msg.hostId : this.room.hostId,
                players: this.room.players.filter((it) => it.id !== id),
              };
              this.callbacks.onRoomUpdate(this.room, this.selfId);
            }
            this.callbacks.onPlayerLeft(id);
          }
          break;
        }
        case 'player:shot': {
          this.callbacks.onPlayerShot(msg as unknown as CoopShotEvent);
          break;
        }
        case 'room:deploy': {
          const mapId = msg.mapId as MapId;
          const byId = typeof msg.byId === 'string' ? msg.byId : '';
          if (this.room) {
            this.room = { ...this.room, mapId };
            this.callbacks.onRoomUpdate(this.room, this.selfId);
          }
          this.callbacks.onDeployMap(mapId, byId);
          break;
        }
        case 'error':
          if (typeof msg.message === 'string') {
            this.callbacks.onError(msg.message);
          }
          break;
      }
    };

    ws.onclose = () => {
      this.callbacks.onStatusChange('disconnected');
      if (!this.intentionalClose && this.room) {
        if (this.reconnectTimer) window.clearTimeout(this.reconnectTimer);
        this.reconnectTimer = window.setTimeout(() => this.ensureSocket(), 2000);
      }
    };

    ws.onerror = () => {
      // Close handler will manage state and optional reconnect
    };
  }

  private getSelfName(): string {
    const me = this.room?.players.find((p) => p.id === this.selfId);
    return me?.name ?? 'Operátor';
  }

  private sendRaw(payload: Record<string, unknown>): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    }
  }

  public createRoom(name: string, mapId: MapId = 'unrecord'): void {
    const action = { type: 'room:create', name, mapId };
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.sendRaw(action);
    } else {
      this.pendingAction = action;
      this.ensureSocket();
    }
  }

  public joinRoom(code: string, name: string): void {
    const action = { type: 'room:join', code, name };
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.sendRaw(action);
    } else {
      this.pendingAction = action;
      this.ensureSocket();
    }
  }

  public leaveRoom(): void {
    this.sendRaw({ type: 'room:leave' });
    this.room = null;
    this.callbacks.onRoomUpdate(null, this.selfId);
  }

  public deployMap(mapId: MapId): void {
    if (!this.room) return;
    this.sendRaw({ type: 'room:deploy', mapId });
  }

  public sendMove(state: {
    mapId: MapId;
    x: number;
    y: number;
    z: number;
    yaw: number;
    pitch: number;
    crouching: boolean;
    lean: number;
    flashlightOn: boolean;
    weapon: WeaponId | null;
  }): void {
    if (!this.room || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    const now = performance.now();
    if (now - this.lastSendAt < 45) return;
    this.lastSendAt = now;
    this.sendRaw({ type: 'player:move', ...state });
  }

  public sendShoot(shot: {
    weapon: WeaponId | null;
    ox: number;
    oy: number;
    oz: number;
    dx: number;
    dy: number;
    dz: number;
  }): void {
    if (!this.room || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.sendRaw({ type: 'player:shoot', ...shot });
  }

  public dispose(): void {
    this.intentionalClose = true;
    if (this.reconnectTimer) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }
}
