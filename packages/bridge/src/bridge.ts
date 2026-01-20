import {
  ElementPath,
  ElementInfo,
  DOMTreeNode,
  ComputedStyles,
  getElementByPath,
  getElementInfo,
  getElementStyles,
  buildDOMTree,
  serializeDocument,
  setElementStyle,
  setElementAttribute,
  setTextContent,
  createElement,
  insertElement,
  removeElement,
  duplicateElement,
  wrapElement,
  unwrapElement,
  moveElement
} from './dom-utils.js';

// Message types from parent (editor) to iframe (bridge)
export interface ParentToIframeMessage {
  type: string;
  id?: string;
  payload?: unknown;
}

// Message types from iframe (bridge) to parent (editor)
export interface IframeToParentMessage {
  type: string;
  id?: string;
  payload?: unknown;
}

// Specific message payloads
export interface GetElementsPayload {
  // no payload needed
}

export interface SelectElementPayload {
  path: ElementPath;
}

export interface SetStylePayload {
  path: ElementPath;
  property: string;
  value: string;
}

export interface SetAttributePayload {
  path: ElementPath;
  attribute: string;
  value: string | null;
}

export interface SetTextContentPayload {
  path: ElementPath;
  text: string;
}

export interface CreateElementPayload {
  parentPath: ElementPath;
  tagName: string;
  beforeIndex?: number;
  attributes?: Record<string, string>;
  textContent?: string;
  styles?: Record<string, string>;
}

export interface DeleteElementPayload {
  path: ElementPath;
}

export interface DuplicateElementPayload {
  path: ElementPath;
}

export interface WrapElementPayload {
  path: ElementPath;
  wrapperTagName: string;
}

export interface UnwrapElementPayload {
  path: ElementPath;
}

export interface MoveElementPayload {
  path: ElementPath;
  newParentPath: ElementPath;
  beforeIndex?: number;
}

export interface HighlightElementPayload {
  path: ElementPath | null;
}

// Response payloads
export interface DOMTreePayload {
  tree: DOMTreeNode;
}

export interface ElementSelectedPayload {
  info: ElementInfo;
  styles: ComputedStyles;
}

export interface ElementHoverPayload {
  path: ElementPath;
  rect: { top: number; left: number; width: number; height: number };
}

export interface ElementClickPayload {
  info: ElementInfo;
  styles: ComputedStyles;
  shiftKey: boolean;
}

export interface DocumentSerializedPayload {
  html: string;
}

export interface ErrorPayload {
  message: string;
}

class Bridge {
  private parent: Window;
  private highlightOverlay: HTMLElement | null = null;
  private hoverOverlay: HTMLElement | null = null;
  private observer: MutationObserver | null = null;

  constructor() {
    this.parent = window.parent;
    this.init();
  }

