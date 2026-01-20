#!/usr/bin/env node

import { readFile, writeFile, stat } from 'fs/promises';
import { resolve } from 'path';
import { WebSocket } from 'ws';
import { EditorWebSocketServer, ClientMessage } from './websocket.js';
import { FileWatcher, FileChangeEvent } from './watcher.js';
import { parseHTML, ParsedDocument } from './parser.js';
import { StaticServer } from './static-server.js';

interface ServerConfig {
  wsPort: number;
  httpPort: number;
  rootDir: string;
}

interface FileState {
  path: string;
  content: string;
  document: ParsedDocument | null;
  lastModified: number;
}

// Inline bridge script for development
// In production, this would be built from packages/bridge
const BRIDGE_SCRIPT = `
(function() {
  'use strict';

  // Element path system
  function getElementPath(element) {
    const path = [];
    let current = element;
    while (current && current !== document.body && current.parentElement) {
      const parent = current.parentElement;
      const children = Array.from(parent.children);
      const index = children.indexOf(current);
      path.unshift(index);
      current = parent;
    }
    return path;
  }

  function getElementByPath(path) {
    let current = document.body;
    for (const index of path) {
      const children = Array.from(current.children);
      if (index >= children.length) return null;
      current = children[index];
    }
    return current;
  }

  function getElementInfo(element) {
    const rect = element.getBoundingClientRect();
    const textNode = element.childNodes.length === 1 &&
                     element.firstChild?.nodeType === Node.TEXT_NODE
                     ? element.textContent : null;
    return {
      path: getElementPath(element),
      tagName: element.tagName.toLowerCase(),
      id: element.id || '',
      className: element.className || '',
      rect: { top: rect.top, left: rect.left, width: rect.width, height: rect.height },
      hasChildren: element.children.length > 0,
      textContent: textNode
    };
  }

  function getElementStyles(element) {
    const computed = window.getComputedStyle(element);
    return {
      width: element.style.width || 'auto',
      height: element.style.height || 'auto',
      marginTop: element.style.marginTop || computed.marginTop,
      marginRight: element.style.marginRight || computed.marginRight,
      marginBottom: element.style.marginBottom || computed.marginBottom,
      marginLeft: element.style.marginLeft || computed.marginLeft,
      paddingTop: element.style.paddingTop || computed.paddingTop,
      paddingRight: element.style.paddingRight || computed.paddingRight,
      paddingBottom: element.style.paddingBottom || computed.paddingBottom,
      paddingLeft: element.style.paddingLeft || computed.paddingLeft,
      display: element.style.display || computed.display,
      position: element.style.position || computed.position,
      backgroundColor: computed.backgroundColor,
      color: computed.color,
      opacity: element.style.opacity || computed.opacity,
      fontSize: element.style.fontSize || computed.fontSize,
      fontWeight: element.style.fontWeight || computed.fontWeight,
      textAlign: element.style.textAlign || computed.textAlign,
      borderWidth: element.style.borderWidth || computed.borderWidth,
      borderStyle: element.style.borderStyle || computed.borderStyle,
      borderColor: computed.borderColor,
      borderRadius: element.style.borderRadius || computed.borderRadius
    };
  }

  function buildDOMTree(root) {
    root = root || document.body;
    function buildNode(element, parentPath, index) {
      const path = parentPath.length === 0 && index === -1 ? [] : [...parentPath, index];
      const children = [];
      Array.from(element.children).forEach((child, i) => {
        if (!isOverlayElement(child)) {
          children.push(buildNode(child, path.length === 0 ? [] : path, path.length === 0 ? i : i));
        }
      });
      // Fix: for body, path should be [], for its children path should be [0], [1], etc.
      return {
        path: path.length === 0 && index === -1 ? [] : (parentPath.length === 0 ? [index] : path),
        tagName: element.tagName.toLowerCase(),
        id: element.id || '',
        className: element.className || '',
        children: children
      };
    }

    // Build tree for body's children
    const children = [];
    Array.from(root.children).forEach((child, i) => {
      if (!isOverlayElement(child)) {
        children.push(buildNode(child, [], i));
      }
    });

    return {
      path: [],
      tagName: root.tagName.toLowerCase(),
      id: root.id || '',
      className: root.className || '',
      children: children
    };
  }

  function isOverlayElement(element) {
    return element.id && element.id.startsWith('__wde_');
  }

  function setElementStyle(element, property, value) {
    const camelProperty = property.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
    element.style[camelProperty] = value;
  }

  // Create overlays
  let highlightOverlay = null;

  function createOverlays() {
    highlightOverlay = document.createElement('div');
    highlightOverlay.id = '__wde_highlight__';
    highlightOverlay.style.cssText =
      'position: fixed; pointer-events: none; border: 2px solid #0d99ff; ' +
      'background: rgba(13, 153, 255, 0.1); z-index: 999998; display: none;';
    document.body.appendChild(highlightOverlay);
  }

  function showHighlight(element) {
    if (!highlightOverlay) return;
    const rect = element.getBoundingClientRect();
    highlightOverlay.style.top = rect.top + 'px';
    highlightOverlay.style.left = rect.left + 'px';
    highlightOverlay.style.width = rect.width + 'px';
    highlightOverlay.style.height = rect.height + 'px';
    highlightOverlay.style.display = 'block';
  }

  function hideHighlight() {
    if (highlightOverlay) highlightOverlay.style.display = 'none';
  }

  // Message handling
  function sendToParent(message) {
    window.parent.postMessage(message, '*');
  }

  function handleMessage(event) {
    const message = event.data;
    if (!message || !message.type) return;

    const { type, id, payload } = message;

    try {
      switch (type) {
        case 'getElements':
          sendToParent({ type: 'domTree', id, payload: { tree: buildDOMTree() } });
          break;

        case 'getDocument':
          sendToParent({ type: 'documentSerialized', id, payload: { html: '<!DOCTYPE html>\\n' + document.documentElement.outerHTML } });
          break;

        case 'selectElement':
          const selectEl = getElementByPath(payload.path);
          if (selectEl) {
            showHighlight(selectEl);
            sendToParent({ type: 'elementSelected', id, payload: { info: getElementInfo(selectEl), styles: getElementStyles(selectEl) } });
          }
          break;

        case 'highlightElement':
          if (!payload.path) { hideHighlight(); }
          else {
            const hlEl = getElementByPath(payload.path);
            if (hlEl) showHighlight(hlEl);
          }
          break;

        case 'setStyle':
          const styleEl = getElementByPath(payload.path);
          if (styleEl) {
            setElementStyle(styleEl, payload.property, payload.value);
            sendToParent({ type: 'success', id });
            sendToParent({ type: 'documentChanged' });
          }
          break;

        case 'setAttribute':
          const attrEl = getElementByPath(payload.path);
          if (attrEl) {
            if (payload.value === null || payload.value === '') attrEl.removeAttribute(payload.attribute);
            else attrEl.setAttribute(payload.attribute, payload.value);
            sendToParent({ type: 'success', id });
            sendToParent({ type: 'documentChanged' });
          }
          break;

        case 'setTextContent':
          const textEl = getElementByPath(payload.path);
          if (textEl) {
            textEl.textContent = payload.text;
            sendToParent({ type: 'success', id });
            sendToParent({ type: 'documentChanged' });
          }
          break;

        case 'createElement':
          const parent = getElementByPath(payload.parentPath);
          if (parent) {
            const newEl = document.createElement(payload.tagName);
            if (payload.attributes) {
              for (const [name, value] of Object.entries(payload.attributes)) {
                newEl.setAttribute(name, value);
              }
            }
            if (payload.textContent) newEl.textContent = payload.textContent;
            if (payload.styles) {
              for (const [prop, val] of Object.entries(payload.styles)) {
                setElementStyle(newEl, prop, val);
              }
            }
            if (payload.beforeIndex != null && payload.beforeIndex < parent.children.length) {
              parent.insertBefore(newEl, parent.children[payload.beforeIndex]);
            } else {
              parent.appendChild(newEl);
            }
            sendToParent({ type: 'elementCreated', id, payload: { info: getElementInfo(newEl) } });
            sendToParent({ type: 'documentChanged' });
          }
          break;

        case 'deleteElement':
          const delEl = getElementByPath(payload.path);
          if (delEl) {
            delEl.remove();
            sendToParent({ type: 'success', id });
            sendToParent({ type: 'documentChanged' });
          }
          break;

        case 'duplicateElement':
          const dupEl = getElementByPath(payload.path);
          if (dupEl) {
            const clone = dupEl.cloneNode(true);
            dupEl.after(clone);
            sendToParent({ type: 'elementDuplicated', id, payload: { info: getElementInfo(clone) } });
            sendToParent({ type: 'documentChanged' });
          }
          break;

        case 'wrapElement':
          const wrapEl = getElementByPath(payload.path);
          if (wrapEl) {
            const wrapper = document.createElement(payload.wrapperTagName);
            wrapEl.before(wrapper);
            wrapper.appendChild(wrapEl);
            sendToParent({ type: 'elementWrapped', id, payload: { info: getElementInfo(wrapper) } });
            sendToParent({ type: 'documentChanged' });
          }
          break;

        case 'unwrapElement':
          const unwrapEl = getElementByPath(payload.path);
          if (unwrapEl && unwrapEl.parentElement) {
            while (unwrapEl.firstChild) {
              unwrapEl.before(unwrapEl.firstChild);
            }
            unwrapEl.remove();
            sendToParent({ type: 'success', id });
            sendToParent({ type: 'documentChanged' });
          }
          break;

        case 'moveElement':
          const moveEl = getElementByPath(payload.path);
          const newParent = getElementByPath(payload.newParentPath);
          if (moveEl && newParent) {
            if (payload.beforeIndex != null && payload.beforeIndex < newParent.children.length) {
              newParent.insertBefore(moveEl, newParent.children[payload.beforeIndex]);
            } else {
              newParent.appendChild(moveEl);
            }
            sendToParent({ type: 'success', id });
            sendToParent({ type: 'documentChanged' });
          }
          break;

        case 'ping':
          sendToParent({ type: 'pong', id });
          break;
      }
    } catch (error) {
      sendToParent({ type: 'error', id, payload: { message: error.message } });
    }
  }

  // Initialize
  function init() {
    createOverlays();

    window.addEventListener('message', handleMessage);

    // Click handler
    document.addEventListener('click', function(e) {
      if (isOverlayElement(e.target)) return;
      e.preventDefault();
      e.stopPropagation();
      sendToParent({
        type: 'elementClick',
        payload: {
          info: getElementInfo(e.target),
          styles: getElementStyles(e.target),
          shiftKey: e.shiftKey
        }
      });
    }, true);

    // Hover handler
    document.addEventListener('mousemove', function(e) {
      if (isOverlayElement(e.target)) return;
      const rect = e.target.getBoundingClientRect();
      sendToParent({
        type: 'elementHover',
        payload: {
          path: getElementPath(e.target),
          rect: { top: rect.top, left: rect.left, width: rect.width, height: rect.height }
        }
      });
    });

    // Scroll handler - notify parent to update overlays
    window.addEventListener('scroll', function() {
      sendToParent({ type: 'scroll' });
    }, true);

    // Resize handler
    window.addEventListener('resize', function() {
      sendToParent({ type: 'resize' });
    });

    // MutationObserver
    const observer = new MutationObserver(function() {
      sendToParent({ type: 'domTree', payload: { tree: buildDOMTree() } });
    });
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, characterData: true });

    // Notify parent bridge is ready
    sendToParent({ type: 'bridgeReady' });

    // Send initial DOM tree
    setTimeout(function() {
      sendToParent({ type: 'domTree', payload: { tree: buildDOMTree() } });
    }, 100);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
`;

