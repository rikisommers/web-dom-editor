export interface EditorMessage {
  type: string;
  payload: unknown;
}

export interface FileContent {
  path: string;
  content: string;
}

export type ConnectionHandler = (message: EditorMessage) => void;

export class Connection {
  private ws: WebSocket | null = null;
  private handlers: Set<ConnectionHandler> = new Set();
  private reconnectAttempts = 0;
  private maxReconnectAttempts = 5;
  private reconnectDelay = 1000;
  private url: string;

  constructor(url: string = 'ws://localhost:6666') {
    this.url = url;
  }

  connect(): Promise<void> {
    return new Promise((resolve, reject) => {
      try {
        this.ws = new WebSocket(this.url);

        this.ws.onopen = () => {
          console.log('[WebDomEditor] Connected to server');
          this.reconnectAttempts = 0;
          resolve();
        };

        this.ws.onmessage = (event) => {
          try {
            const message = JSON.parse(event.data) as EditorMessage;
            this.handlers.forEach(handler => handler(message));
          } catch (e) {
            console.error('[WebDomEditor] Failed to parse message:', e);
          }
        };

        this.ws.onclose = () => {
          console.log('[WebDomEditor] Disconnected from server');
          this.attemptReconnect();
        };

        this.ws.onerror = (error) => {
          console.error('[WebDomEditor] WebSocket error:', error);
          reject(error);
        };
      } catch (error) {
        reject(error);
      }
    });
  }

  private attemptReconnect(): void {
    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      console.error('[WebDomEditor] Max reconnection attempts reached');
      return;
    }

    this.reconnectAttempts++;
    const delay = this.reconnectDelay * Math.pow(2, this.reconnectAttempts - 1);

    console.log(`[WebDomEditor] Attempting to reconnect in ${delay}ms...`);
    setTimeout(() => {
      this.connect().catch(() => {
        // Reconnect will be attempted again on close
      });
    }, delay);
  }

  send(message: EditorMessage): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(message));
    } else {
      console.warn('[WebDomEditor] Cannot send message: not connected');
    }
  }

  onMessage(handler: ConnectionHandler): () => void {
    this.handlers.add(handler);
    return () => this.handlers.delete(handler);
  }

  disconnect(): void {
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }

  get isConnected(): boolean {
    return this.ws !== null && this.ws.readyState === WebSocket.OPEN;
  }
}
