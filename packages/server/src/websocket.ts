import { WebSocketServer, WebSocket } from 'ws';
import { EventEmitter } from 'events';

export interface ClientMessage {
  type: string;
  payload: unknown;
}

export interface ServerMessage {
  type: string;
  payload: unknown;
}

export class EditorWebSocketServer extends EventEmitter {
  private wss: WebSocketServer | null = null;
  private clients: Set<WebSocket> = new Set();
  private port: number;

  constructor(port: number = 6666) {
    super();
    this.port = port;
  }

  start(): Promise<void> {
    return new Promise((resolve, reject) => {
      try {
        this.wss = new WebSocketServer({ port: this.port });

        this.wss.on('listening', () => {
          console.log(`[WebDomEditor Server] WebSocket server listening on port ${this.port}`);
          resolve();
        });

        this.wss.on('connection', (ws) => {
          this.handleConnection(ws);
        });

        this.wss.on('error', (error) => {
          console.error('[WebDomEditor Server] WebSocket error:', error);
          this.emit('error', error);
          reject(error);
        });
      } catch (error) {
        reject(error);
      }
    });
  }

  private handleConnection(ws: WebSocket): void {
    console.log('[WebDomEditor Server] Client connected');
    this.clients.add(ws);
    this.emit('connection', ws);

    ws.on('message', (data) => {
      try {
        const message = JSON.parse(data.toString()) as ClientMessage;
        this.emit('message', message, ws);
      } catch (error) {
        console.error('[WebDomEditor Server] Failed to parse message:', error);
      }
    });

    ws.on('close', () => {
      console.log('[WebDomEditor Server] Client disconnected');
      this.clients.delete(ws);
      this.emit('disconnection', ws);
    });

    ws.on('error', (error) => {
      console.error('[WebDomEditor Server] Client error:', error);
    });
  }

  send(ws: WebSocket, message: ServerMessage): void {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(message));
    }
  }

  broadcast(message: ServerMessage): void {
    const data = JSON.stringify(message);
    this.clients.forEach((client) => {
      if (client.readyState === WebSocket.OPEN) {
        client.send(data);
      }
    });
  }

  getClientCount(): number {
    return this.clients.size;
  }

  async stop(): Promise<void> {
    return new Promise((resolve) => {
      if (!this.wss) {
        resolve();
        return;
      }

      // Close all client connections
      this.clients.forEach((client) => {
        client.close();
      });
      this.clients.clear();

      // Close the server
      this.wss.close(() => {
        console.log('[WebDomEditor Server] WebSocket server closed');
        this.wss = null;
        resolve();
      });
    });
  }
}