class WebDomEditorServer {
  private config: ServerConfig;
  private wsServer: EditorWebSocketServer;
  private staticServer: StaticServer;
  private watcher: FileWatcher;
  private files: Map<string, FileState> = new Map();
  private ignoreNextChange: Set<string> = new Set();

  constructor(config: Partial<ServerConfig> = {}) {
    this.config = {
      wsPort: config.wsPort || 6666,
      httpPort: config.httpPort || 3000,
      rootDir: config.rootDir || process.cwd()
    };

    this.wsServer = new EditorWebSocketServer(this.config.wsPort);
    this.staticServer = new StaticServer({
      port: this.config.httpPort,
      rootDir: this.config.rootDir,
      bridgeScript: BRIDGE_SCRIPT
    });
    this.watcher = new FileWatcher();

    this.setupEventHandlers();
  }

  private setupEventHandlers(): void {
    // Handle client messages
    this.wsServer.on('message', (message: ClientMessage, ws: WebSocket) => {
      this.handleMessage(message, ws);
    });

    // Handle file changes
    this.watcher.on('change', (event: FileChangeEvent) => {
      this.handleFileChange(event);
    });

    // Handle errors
    this.watcher.on('error', (error: Error) => {
      console.error('[WebDomEditor Server] Watcher error:', error);
    });
  }

