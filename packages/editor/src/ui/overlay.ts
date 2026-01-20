import type { DropTarget } from '../core/drag-drop.js';

export type ResizeHandle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

export type ResizeStartHandler = (handle: ResizeHandle, element: Element) => void;
export type ResizeMoveHandler = (dx: number, dy: number) => void;
export type ResizeEndHandler = () => void;

export class OverlayManager {
  private container: HTMLElement;
  private selectionOverlays: Map<Element, HTMLElement> = new Map();
  private hoverOverlay: HTMLElement | null = null;
  private dropIndicator: HTMLElement | null = null;
  private resizing = false;
  private resizeHandle: ResizeHandle | null = null;
  private resizeElement: Element | null = null;
  private resizeStartX = 0;
  private resizeStartY = 0;

  private resizeStartHandlers: Set<ResizeStartHandler> = new Set();
  private resizeMoveHandlers: Set<ResizeMoveHandler> = new Set();
  private resizeEndHandlers: Set<ResizeEndHandler> = new Set();

  constructor() {
    this.container = document.createElement('div');
    this.container.id = 'wde-overlay-container';
    this.container.style.cssText = `
      position: fixed;
      top: 0;
      left: 0;
      width: 100%;
      height: 100%;
      pointer-events: none;
      z-index: 999998;
    `;
  }

  mount(): void {
    document.body.appendChild(this.container);
  }

  unmount(): void {
    this.container.remove();
  }

  getContainer(): HTMLElement {
    return this.container;
  }

  updateSelections(elements: Element[]): void {
    const currentElements = new Set(elements);

    // Remove overlays for deselected elements
    for (const [element, overlay] of this.selectionOverlays) {
      if (!currentElements.has(element)) {
        overlay.remove();
        this.selectionOverlays.delete(element);
      }
    }

    // Add/update overlays for selected elements
    for (const element of elements) {
      let overlay = this.selectionOverlays.get(element);
      if (!overlay) {
        overlay = this.createSelectionOverlay();
        this.selectionOverlays.set(element, overlay);
        this.container.appendChild(overlay);
      }
      this.positionOverlay(overlay, element);
    }
  }

  private createSelectionOverlay(): HTMLElement {
    const overlay = document.createElement('div');
    overlay.className = 'wde-selection-overlay';
    overlay.style.cssText = `
      position: fixed;
      border: 2px solid #0d99ff;
      background: rgba(13, 153, 255, 0.1);
      pointer-events: none;
      box-sizing: border-box;
    `;

    // Add resize handles
    const handles: ResizeHandle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
    handles.forEach(handle => {
      const handleEl = document.createElement('div');
      handleEl.className = `wde-resize-handle wde-resize-${handle}`;
      handleEl.dataset.handle = handle;
      handleEl.style.cssText = `
        position: absolute;
        width: 8px;
        height: 8px;
        background: #0d99ff;
        border: 1px solid white;
        pointer-events: auto;
        cursor: ${this.getResizeCursor(handle)};
      `;
      this.positionHandle(handleEl, handle);
      handleEl.addEventListener('mousedown', (e) => this.handleResizeStart(e, handle));
      overlay.appendChild(handleEl);
    });

    return overlay;
  }

  private positionHandle(handle: HTMLElement, position: ResizeHandle): void {
    const offset = '-5px';
    const center = 'calc(50% - 4px)';

    switch (position) {
      case 'nw':
        handle.style.top = offset;
        handle.style.left = offset;
        break;
      case 'n':
        handle.style.top = offset;
        handle.style.left = center;
        break;
      case 'ne':
        handle.style.top = offset;
        handle.style.right = offset;
        break;
      case 'e':
        handle.style.top = center;
        handle.style.right = offset;
        break;
      case 'se':
        handle.style.bottom = offset;
        handle.style.right = offset;
        break;
      case 's':
        handle.style.bottom = offset;
        handle.style.left = center;
        break;
      case 'sw':
        handle.style.bottom = offset;
        handle.style.left = offset;
        break;
      case 'w':
        handle.style.top = center;
        handle.style.left = offset;
        break;
    }
  }

  private getResizeCursor(handle: ResizeHandle): string {
    const cursors: Record<ResizeHandle, string> = {
      nw: 'nw-resize',
      n: 'n-resize',
      ne: 'ne-resize',
      e: 'e-resize',
      se: 'se-resize',
      s: 's-resize',
      sw: 'sw-resize',
      w: 'w-resize'
    };
    return cursors[handle];
  }

