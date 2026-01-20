export type ToolbarAction =
  | 'select'
  | 'create-div'
  | 'create-span'
  | 'create-p'
  | 'create-h1'
  | 'create-img'
  | 'create-a'
  | 'create-button'
  | 'delete'
  | 'duplicate'
  | 'wrap'
  | 'unwrap'
  | 'undo'
  | 'redo';

export type ToolbarActionHandler = (action: ToolbarAction) => void;

export class Toolbar {
  private container: HTMLElement;
  private handlers: Set<ToolbarActionHandler> = new Set();
  private currentTool: ToolbarAction = 'select';

  constructor() {
    this.container = document.createElement('div');
    this.container.id = 'wde-toolbar';
    this.container.innerHTML = this.render();
    this.setupEventListeners();
  }

  private render(): string {
    return `
      <div class="wde-toolbar-group">
        <button class="wde-toolbar-btn active" data-action="select" title="Select (V)">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M3 3l7.07 16.97 2.51-7.39 7.39-2.51L3 3z"/>
          </svg>
        </button>
      </div>
      <div class="wde-toolbar-separator"></div>
      <div class="wde-toolbar-group">
        <button class="wde-toolbar-btn" data-action="create-div" title="Add Div">
          <span class="wde-toolbar-text">div</span>
        </button>
        <button class="wde-toolbar-btn" data-action="create-span" title="Add Span">
          <span class="wde-toolbar-text">span</span>
        </button>
        <button class="wde-toolbar-btn" data-action="create-p" title="Add Paragraph">
          <span class="wde-toolbar-text">p</span>
        </button>
        <button class="wde-toolbar-btn" data-action="create-h1" title="Add Heading">
          <span class="wde-toolbar-text">h1</span>
        </button>
        <button class="wde-toolbar-btn" data-action="create-img" title="Add Image">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <rect x="3" y="3" width="18" height="18" rx="2" ry="2"/>
            <circle cx="8.5" cy="8.5" r="1.5"/>
            <polyline points="21 15 16 10 5 21"/>
          </svg>
        </button>
        <button class="wde-toolbar-btn" data-action="create-a" title="Add Link">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/>
            <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>
          </svg>
        </button>
        <button class="wde-toolbar-btn" data-action="create-button" title="Add Button">
          <span class="wde-toolbar-text">btn</span>
        </button>
      </div>
      <div class="wde-toolbar-separator"></div>
      <div class="wde-toolbar-group">
        <button class="wde-toolbar-btn" data-action="delete" title="Delete (Del)">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <polyline points="3 6 5 6 21 6"/>
            <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>
          </svg>
        </button>
        <button class="wde-toolbar-btn" data-action="duplicate" title="Duplicate (Ctrl+D)">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <rect x="9" y="9" width="13" height="13" rx="2" ry="2"/>
            <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>
          </svg>
        </button>
        <button class="wde-toolbar-btn" data-action="wrap" title="Wrap in Div">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <rect x="3" y="3" width="18" height="18" rx="2"/>
            <rect x="7" y="7" width="10" height="10" rx="1"/>
          </svg>
        </button>
        <button class="wde-toolbar-btn" data-action="unwrap" title="Unwrap">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <rect x="7" y="7" width="10" height="10" rx="1"/>
            <path d="M3 3h4M17 3h4M3 21h4M17 21h4M3 7v10M21 7v10"/>
          </svg>
        </button>
      </div>
      <div class="wde-toolbar-separator"></div>
      <div class="wde-toolbar-group">
        <button class="wde-toolbar-btn" data-action="undo" title="Undo (Ctrl+Z)" disabled>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M3 7v6h6"/>
            <path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13"/>
          </svg>
        </button>
        <button class="wde-toolbar-btn" data-action="redo" title="Redo (Ctrl+Y)" disabled>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M21 7v6h-6"/>
            <path d="M3 17a9 9 0 0 1 9-9 9 9 0 0 1 6 2.3l3 2.7"/>
          </svg>
        </button>
      </div>
    `;
  }

  private setupEventListeners(): void {
    this.container.addEventListener('click', (e) => {
      const button = (e.target as HTMLElement).closest('[data-action]') as HTMLElement;
      if (!button || button.hasAttribute('disabled')) return;

      const action = button.dataset.action as ToolbarAction;
      if (action === 'select' || action.startsWith('create-')) {
        this.setActiveTool(action);
      }

      this.handlers.forEach(handler => handler(action));
    });
  }

  private setActiveTool(tool: ToolbarAction): void {
    this.currentTool = tool;
    this.container.querySelectorAll('.wde-toolbar-btn').forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-action') === tool);
    });
  }

  mount(parent: HTMLElement): void {
    parent.appendChild(this.container);
  }

  unmount(): void {
    this.container.remove();
  }

  onAction(handler: ToolbarActionHandler): () => void {
    this.handlers.add(handler);
    return () => this.handlers.delete(handler);
  }

  updateHistoryButtons(canUndo: boolean, canRedo: boolean): void {
    const undoBtn = this.container.querySelector('[data-action="undo"]');
    const redoBtn = this.container.querySelector('[data-action="redo"]');

    if (undoBtn) {
      if (canUndo) {
        undoBtn.removeAttribute('disabled');
      } else {
        undoBtn.setAttribute('disabled', '');
      }
    }

    if (redoBtn) {
      if (canRedo) {
        redoBtn.removeAttribute('disabled');
      } else {
        redoBtn.setAttribute('disabled', '');
      }
    }
  }

  getCurrentTool(): ToolbarAction {
    return this.currentTool;
  }

  getElement(): HTMLElement {
    return this.container;
  }
}