  private async handleMessage(message: ClientMessage, ws: WebSocket): Promise<void> {
    console.log(`[WebDomEditor Server] Received: ${message.type}`);

    switch (message.type) {
      case 'load':
        await this.handleLoad(message.payload as { path: string }, ws);
        break;
      case 'save':
        await this.handleSave(message.payload as { path: string; content: string }, ws);
        break;
      case 'getConfig':
        this.wsServer.send(ws, {
          type: 'config',
          payload: {
            httpPort: this.config.httpPort,
            wsPort: this.config.wsPort,
            rootDir: this.config.rootDir
          }
        });
        break;
      default:
        console.warn(`[WebDomEditor Server] Unknown message type: ${message.type}`);
    }
  }

  private async handleLoad(payload: { path: string }, ws: WebSocket): Promise<void> {
    try {
      const filePath = this.resolvePath(payload.path);

      // Check if file exists
      await stat(filePath);

      // Read file content
      const content = await readFile(filePath, 'utf-8');

      // Parse HTML
      const document = parseHTML(content);

      // Store file state
      const fileState: FileState = {
        path: filePath,
        content,
        document,
        lastModified: Date.now()
      };
      this.files.set(filePath, fileState);

      // Start watching the file
      this.watcher.watch(filePath);

      // Send success response
      this.wsServer.send(ws, {
        type: 'file-loaded',
        payload: {
          path: filePath,
          content
        }
      });

      console.log(`[WebDomEditor Server] Loaded: ${filePath}`);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      this.wsServer.send(ws, {
        type: 'load-error',
        payload: { error: errorMessage }
      });
      console.error(`[WebDomEditor Server] Load error: ${errorMessage}`);
    }
  }

