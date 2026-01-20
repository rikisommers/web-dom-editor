export type DropPosition = 'before' | 'after' | 'inside';

export interface DropTarget {
  element: Element;
  position: DropPosition;
}

export type DragStartHandler = (element: Element) => void;
export type DragMoveHandler = (x: number, y: number) => void;
export type DragEndHandler = (target: DropTarget | null) => void;
export type DropIndicatorHandler = (target: DropTarget | null) => void;

export class DragDropManager {
  private dragging = false;
  private draggedElement: Element | null = null;
  private editorRoot: Element | null = null;
  private currentTarget: DropTarget | null = null;

  private dragStartHandlers: Set<DragStartHandler> = new Set();
  private dragMoveHandlers: Set<DragMoveHandler> = new Set();
  private dragEndHandlers: Set<DragEndHandler> = new Set();
  private dropIndicatorHandlers: Set<DropIndicatorHandler> = new Set();

  setEditorRoot(root: Element): void {
    this.editorRoot = root;
  }

  private isEditorElement(element: Element): boolean {
    if (!this.editorRoot) return false;
    return this.editorRoot.contains(element) || element === this.editorRoot;
  }

  startDrag(element: Element, _x: number, _y: number): void {
    if (this.isEditorElement(element)) return;

    this.dragging = true;
    this.draggedElement = element;

    this.dragStartHandlers.forEach(handler => handler(element));
  }

  moveDrag(x: number, y: number): void {
    if (!this.dragging || !this.draggedElement) return;

    this.dragMoveHandlers.forEach(handler => handler(x, y));

    const target = this.findDropTarget(x, y);
    if (this.targetChanged(target)) {
      this.currentTarget = target;
      this.dropIndicatorHandlers.forEach(handler => handler(target));
    }
  }

  endDrag(): DropTarget | null {
    if (!this.dragging) return null;

    const target = this.currentTarget;

    this.dragging = false;
    this.draggedElement = null;
    this.currentTarget = null;

    this.dragEndHandlers.forEach(handler => handler(target));
    this.dropIndicatorHandlers.forEach(handler => handler(null));

    return target;
  }

  cancelDrag(): void {
    this.dragging = false;
    this.draggedElement = null;
    this.currentTarget = null;
    this.dropIndicatorHandlers.forEach(handler => handler(null));
  }

  private findDropTarget(x: number, y: number): DropTarget | null {
    const elements = document.elementsFromPoint(x, y);

    for (const element of elements) {
      if (this.isEditorElement(element)) continue;
      if (element === this.draggedElement) continue;
      if (this.draggedElement?.contains(element)) continue;

      const rect = element.getBoundingClientRect();
      const relativeY = y - rect.top;
      const height = rect.height;

      let position: DropPosition;
      if (relativeY < height * 0.25) {
        position = 'before';
      } else if (relativeY > height * 0.75) {
        position = 'after';
      } else {
        position = 'inside';
      }

      return { element, position };
    }

    return null;
  }

  private targetChanged(newTarget: DropTarget | null): boolean {
    if (!this.currentTarget && !newTarget) return false;
    if (!this.currentTarget || !newTarget) return true;
    return (
      this.currentTarget.element !== newTarget.element ||
      this.currentTarget.position !== newTarget.position
    );
  }

  onDragStart(handler: DragStartHandler): () => void {
    this.dragStartHandlers.add(handler);
    return () => this.dragStartHandlers.delete(handler);
  }

  onDragMove(handler: DragMoveHandler): () => void {
    this.dragMoveHandlers.add(handler);
    return () => this.dragMoveHandlers.delete(handler);
  }

  onDragEnd(handler: DragEndHandler): () => void {
    this.dragEndHandlers.add(handler);
    return () => this.dragEndHandlers.delete(handler);
  }

  onDropIndicator(handler: DropIndicatorHandler): () => void {
    this.dropIndicatorHandlers.add(handler);
    return () => this.dropIndicatorHandlers.delete(handler);
  }

  isDragging(): boolean {
    return this.dragging;
  }

  getDraggedElement(): Element | null {
    return this.draggedElement;
  }
}
