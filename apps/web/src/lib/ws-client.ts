import type { ClientMessage, ServerMessage } from '@footbras/shared';

export interface SavedSession {
  code: string;
  token: string;
  managerName: string;
  roomName?: string;
}

const STORAGE_KEY = 'footbras_session_v1';

export function loadSavedSession(): SavedSession | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedSession;
    if (parsed.code && parsed.token && parsed.managerName) return parsed;
    return null;
  } catch {
    return null;
  }
}

export function saveSession(session: SavedSession): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
}

export function clearSavedSession(): void {
  localStorage.removeItem(STORAGE_KEY);
}

export function getApiBaseUrl(): string {
  const configured = import.meta.env.VITE_API_URL as string | undefined;
  return configured ? configured.replace(/\/$/, '') : '';
}

export function getWsUrl(code: string, token: string): string {
  const apiBase = getApiBaseUrl();
  if (apiBase) {
    const wsBase = apiBase.replace(/^http/, 'ws');
    return `${wsBase}/ws?code=${encodeURIComponent(code)}&token=${encodeURIComponent(token)}`;
  }
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws?code=${encodeURIComponent(code)}&token=${encodeURIComponent(token)}`;
}

export class FootbrasWsClient {
  private ws: WebSocket | null = null;
  private reconnectTimer: number | null = null;
  private closedManually = false;
  private attempt = 0;

  constructor(
    private code: string,
    private token: string,
    private handlers: {
      onMessage: (msg: ServerMessage) => void;
      onStatusChange: (status: 'connecting' | 'connected' | 'disconnected') => void;
    },
  ) {}

  connect(): void {
    this.closedManually = false;
    this.handlers.onStatusChange('connecting');
    const url = getWsUrl(this.code, this.token);
    const ws = new WebSocket(url);
    this.ws = ws;

    ws.onopen = () => {
      this.attempt = 0;
      this.handlers.onStatusChange('connected');
    };

    ws.onmessage = (event) => {
      try {
        const parsed = JSON.parse(String(event.data)) as ServerMessage;
        this.handlers.onMessage(parsed);
      } catch {
        // Ignore malformed server payload
      }
    };

    ws.onclose = (ev) => {
      this.handlers.onStatusChange('disconnected');
      if (
        this.closedManually ||
        ev.code === 4001 ||
        ev.code === 4003 ||
        ev.code === 4004
      ) {
        return;
      }
      const delay = Math.min(8000, 1000 * Math.pow(1.5, this.attempt++));
      this.reconnectTimer = window.setTimeout(() => {
        this.connect();
      }, delay);
    };
  }

  send(msg: ClientMessage): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    }
  }

  close(): void {
    this.closedManually = true;
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.ws?.close();
    this.ws = null;
  }
}