  private init(): void {
    // Listen for messages from parent
    window.addEventListener('message', (event) => {
      this.handleMessage(event.data as ParentToIframeMessage);
    });

    // Listen for clicks on elements
    document.addEventListener('click', (e) => {
      const target = e.target as Element;
      if (this.isOverlayElement(target)) return;

      e.preventDefault();
      e.stopPropagation();

      const info = getElementInfo(target);
      const styles = getElementStyles(target);

      this.sendToParent({
        type: 'elementClick',
        payload: {
          info,
          styles,
          shiftKey: e.shiftKey
        } as ElementClickPayload
      });
    }, true);

    // Listen for hover
    document.addEventListener('mousemove', (e) => {
      const target = e.target as Element;
      if (this.isOverlayElement(target)) return;

      const rect = target.getBoundingClientRect();
      this.sendToParent({
        type: 'elementHover',
        payload: {
          path: [],
          rect: {
            top: rect.top,
            left: rect.left,
            width: rect.width,
            height: rect.height
          }
        } as ElementHoverPayload
      });
    });

    // Set up MutationObserver
    this.observer = new MutationObserver(() => {
      this.sendDOMTree();
    });

    this.observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      characterData: true
    });

    // Create overlay elements
    this.createOverlays();

    // Notify parent that bridge is ready
    this.sendToParent({ type: 'bridgeReady' });

    // Send initial DOM tree
    setTimeout(() => {
      this.sendDOMTree();
    }, 100);
  }

  private isOverlayElement(element: Element): boolean {
    return element === this.highlightOverlay ||
           element === this.hoverOverlay ||
           element.id?.startsWith('__wde_');
  }

  private createOverlays(): void {
    // Highlight overlay for selected elements
    this.highlightOverlay = document.createElement('div');
    this.highlightOverlay.id = '__wde_highlight__';
    this.highlightOverlay.style.cssText = `
      position: fixed;
      pointer-events: none;
      border: 2px solid #0d99ff;
      background: rgba(13, 153, 255, 0.1);
      z-index: 999998;
      display: none;
    `;
    document.body.appendChild(this.highlightOverlay);

    // Hover overlay
    this.hoverOverlay = document.createElement('div');
    this.hoverOverlay.id = '__wde_hover__';
    this.hoverOverlay.style.cssText = `
      position: fixed;
      pointer-events: none;
      border: 1px dashed #0d99ff;
      background: rgba(13, 153, 255, 0.05);
      z-index: 999997;
      display: none;
    `;
    document.body.appendChild(this.hoverOverlay);
  }

  private handleMessage(message: ParentToIframeMessage): void {
    const { type, id, payload } = message;

    try {
      switch (type) {
        case 'getElements':
          this.sendDOMTree(id);
          break;

        case 'getDocument':
          this.sendDocument(id);
          break;

        case 'selectElement':
          this.handleSelectElement(payload as SelectElementPayload, id);
          break;

        case 'highlightElement':
          this.handleHighlightElement(payload as HighlightElementPayload);
          break;

        case 'setStyle':
          this.handleSetStyle(payload as SetStylePayload, id);
          break;

        case 'setAttribute':
          this.handleSetAttribute(payload as SetAttributePayload, id);
          break;

        case 'setTextContent':
          this.handleSetTextContent(payload as SetTextContentPayload, id);
          break;

        case 'createElement':
          this.handleCreateElement(payload as CreateElementPayload, id);
          break;

        case 'deleteElement':
          this.handleDeleteElement(payload as DeleteElementPayload, id);
          break;

        case 'duplicateElement':
          this.handleDuplicateElement(payload as DuplicateElementPayload, id);
          break;

        case 'wrapElement':
          this.handleWrapElement(payload as WrapElementPayload, id);
          break;

        case 'unwrapElement':
          this.handleUnwrapElement(payload as UnwrapElementPayload, id);
          break;

        case 'moveElement':
          this.handleMoveElement(payload as MoveElementPayload, id);
          break;

        case 'ping':
          this.sendToParent({ type: 'pong', id });
          break;

        default:
          console.warn('[WDE Bridge] Unknown message type:', type);
      }
    } catch (error) {
      this.sendError(id, (error as Error).message);
    }
  }

  private sendDOMTree(id?: string): void {
    const tree = buildDOMTree();
    this.sendToParent({
      type: 'domTree',
      id,
      payload: { tree } as DOMTreePayload
    });
  }

  private sendDocument(id?: string): void {
    const html = serializeDocument();
    this.sendToParent({
      type: 'documentSerialized',
      id,
      payload: { html } as DocumentSerializedPayload
    });
  }

  private handleSelectElement(payload: SelectElementPayload, id?: string): void {
    const element = getElementByPath(payload.path);
    if (!element) {
      this.sendError(id, 'Element not found');
      return;
    }

    const info = getElementInfo(element);
    const styles = getElementStyles(element);

    // Update highlight
    this.showHighlight(element);

    this.sendToParent({
      type: 'elementSelected',
      id,
      payload: { info, styles } as ElementSelectedPayload
    });
  }

  private handleHighlightElement(payload: HighlightElementPayload): void {
    if (!payload.path) {
      this.hideHighlight();
      return;
    }

    const element = getElementByPath(payload.path);
    if (element) {
      this.showHighlight(element);
    }
  }

  private showHighlight(element: Element): void {
    if (!this.highlightOverlay) return;

    const rect = element.getBoundingClientRect();
    this.highlightOverlay.style.top = `${rect.top}px`;
    this.highlightOverlay.style.left = `${rect.left}px`;
    this.highlightOverlay.style.width = `${rect.width}px`;
    this.highlightOverlay.style.height = `${rect.height}px`;
    this.highlightOverlay.style.display = 'block';
  }

  private hideHighlight(): void {
    if (this.highlightOverlay) {
      this.highlightOverlay.style.display = 'none';
    }
  }

  private handleSetStyle(payload: SetStylePayload, id?: string): void {
    const element = getElementByPath(payload.path) as HTMLElement;
    if (!element) {
      this.sendError(id, 'Element not found');
      return;
    }

    setElementStyle(element, payload.property, payload.value);
    this.sendSuccess(id);
    this.notifyChange();
  }

  private handleSetAttribute(payload: SetAttributePayload, id?: string): void {
    const element = getElementByPath(payload.path);
    if (!element) {
      this.sendError(id, 'Element not found');
      return;
    }

    setElementAttribute(element, payload.attribute, payload.value);
    this.sendSuccess(id);
    this.notifyChange();
  }

  private handleSetTextContent(payload: SetTextContentPayload, id?: string): void {
    const element = getElementByPath(payload.path);
    if (!element) {
      this.sendError(id, 'Element not found');
      return;
    }

    setTextContent(element, payload.text);
    this.sendSuccess(id);
    this.notifyChange();
  }

  private handleCreateElement(payload: CreateElementPayload, id?: string): void {
    const parent = getElementByPath(payload.parentPath);
    if (!parent) {
      this.sendError(id, 'Parent element not found');
      return;
    }

    const element = createElement(payload.tagName);

    // Apply attributes
    if (payload.attributes) {
      for (const [name, value] of Object.entries(payload.attributes)) {
        element.setAttribute(name, value);
      }
    }

    // Apply text content
    if (payload.textContent) {
      element.textContent = payload.textContent;
    }

    // Apply styles
    if (payload.styles) {
      for (const [property, value] of Object.entries(payload.styles)) {
        setElementStyle(element as HTMLElement, property, value);
      }
    }

    insertElement(parent, element, payload.beforeIndex ?? null);

    const info = getElementInfo(element);
    this.sendToParent({
      type: 'elementCreated',
      id,
      payload: { info }
    });
    this.notifyChange();
  }

  private handleDeleteElement(payload: DeleteElementPayload, id?: string): void {
    const element = getElementByPath(payload.path);
    if (!element) {
      this.sendError(id, 'Element not found');
      return;
    }

    removeElement(element);
    this.sendSuccess(id);
    this.notifyChange();
  }

  private handleDuplicateElement(payload: DuplicateElementPayload, id?: string): void {
    const element = getElementByPath(payload.path);
    if (!element) {
      this.sendError(id, 'Element not found');
      return;
    }

    const clone = duplicateElement(element);
    const info = getElementInfo(clone);

    this.sendToParent({
      type: 'elementDuplicated',
      id,
      payload: { info }
    });
    this.notifyChange();
  }

  private handleWrapElement(payload: WrapElementPayload, id?: string): void {
    const element = getElementByPath(payload.path);
    if (!element) {
      this.sendError(id, 'Element not found');
      return;
    }

    const wrapper = wrapElement(element, payload.wrapperTagName);
    const info = getElementInfo(wrapper);

    this.sendToParent({
      type: 'elementWrapped',
      id,
      payload: { info }
    });
    this.notifyChange();
  }

  private handleUnwrapElement(payload: UnwrapElementPayload, id?: string): void {
    const element = getElementByPath(payload.path);
    if (!element) {
      this.sendError(id, 'Element not found');
      return;
    }

    unwrapElement(element);
    this.sendSuccess(id);
    this.notifyChange();
  }

  private handleMoveElement(payload: MoveElementPayload, id?: string): void {
    const element = getElementByPath(payload.path);
    if (!element) {
      this.sendError(id, 'Element not found');
      return;
    }

    const newParent = getElementByPath(payload.newParentPath);
    if (!newParent) {
      this.sendError(id, 'New parent element not found');
      return;
    }

    moveElement(element, newParent, payload.beforeIndex ?? null);
    this.sendSuccess(id);
    this.notifyChange();
  }

  private notifyChange(): void {
    this.sendToParent({
      type: 'documentChanged'
    });
  }

  private sendSuccess(id?: string): void {
    if (id) {
      this.sendToParent({ type: 'success', id });
    }
  }

  private sendError(id: string | undefined, message: string): void {
    this.sendToParent({
      type: 'error',
      id,
      payload: { message } as ErrorPayload
    });
  }

  private sendToParent(message: IframeToParentMessage): void {
    this.parent.postMessage(message, '*');
  }
}

// Initialize bridge when script loads
new Bridge();