  private handleResizeStart(e: MouseEvent, handle: ResizeHandle): void {
    e.preventDefault();
    e.stopPropagation();

    const overlay = (e.target as HTMLElement).parentElement;
    if (!overlay) return;

    // Find the element this overlay belongs to
    for (const [element, ov] of this.selectionOverlays) {
      if (ov === overlay) {
        this.resizing = true;
        this.resizeHandle = handle;
        this.resizeElement = element;
        this.resizeStartX = e.clientX;
        this.resizeStartY = e.clientY;

        this.resizeStartHandlers.forEach(h => h(handle, element));

        document.addEventListener('mousemove', this.handleResizeMove);
        document.addEventListener('mouseup', this.handleResizeEnd);
        break;
      }
    }
  }

  private handleResizeMove = (e: MouseEvent): void => {
    if (!this.resizing) return;

    const dx = e.clientX - this.resizeStartX;
    const dy = e.clientY - this.resizeStartY;

    this.resizeMoveHandlers.forEach(h => h(dx, dy));
  };

  private handleResizeEnd = (): void => {
    this.resizing = false;
    this.resizeHandle = null;
    this.resizeElement = null;

    document.removeEventListener('mousemove', this.handleResizeMove);
    document.removeEventListener('mouseup', this.handleResizeEnd);

    this.resizeEndHandlers.forEach(h => h());
  };

  showHover(element: Element): void {
    if (!this.hoverOverlay) {
      this.hoverOverlay = document.createElement('div');
      this.hoverOverlay.className = 'wde-hover-overlay';
      this.hoverOverlay.style.cssText = `
        position: fixed;
        border: 1px dashed #0d99ff;
        background: rgba(13, 153, 255, 0.05);
        pointer-events: none;
        box-sizing: border-box;
      `;
      this.container.appendChild(this.hoverOverlay);
    }

    this.positionOverlay(this.hoverOverlay, element);
    this.hoverOverlay.style.display = 'block';
  }

  hideHover(): void {
    if (this.hoverOverlay) {
      this.hoverOverlay.style.display = 'none';
    }
  }

  showDropIndicator(target: DropTarget): void {
    if (!this.dropIndicator) {
      this.dropIndicator = document.createElement('div');
      this.dropIndicator.className = 'wde-drop-indicator';
      this.dropIndicator.style.cssText = `
        position: fixed;
        background: #0d99ff;
        pointer-events: none;
        z-index: 999999;
      `;
      this.container.appendChild(this.dropIndicator);
    }

    const rect = target.element.getBoundingClientRect();

    if (target.position === 'inside') {
      this.dropIndicator.style.cssText += `
        top: ${rect.top}px;
        left: ${rect.left}px;
        width: ${rect.width}px;
        height: ${rect.height}px;
        background: rgba(13, 153, 255, 0.2);
        border: 2px dashed #0d99ff;
      `;
    } else {
      const y = target.position === 'before' ? rect.top : rect.bottom;
      this.dropIndicator.style.cssText += `
        top: ${y - 2}px;
        left: ${rect.left}px;
        width: ${rect.width}px;
        height: 4px;
        background: #0d99ff;
        border: none;
      `;
    }

    this.dropIndicator.style.display = 'block';
  }

  hideDropIndicator(): void {
    if (this.dropIndicator) {
      this.dropIndicator.style.display = 'none';
    }
  }

  private positionOverlay(overlay: HTMLElement, element: Element): void {
    const rect = element.getBoundingClientRect();
    overlay.style.top = `${rect.top}px`;
    overlay.style.left = `${rect.left}px`;
    overlay.style.width = `${rect.width}px`;
    overlay.style.height = `${rect.height}px`;
  }

  refresh(): void {
    for (const [element, overlay] of this.selectionOverlays) {
      if (element.isConnected) {
        this.positionOverlay(overlay, element);
      } else {
        overlay.remove();
        this.selectionOverlays.delete(element);
      }
    }
  }

  onResizeStart(handler: ResizeStartHandler): () => void {
    this.resizeStartHandlers.add(handler);
    return () => this.resizeStartHandlers.delete(handler);
  }

  onResizeMove(handler: ResizeMoveHandler): () => void {
    this.resizeMoveHandlers.add(handler);
    return () => this.resizeMoveHandlers.delete(handler);
  }

  onResizeEnd(handler: ResizeEndHandler): () => void {
    this.resizeEndHandlers.add(handler);
    return () => this.resizeEndHandlers.delete(handler);
  }

  isResizing(): boolean {
    return this.resizing;
  }

  getResizeHandle(): ResizeHandle | null {
    return this.resizeHandle;
  }

  getResizeElement(): Element | null {
    return this.resizeElement;
  }
}
