export type LayerSelectHandler = (element: Element) => void;
export type LayerDragHandler = (element: Element, target: Element, position: 'before' | 'after' | 'inside') => void;

interface TreeNode {
  element: Element;
  children: TreeNode[];
  expanded: boolean;
}

export class LayerTree {
  private container: HTMLElement;
  private tree: TreeNode | null = null;
  private selectedElements: Set<Element> = new Set();
  private editorRoot: Element | null = null;
  private selectHandlers: Set<LayerSelectHandler> = new Set();
  private dragHandlers: Set<LayerDragHandler> = new Set();
  private draggedElement: Element | null = null;
  private expandedNodes: Set<Element> = new Set();

  constructor() {
    this.container = document.createElement('div');
    this.container.id = 'wde-layer-tree';
    this.container.innerHTML = `
      <div class="wde-panel-header">Layers</div>
      <div class="wde-layer-tree-content"></div>
    `;
  }

  setEditorRoot(root: Element): void {
    this.editorRoot = root;
  }

  private isEditorElement(element: Element): boolean {
    if (!this.editorRoot) return false;
    return this.editorRoot.contains(element) || element === this.editorRoot;
  }

  buildTree(root: Element = document.body): void {
    this.tree = this.buildNode(root);
    this.render();
  }

  private buildNode(element: Element): TreeNode {
    const children: TreeNode[] = [];
    for (const child of Array.from(element.children)) {
      if (!this.isEditorElement(child)) {
        children.push(this.buildNode(child));
      }
    }
    return {
      element,
      children,
      expanded: this.expandedNodes.has(element)
    };
  }

  private render(): void {
    const content = this.container.querySelector('.wde-layer-tree-content');
    if (!content || !this.tree) return;

    content.innerHTML = '';
    this.renderNode(this.tree, content as HTMLElement, 0);
  }

  private renderNode(node: TreeNode, parent: HTMLElement, depth: number): void {
    const item = document.createElement('div');
    item.className = 'wde-layer-item';
    item.dataset.depth = String(depth);
    item.style.paddingLeft = `${depth * 16 + 8}px`;

    if (this.selectedElements.has(node.element)) {
      item.classList.add('selected');
    }

    const hasChildren = node.children.length > 0;

    item.innerHTML = `
      <span class="wde-layer-toggle ${hasChildren ? '' : 'hidden'} ${node.expanded ? 'expanded' : ''}">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <polyline points="9 18 15 12 9 6"/>
        </svg>
      </span>
      <span class="wde-layer-icon">${this.getElementIcon(node.element)}</span>
      <span class="wde-layer-name">${this.getElementName(node.element)}</span>
    `;

    item.draggable = node.element !== document.body;
    this.setupItemEvents(item, node);

    parent.appendChild(item);

    if (node.expanded && hasChildren) {
      const childContainer = document.createElement('div');
      childContainer.className = 'wde-layer-children';
      node.children.forEach(child => this.renderNode(child, childContainer, depth + 1));
      parent.appendChild(childContainer);
    }
  }

  private setupItemEvents(item: HTMLElement, node: TreeNode): void {
    // Click to select
    item.addEventListener('click', (e) => {
      e.stopPropagation();
      this.selectHandlers.forEach(h => h(node.element));
    });

    // Toggle expand
    const toggle = item.querySelector('.wde-layer-toggle');
    toggle?.addEventListener('click', (e) => {
      e.stopPropagation();
      node.expanded = !node.expanded;
      if (node.expanded) {
        this.expandedNodes.add(node.element);
      } else {
        this.expandedNodes.delete(node.element);
      }
      this.render();
    });

    // Drag events
    item.addEventListener('dragstart', (e) => {
      this.draggedElement = node.element;
      item.classList.add('dragging');
      if (e.dataTransfer) {
        e.dataTransfer.effectAllowed = 'move';
      }
    });

    item.addEventListener('dragend', () => {
      this.draggedElement = null;
      item.classList.remove('dragging');
      this.container.querySelectorAll('.wde-layer-item').forEach(el => {
        el.classList.remove('drop-before', 'drop-after', 'drop-inside');
      });
    });

    item.addEventListener('dragover', (e) => {
      e.preventDefault();
      if (!this.draggedElement || this.draggedElement === node.element) return;
      if (node.element.contains(this.draggedElement)) return;

      const rect = item.getBoundingClientRect();
      const y = e.clientY - rect.top;
      const height = rect.height;

      item.classList.remove('drop-before', 'drop-after', 'drop-inside');

      if (y < height * 0.25) {
        item.classList.add('drop-before');
      } else if (y > height * 0.75) {
        item.classList.add('drop-after');
      } else {
        item.classList.add('drop-inside');
      }
    });

    item.addEventListener('dragleave', () => {
      item.classList.remove('drop-before', 'drop-after', 'drop-inside');
    });

    item.addEventListener('drop', (e) => {
      e.preventDefault();
      if (!this.draggedElement || this.draggedElement === node.element) return;

      const rect = item.getBoundingClientRect();
      const y = e.clientY - rect.top;
      const height = rect.height;

      let position: 'before' | 'after' | 'inside';
      if (y < height * 0.25) {
        position = 'before';
      } else if (y > height * 0.75) {
        position = 'after';
      } else {
        position = 'inside';
      }

      this.dragHandlers.forEach(h => h(this.draggedElement!, node.element, position));
    });
  }

  private getElementIcon(element: Element): string {
    const tag = element.tagName.toLowerCase();
    const icons: Record<string, string> = {
      div: '◻',
      span: '⊡',
      p: '¶',
      h1: 'H1',
      h2: 'H2',
      h3: 'H3',
      h4: 'H4',
      h5: 'H5',
      h6: 'H6',
      img: '🖼',
      a: '🔗',
      button: '⬚',
      input: '⌨',
      form: '📝',
      ul: '•',
      ol: '1.',
      li: '•',
      table: '⊞',
      header: '▬',
      footer: '▬',
      nav: '☰',
      section: '§',
      article: '📄',
      aside: '▸',
      main: '◈'
    };
    return icons[tag] || '◇';
  }

  private getElementName(element: Element): string {
    const tag = element.tagName.toLowerCase();
    const id = element.id ? `#${element.id}` : '';
    const classes = element.classList.length > 0
      ? `.${Array.from(element.classList).slice(0, 2).join('.')}`
      : '';

    let name = tag + id + classes;
    if (name.length > 30) {
      name = name.substring(0, 27) + '...';
    }
    return name;
  }

  updateSelection(elements: Element[]): void {
    this.selectedElements = new Set(elements);
    this.render();

    // Auto-expand to show selected elements
    elements.forEach(el => {
      let parent = el.parentElement;
      while (parent && parent !== document.body) {
        this.expandedNodes.add(parent);
        parent = parent.parentElement;
      }
    });
  }

  mount(parent: HTMLElement): void {
    parent.appendChild(this.container);
  }

  unmount(): void {
    this.container.remove();
  }

  onSelect(handler: LayerSelectHandler): () => void {
    this.selectHandlers.add(handler);
    return () => this.selectHandlers.delete(handler);
  }

  onDrag(handler: LayerDragHandler): () => void {
    this.dragHandlers.add(handler);
    return () => this.dragHandlers.delete(handler);
  }

  refresh(): void {
    this.buildTree();
  }

  getElement(): HTMLElement {
    return this.container;
  }
}
