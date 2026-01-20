import chokidar, { FSWatcher } from 'chokidar';
import { EventEmitter } from 'events';

export interface FileChangeEvent {
  type: 'add' | 'change' | 'unlink';
  path: string;
}

export class FileWatcher extends EventEmitter {
  private watcher: FSWatcher | null = null;
  private watchedPaths: Set<string> = new Set();

  constructor() {
    super();
  }

  watch(paths: string | string[]): void {
    const pathsArray = Array.isArray(paths) ? paths : [paths];

    pathsArray.forEach(p => this.watchedPaths.add(p));

    if (this.watcher) {
      this.watcher.add(pathsArray);
      return;
    }

    this.watcher = chokidar.watch(pathsArray, {
      persistent: true,
      ignoreInitial: true,
      awaitWriteFinish: {
        stabilityThreshold: 100,
        pollInterval: 50
      }
    });

    this.watcher
      .on('add', (path) => this.emitChange('add', path))
      .on('change', (path) => this.emitChange('change', path))
      .on('unlink', (path) => this.emitChange('unlink', path))
      .on('error', (error) => this.emit('error', error));
  }

  private emitChange(type: FileChangeEvent['type'], path: string): void {
    this.emit('change', { type, path } as FileChangeEvent);
  }

  unwatch(paths: string | string[]): void {
    if (!this.watcher) return;

    const pathsArray = Array.isArray(paths) ? paths : [paths];
    pathsArray.forEach(p => this.watchedPaths.delete(p));

    this.watcher.unwatch(pathsArray);
  }

  async close(): Promise<void> {
    if (this.watcher) {
      await this.watcher.close();
      this.watcher = null;
      this.watchedPaths.clear();
    }
  }

  getWatchedPaths(): string[] {
    return Array.from(this.watchedPaths);
  }
}