  private async handleSave(payload: { path: string; content: string }, ws: WebSocket): Promise<void> {
    try {
      const filePath = payload.path ? this.resolvePath(payload.path) : null;

      if (!filePath) {
        throw new Error('No file path specified');
      }

      // Mark that we should ignore the next file change event
      this.ignoreNextChange.add(filePath);

      // Write content to file
      await writeFile(filePath, payload.content, 'utf-8');

      // Update file state
      const document = parseHTML(payload.content);
      this.files.set(filePath, {
        path: filePath,
        content: payload.content,
        document,
        lastModified: Date.now()
      });

      // Send success response
      this.wsServer.send(ws, {
        type: 'save-success',
        payload: { path: filePath }
      });

      console.log(`[WebDomEditor Server] Saved: ${filePath}`);

      // Clear ignore flag after a short delay
      setTimeout(() => {
        this.ignoreNextChange.delete(filePath);
      }, 500);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      this.wsServer.send(ws, {
        type: 'save-error',
        payload: { error: errorMessage }
      });
      console.error(`[WebDomEditor Server] Save error: ${errorMessage}`);
    }
  }

  private async handleFileChange(event: FileChangeEvent): Promise<void> {
    const filePath = event.path;

    // Ignore if we triggered this change
    if (this.ignoreNextChange.has(filePath)) {
      return;
    }

    console.log(`[WebDomEditor Server] File changed externally: ${filePath}`);

    // Read new content
    try {
      const content = await readFile(filePath, 'utf-8');
      const document = parseHTML(content);

      // Update state
      this.files.set(filePath, {
        path: filePath,
        content,
        document,
        lastModified: Date.now()
      });

      // Notify all clients
      this.wsServer.broadcast({
        type: 'file-changed',
        payload: {
          path: filePath,
          content
        }
      });
    } catch (error) {
      console.error(`[WebDomEditor Server] Error reading changed file:`, error);
    }
  }

