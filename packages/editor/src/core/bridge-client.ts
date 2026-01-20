// Bridge client for communicating with iframe via postMessage

export type ElementPath = number[];

export interface ElementRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

export interface ElementInfo {
  path: ElementPath;
  tagName: string;
  id: string;
  className: string;
  rect: ElementRect;
  hasChildren: boolean;
  textContent: string | null;
}

export interface DOMTreeNode {
  path: ElementPath;
  tagName: string;
  id: string;
  className: string;
  children: DOMTreeNode[];
}

export interface ComputedStyles {
  width: string;
  height: string;
  marginTop: string;
  marginRight: string;
  marginBottom: string;
  marginLeft: string;
  paddingTop: string;
  paddingRight: string;
  paddingBottom: string;
  paddingLeft: string;
  display: string;
  position: string;
  backgroundColor: string;
  color: string;
  opacity: string;
  fontSize: string;
  fontWeight: string;
  textAlign: string;
  borderWidth: string;
  borderStyle: string;
  borderColor: string;
  borderRadius: string;
}

export type BridgeMessageHandler = (message: IframeMessage) => void;

export interface IframeMessage {
  type: string;
  id?: string;
  payload?: unknown;
}

export interface ElementClickPayload {
  info: ElementInfo;
  styles: ComputedStyles;
  shiftKey: boolean;
}

export interface ElementHoverPayload {
  path: ElementPath;
  rect: ElementRect;
}

export interface DOMTreePayload {
  tree: DOMTreeNode;
}

export interface ElementSelectedPayload {
  info: ElementInfo;
  styles: ComputedStyles;
}

export interface DocumentSerializedPayload {
  html: string;
}

let messageIdCounter = 0;

function generateMessageId(): string {
  return `msg_${Date.now()}_${++messageIdCounter}`;
}

export class BridgeClient {
  private iframe: HTMLIFrameElement | null = null;
  private handlers: Set<BridgeMessageHandler> = new Set();
  private pendingRequests: Map<string, {
    resolve: (payload: unknown) => void;
    reject: (error: Error) => void;
  }> = new Map();
  private bridgeReady = false;
  private readyPromise: Promise<void>;
  private readyResolve: (() => void) | null = null;

  constructor() {
    this.readyPromise = new Promise((resolve) => {
      this.readyResolve = resolve;
    });

    // Listen for messages from iframe
    window.addEventListener('message', (event) => {
      this.handleMessage(event.data as IframeMessage);
    });
  }

  setIframe(iframe: HTMLIFrameElement): void {
    this.iframe = iframe;
    this.bridgeReady = false;
    this.readyPromise = new Promise((resolve) => {
      this.readyResolve = resolve;
    });
  }

  private handleMessage(message: IframeMessage): void {
    if (!message || !message.type) return;

    // Handle bridge ready
    if (message.type === 'bridgeReady') {
      this.bridgeReady = true;
      if (this.readyResolve) {
        this.readyResolve();
        this.readyResolve = null;
      }
    }

    // Handle response to pending request
    if (message.id && this.pendingRequests.has(message.id)) {
      const request = this.pendingRequests.get(message.id)!;
      this.pendingRequests.delete(message.id);

      if (message.type === 'error') {
        request.reject(new Error((message.payload as { message: string })?.message || 'Unknown error'));
      } else {
        request.resolve(message.payload);
      }
    }

    // Notify all handlers
    this.handlers.forEach(handler => handler(message));
  }

  onMessage(handler: BridgeMessageHandler): () => void {
    this.handlers.add(handler);
    return () => this.handlers.delete(handler);
  }

  async waitForReady(): Promise<void> {
    return this.readyPromise;
  }

  isReady(): boolean {
    return this.bridgeReady;
  }

  private sendToIframe(message: { type: string; id?: string; payload?: unknown }): void {
    if (!this.iframe?.contentWindow) {
      console.warn('[BridgeClient] No iframe to send message to');
      return;
    }
    this.iframe.contentWindow.postMessage(message, '*');
  }

  private async sendRequest<T>(type: string, payload?: unknown): Promise<T> {
    const id = generateMessageId();

    return new Promise((resolve, reject) => {
      this.pendingRequests.set(id, { resolve: resolve as (p: unknown) => void, reject });

      // Timeout after 10 seconds
      setTimeout(() => {
        if (this.pendingRequests.has(id)) {
          this.pendingRequests.delete(id);
          reject(new Error(`Request ${type} timed out`));
        }
      }, 10000);

      this.sendToIframe({ type, id, payload });
    });
  }

  // API Methods

  async getElements(): Promise<DOMTreeNode> {
    const result = await this.sendRequest<DOMTreePayload>('getElements');
    return result.tree;
  }

  async getDocument(): Promise<string> {
    const result = await this.sendRequest<DocumentSerializedPayload>('getDocument');
    return result.html;
  }

  async selectElement(path: ElementPath): Promise<{ info: ElementInfo; styles: ComputedStyles }> {
    return this.sendRequest<ElementSelectedPayload>('selectElement', { path });
  }

  highlightElement(path: ElementPath | null): void {
    this.sendToIframe({ type: 'highlightElement', payload: { path } });
  }

  async setStyle(path: ElementPath, property: string, value: string): Promise<void> {
    await this.sendRequest('setStyle', { path, property, value });
  }

  async setAttribute(path: ElementPath, attribute: string, value: string | null): Promise<void> {
    await this.sendRequest('setAttribute', { path, attribute, value });
  }

  async setTextContent(path: ElementPath, text: string): Promise<void> {
    await this.sendRequest('setTextContent', { path, text });
  }

  async createElement(
    parentPath: ElementPath,
    tagName: string,
    options?: {
      beforeIndex?: number;
      attributes?: Record<string, string>;
      textContent?: string;
      styles?: Record<string, string>;
    }
  ): Promise<ElementInfo> {
    const result = await this.sendRequest<{ info: ElementInfo }>('createElement', {
      parentPath,
      tagName,
      ...options
    });
    return result.info;
  }

  async deleteElement(path: ElementPath): Promise<void> {
    await this.sendRequest('deleteElement', { path });
  }

  async duplicateElement(path: ElementPath): Promise<ElementInfo> {
    const result = await this.sendRequest<{ info: ElementInfo }>('duplicateElement', { path });
    return result.info;
  }

  async wrapElement(path: ElementPath, wrapperTagName: string): Promise<ElementInfo> {
    const result = await this.sendRequest<{ info: ElementInfo }>('wrapElement', { path, wrapperTagName });
    return result.info;
  }

  async unwrapElement(path: ElementPath): Promise<void> {
    await this.sendRequest('unwrapElement', { path });
  }

  async moveElement(path: ElementPath, newParentPath: ElementPath, beforeIndex?: number): Promise<void> {
    await this.sendRequest('moveElement', { path, newParentPath, beforeIndex });
  }

  async ping(): Promise<void> {
    await this.sendRequest('ping');
  }
}
