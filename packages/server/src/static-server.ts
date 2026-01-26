import express, { Express, Request, Response, NextFunction } from 'express';
import { readFile, stat } from 'fs/promises';
import { join, extname } from 'path';
import { Server } from 'http';

export interface StaticServerConfig {
  port: number;
  rootDir: string;
  bridgeScript: string;
}

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html',
  '.htm': 'text/html',
  '.css': 'text/css',
  '.js': 'application/javascript',
  '.mjs': 'application/javascript',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.eot': 'application/vnd.ms-fontobject',
  '.otf': 'font/otf',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain',
  '.xml': 'application/xml'
};

export class StaticServer {
  private app: Express;
  private server: Server | null = null;
  private config: StaticServerConfig;

  constructor(config: StaticServerConfig) {
    this.config = config;
    this.app = express();
    this.setupMiddleware();
  }

  private setupMiddleware(): void {
    // CORS headers for iframe communication
    this.app.use((_req: Request, res: Response, next: NextFunction) => {
      res.header('Access-Control-Allow-Origin', '*');
      res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.header('Access-Control-Allow-Headers', 'Content-Type');
      next();
    });

    // Serve bridge.js
    this.app.get('/__bridge__.js', (_req: Request, res: Response) => {
      res.type('application/javascript');
      res.send(this.config.bridgeScript);
    });

    // Serve all other files with HTML injection
    this.app.get('*', async (req: Request, res: Response) => {
      try {
        await this.serveFile(req, res);
      } catch (error) {
        const err = error as NodeJS.ErrnoException;
        if (err.code === 'ENOENT') {
          res.status(404).send('File not found');
        } else {
          console.error('[StaticServer] Error serving file:', error);
          res.status(500).send('Internal server error');
        }
      }
    });
  }

  private async serveFile(req: Request, res: Response): Promise<void> {
    // Normalize path: remove leading slash to ensure it's relative to rootDir
    const normalizedPath = req.path.startsWith('/') ? req.path.slice(1) : req.path;
    let filePath = join(this.config.rootDir, normalizedPath);

    // Check if path is a directory and serve index.html
    try {
      const stats = await stat(filePath);
      if (stats.isDirectory()) {
        filePath = join(filePath, 'index.html');
      }
    } catch {
      // File doesn't exist, let it fail later
    }

    const ext = extname(filePath).toLowerCase();
    const mimeType = MIME_TYPES[ext] || 'application/octet-stream';

    const content = await readFile(filePath);

    // Inject bridge.js into HTML files
    if (ext === '.html' || ext === '.htm') {
      const html = content.toString('utf-8');
      const injectedHtml = this.injectBridge(html);
      res.type('text/html');
      res.send(injectedHtml);
    } else {
      res.type(mimeType);
      res.send(content);
    }
  }

  private injectBridge(html: string): string {
    const bridgeScript = `<script src="/__bridge__.js"></script>`;

    // Try to inject before </body>
    if (html.includes('</body>')) {
      return html.replace('</body>', `${bridgeScript}\n</body>`);
    }

    // Try to inject before </html>
    if (html.includes('</html>')) {
      return html.replace('</html>', `${bridgeScript}\n</html>`);
    }

    // Append to end as fallback
    return html + '\n' + bridgeScript;
  }

  async start(): Promise<void> {
    return new Promise((resolve, reject) => {
      try {
        this.server = this.app.listen(this.config.port, () => {
          console.log(`[StaticServer] Serving files from ${this.config.rootDir}`);
          console.log(`[StaticServer] Listening on http://localhost:${this.config.port}`);
          resolve();
        });

        this.server.on('error', (error: NodeJS.ErrnoException) => {
          if (error.code === 'EADDRINUSE') {
            reject(new Error(`Port ${this.config.port} is already in use`));
          } else {
            reject(error);
          }
        });
      } catch (error) {
        reject(error);
      }
    });
  }

  async stop(): Promise<void> {
    return new Promise((resolve) => {
      if (!this.server) {
        resolve();
        return;
      }

      this.server.close(() => {
        console.log('[StaticServer] Server stopped');
        this.server = null;
        resolve();
      });
    });
  }

  getPort(): number {
    return this.config.port;
  }

  getRootDir(): string {
    return this.config.rootDir;
  }
}