  private resolvePath(filePath: string): string {
    if (filePath.startsWith('/')) {
      return filePath;
    }
    return resolve(this.config.rootDir, filePath);
  }

  async start(): Promise<void> {
    await this.staticServer.start();
    await this.wsServer.start();
    console.log(`[WebDomEditor Server] Server started`);
    console.log(`[WebDomEditor Server] HTTP server: http://localhost:${this.config.httpPort}`);
    console.log(`[WebDomEditor Server] WebSocket server: ws://localhost:${this.config.wsPort}`);
    console.log(`[WebDomEditor Server] Root directory: ${this.config.rootDir}`);
  }

  async stop(): Promise<void> {
    await this.watcher.close();
    await this.wsServer.stop();
    await this.staticServer.stop();
    console.log('[WebDomEditor Server] Server stopped');
  }
}

// CLI entry point
async function main(): Promise<void> {
  const args = process.argv.slice(2);

  let wsPort = 6666;
  let httpPort = 3000;
  let rootDir = process.cwd();

  // Parse command line arguments
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];

    if (arg === '-p' || arg === '--port') {
      httpPort = parseInt(args[++i], 10);
    } else if (arg === '-w' || arg === '--ws-port') {
      wsPort = parseInt(args[++i], 10);
    } else if (arg === '-d' || arg === '--dir') {
      rootDir = resolve(args[++i]);
    } else if (arg === '-h' || arg === '--help') {
      console.log(`
Web DOM Editor Server

Usage: web-dom-editor [options]

Options:
  -p, --port <port>      HTTP port for static file server (default: 3000)
  -w, --ws-port <port>   WebSocket port (default: 6666)
  -d, --dir <path>       Root directory for files (default: current directory)
  -h, --help             Show this help message

Example:
  web-dom-editor -p 3000 -w 6666 -d ./my-project

The server will:
- Serve static files from the root directory with bridge.js injected into HTML
- Run a WebSocket server for editor communication
- Watch files for external changes
`);
      process.exit(0);
    } else if (!arg.startsWith('-')) {
      rootDir = resolve(arg);
    }
  }

  const server = new WebDomEditorServer({ wsPort, httpPort, rootDir });

  // Handle shutdown signals
  process.on('SIGINT', async () => {
    console.log('\nShutting down...');
    await server.stop();
    process.exit(0);
  });

  process.on('SIGTERM', async () => {
    await server.stop();
    process.exit(0);
  });

  await server.start();
}

main().catch((error) => {
  console.error('Failed to start server:', error);
  process.exit(1);
});

export { WebDomEditorServer };
