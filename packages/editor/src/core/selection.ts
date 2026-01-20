export type SelectionChangeHandler = (elements: Element[]) => void;

export class SelectionManager {
  private selectedElements: Set<Element> = new Set();
  private handlers: Set<SelectionChangeHandler> = new Set();
  private editorRoot: Element | null = null;

  setEditorRoot(root: Element): void {
    this.editorRoot = root;
  }

  private isEditorElement(element: Element): boolean {
    if (!this.editorRoot) return false;
    return this.editorRoot.contains(element) || element === this.editorRoot;
  }

  select(element: Element, addToSelection = false): void {
    if (this.isEditorElement(element)) return;

    if (!addToSelection) {
      this.selectedElements.clear();
    }
    this.selectedElements.add(element);
    this.notifyChange();
  }

  deselect(element: Element): void {
    if (this.selectedElements.delete(element)) {
      this.notifyChange();
    }
  }

  toggle(element: Element): void {
    if (this.selectedElements.has(element)) {
      this.deselect(element);
    } else {
      this.select(element, true);
    }
  }

  clear(): void {
    if (this.selectedElements.size > 0) {
      this.selectedElements.clear();
      this.notifyChange();
    }
  }

  isSelected(element: Element): boolean {
    return this.selectedElements.has(element);
  }

  getSelected(): Element[] {
    return Array.from(this.selectedElements);
  }

  getFirstSelected(): Element | null {
    return this.selectedElements.size > 0
      ? this.selectedElements.values().next().value ?? null
      : null;
  }

  onChange(handler: SelectionChangeHandler): () => void {
    this.handlers.add(handler);
    return () => this.handlers.delete(handler);
  }

  private notifyChange(): void {
    const elements = this.getSelected();
    this.handlers.forEach(handler => handler(elements));
  }

  selectParent(): void {
    const first = this.getFirstSelected();
    if (first && first.parentElement && first.parentElement !== document.body) {
      if (!this.isEditorElement(first.parentElement)) {
        this.select(first.parentElement);
      }
    }
  }

  selectFirstChild(): void {
    const first = this.getFirstSelected();
    if (first && first.firstElementChild) {
      if (!this.isEditorElement(first.firstElementChild)) {
        this.select(first.firstElementChild);
      }
    }
  }

  selectNextSibling(): void {
    const first = this.getFirstSelected();
    if (first && first.nextElementSibling) {
      if (!this.isEditorElement(first.nextElementSibling)) {
        this.select(first.nextElementSibling);
      }
    }
  }

  selectPreviousSibling(): void {
    const first = this.getFirstSelected();
    if (first && first.previousElementSibling) {
      if (!this.isEditorElement(first.previousElementSibling)) {
        this.select(first.previousElementSibling);
      }
    }
  }
}
