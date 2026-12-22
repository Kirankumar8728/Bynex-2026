// WebSocketManager.ts
import { DERIV_WS_URL } from '../constants';
import { MessageRouter } from './MessageRouter';

export class WebSocketManager {
  private static instance: WebSocketManager | null = null;
  private ws: WebSocket | null = null;
  private onConnectCallback: (() => void) | null = null;
  private onDisconnectCallback: ((error?: string) => void) | null = null;

  private constructor() {}

  public static getInstance(): WebSocketManager {
    if (!WebSocketManager.instance) {
      WebSocketManager.instance = new WebSocketManager();
    }
    return WebSocketManager.instance;
  }

  public registerCallbacks(onConnect: () => void, onDisconnect: (error?: string) => void) {
    this.onConnectCallback = onConnect;
    this.onDisconnectCallback = onDisconnect;
  }

  public connect(): void {
    if (this.ws) {
      const state = this.ws.readyState;
      if (state === WebSocket.OPEN) {
        if (this.onConnectCallback) this.onConnectCallback();
        return;
      }
      if (state === WebSocket.CONNECTING) {
        return;
      }
      this.disconnect();
    }

    console.log('[WebSocketManager] Establishing new WebSocket connection:', DERIV_WS_URL);
    let socket: WebSocket;
    try {
      socket = new WebSocket(DERIV_WS_URL);
      this.ws = socket;
    } catch (e: any) {
      console.warn('[WebSocketManager] Sync connection error:', e?.message || e);
      if (this.onDisconnectCallback) {
        this.onDisconnectCallback(e?.message || 'Failed to instantiate WebSocket');
      }
      return;
    }

    socket.onopen = () => {
      if (this.ws !== socket) return;
      console.log('[WebSocketManager] WebSocket opened successfully');
      if (this.onConnectCallback) {
        this.onConnectCallback();
      }
    };

    socket.onmessage = (event: MessageEvent) => {
      if (this.ws !== socket) return;
      MessageRouter.getInstance().routeMessage(event.data);
    };

    socket.onerror = () => {
      if (this.ws !== socket) return;
      // Browser WebSocket error events carry no details ({ isTrusted: true }); onclose provides the close code and triggers reconnect.
      console.warn(`[WebSocketManager] Transient socket error on ${DERIV_WS_URL} (state: ${socket.readyState}); awaiting close/reconnect.`);
      MessageRouter.getInstance().rejectAllPending('WebSocket connection interrupted');
    };

    socket.onclose = (event: CloseEvent) => {
      if (this.ws !== socket) return;
      console.log(`[WebSocketManager] WebSocket closed (code: ${event.code}, reason: ${event.reason || 'none'})`);
      this.ws = null;
      MessageRouter.getInstance().rejectAllPending(event.reason || `Socket closed (code: ${event.code})`);
      if (this.onDisconnectCallback) {
        this.onDisconnectCallback(event.reason || `Socket closed (code: ${event.code})`);
      }
    };
  }

  public disconnect(): void {
    const socket = this.ws;
    if (!socket) return;
    this.ws = null;
    console.log('[WebSocketManager] Explicit disconnect requested');
    // Clear handlers to avoid event triggers during deliberate teardown
    socket.onopen = null;
    socket.onmessage = null;
    socket.onerror = null;
    socket.onclose = null;
    try {
      if (socket.readyState === WebSocket.OPEN) {
        socket.close(1000, 'Client disconnect');
      } else if (socket.readyState === WebSocket.CONNECTING) {
        // Defer close until handshake finishes to prevent aborted-connection errors in StrictMode / fast teardown
        socket.onopen = () => {
          try {
            socket.close(1000, 'Client disconnect');
          } catch {
            // ignore
          }
        };
      }
    } catch (e) {
      console.warn('[WebSocketManager] Error closing WebSocket:', e);
    }
  }

  public send(data: any): boolean {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      console.warn('[WebSocketManager] Attempted to send on non-open WebSocket. State is:', this.ws ? this.ws.readyState : 'NULL');
      return false;
    }
    try {
      this.ws.send(typeof data === 'string' ? data : JSON.stringify(data));
      return true;
    } catch (e) {
      console.error('[WebSocketManager] Send error:', e);
      return false;
    }
  }

  public isConnected(): boolean {
    return this.ws !== null && this.ws.readyState === WebSocket.OPEN;
  }

  public isConnecting(): boolean {
    return this.ws !== null && this.ws.readyState === WebSocket.CONNECTING;
  }
}
