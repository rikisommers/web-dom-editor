import {
  BridgeClient,
  ElementPath,
  ElementInfo,
  DOMTreeNode,
  ComputedStyles,
  ElementClickPayload,
  ElementHoverPayload,
  DOMTreePayload
} from './core/bridge-client.js';
import { HistoryManager, Command } from './core/history.js';
import { VoiceRecognitionManager, VoiceCommand } from './core/voice-recognition.js';
import { VoiceCommandHandler } from './core/voice-commands.js';

// Interfaces for UI components adapted for bridge communication
export interface AppConfig {
  serverHttpUrl: string;
  serverWsUrl: string;
  initialFile?: string;
  enableVoice?: boolean;
}

// Command classes for undo/redo via bridge
class BridgeSetStyleCommand implements Command {
  type = 'setStyle';
  description: string;

  constructor(
    private bridge: BridgeClient,
    private path: ElementPath,
    private property: string,
    private newValue: string,
    private oldValue: string
  ) {
    this.description = `Set ${property} to ${newValue}`;
  }

  execute(): void {
    this.bridge.setStyle(this.path, this.property, this.newValue);
  }

  undo(): void {
    this.bridge.setStyle(this.path, this.property, this.oldValue);
  }
}

class BridgeSetAttributeCommand implements Command {
  type = 'setAttribute';
  description: string;

  constructor(
    private bridge: BridgeClient,
    private path: ElementPath,
    private attribute: string,
    private newValue: string | null,
    private oldValue: string | null
  ) {
    this.description = `Set ${attribute} to ${newValue}`;
  }

  execute(): void {
    this.bridge.setAttribute(this.path, this.attribute, this.newValue);
  }

  undo(): void {
    this.bridge.setAttribute(this.path, this.attribute, this.oldValue);
  }
}

class BridgeSetTextContentCommand implements Command {
  type = 'setTextContent';
  description: string;

  constructor(
    private bridge: BridgeClient,
    private path: ElementPath,
    private newValue: string,
    private oldValue: string
  ) {
    this.description = `Set text content`;
  }

  execute(): void {
    this.bridge.setTextContent(this.path, this.newValue);
  }

  undo(): void {
    this.bridge.setTextContent(this.path, this.oldValue);
  }
}

class BridgeCreateElementCommand implements Command {
  type = 'createElement';
  description: string;
  private createdPath: ElementPath | null = null;

  constructor(
    private bridge: BridgeClient,
    private parentPath: ElementPath,
    private tagName: string,
    private position?: string
  ) {
    this.description = `Create ${tagName}`;
  }

  execute(): void {
    // Fire and forget - async call like other bridge commands
    this.bridge.createElement(this.parentPath, this.tagName).then((result) => {
      this.createdPath = result.path;
      console.log('[BridgeCreateElementCommand] Created element with path:', this.createdPath);
    }).catch((error) => {
      console.error('[BridgeCreateElementCommand] Failed to create element:', error);
    });
  }

  undo(): void {
    if (this.createdPath) {
      // Note: Would need deleteElement method for proper undo
      console.log('[BridgeCreateElementCommand] Undo not implemented yet');
    }
  }

  getCreatedPath(): ElementPath | null {
    return this.createdPath;
  }
}

// Note: BridgeDeleteElementCommand removed - delete doesn't support undo yet
// Would need to capture element HTML before deletion for proper undo

// App state types
interface SelectionState {
  path: ElementPath | null;
  info: ElementInfo | null;
  styles: ComputedStyles | null;
}

interface VoiceCommandRecord {
  id: string;
  timestamp: Date;
  command: string;
  action: string;
  status: 'pending' | 'success' | 'error';
  details?: string;
  duration?: number;
}

type AppTool = 'select' | 'create-div' | 'create-span' | 'create-p' | 'create-h1' | 'create-img' | 'create-a' | 'create-button';

export class App {
  private container: HTMLElement;
  private bridge: BridgeClient;
  private history: HistoryManager;
  private config: AppConfig;
  private wsConnection: WebSocket | null = null;

  // Voice recognition components
  private voiceRecognition: VoiceRecognitionManager | null = null;
  private voiceCommandHandler: VoiceCommandHandler | null = null;
  private voiceCommandHistory: VoiceCommandRecord[] = [];
  private activeVoiceCommand: string | null = null;

  // UI Elements
  private iframe: HTMLIFrameElement | null = null;
  private layerTreeEl: HTMLElement | null = null;
  private inspectorEl: HTMLElement | null = null;
  private toolbarEl: HTMLElement | null = null;
  private overlayContainer: HTMLElement | null = null;
  private selectionOverlay: HTMLElement | null = null;
  private hoverOverlay: HTMLElement | null = null;
  private voicePanelEl: HTMLElement | null = null;

  // State
  private selection: SelectionState = { path: null, info: null, styles: null };
  private domTree: DOMTreeNode | null = null;
  private currentTool: AppTool = 'select';
  private expandedNodes: Set<string> = new Set();
  private currentFilePath: string | null = null;
  private saveTimeout: number | null = null;
  private saveDebounceMs = 500;

  constructor(config: AppConfig) {
    this.config = config;
    this.bridge = new BridgeClient();
    this.history = new HistoryManager();

    this.container = document.createElement('div');
    this.container.id = 'wde-app';

    // Initialize voice recognition if enabled
    if (config.enableVoice !== false) {
      this.setupVoiceRecognition();
    }

    this.setupUI();
    this.setupBridgeHandlers();
    this.setupHistoryHandlers();
  }

  private setupUI(): void {
    this.container.innerHTML = `
      <div id="wde-toolbar"></div>
      <div id="wde-main">
        <div id="wde-left-panel">
          <div class="wde-panel-header">Layers</div>
          <div id="wde-layer-tree"></div>
        </div>
        <div id="wde-canvas-container">
          <iframe id="wde-iframe" sandbox="allow-scripts allow-same-origin"></iframe>
          <div id="wde-overlay-container"></div>
        </div>
        <div id="wde-right-panel">
          <div class="wde-panel-header">Properties</div>
          <div id="wde-inspector"></div>
          ${this.voiceRecognition ? `
          <div class="wde-panel-header">Voice Commands</div>
          <div id="wde-voice-panel"></div>
          ` : ''}
        </div>
      </div>
      <div id="wde-status-bar">
        <span id="wde-workspace-path"></span>
        <span id="wde-connection-status">Disconnected</span>
      </div>
    `;

    // Cache element references
    this.iframe = this.container.querySelector('#wde-iframe');
    this.layerTreeEl = this.container.querySelector('#wde-layer-tree');
    this.inspectorEl = this.container.querySelector('#wde-inspector');
    this.toolbarEl = this.container.querySelector('#wde-toolbar');
    this.overlayContainer = this.container.querySelector('#wde-overlay-container');
    this.voicePanelEl = this.container.querySelector('#wde-voice-panel');

    // Create overlays
    this.selectionOverlay = document.createElement('div');
    this.selectionOverlay.id = 'wde-selection-overlay';
    this.overlayContainer?.appendChild(this.selectionOverlay);

    this.hoverOverlay = document.createElement('div');
    this.hoverOverlay.id = 'wde-hover-overlay';
    this.overlayContainer?.appendChild(this.hoverOverlay);

    // Setup toolbar
    this.renderToolbar();

    // Setup inspector empty state
    this.renderInspectorEmpty();
  }

  private renderToolbar(): void {
    if (!this.toolbarEl) return;

    this.toolbarEl.innerHTML = `
      <div class="wde-toolbar-group">
        <button class="wde-toolbar-btn active" data-tool="select" title="Select (V)">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M3 3l7.07 16.97 2.51-7.39 7.39-2.51L3 3z"/>
          </svg>
        </button>
      </div>
      <div class="wde-toolbar-separator"></div>
      <div class="wde-toolbar-group">
        <button class="wde-toolbar-btn" data-tool="create-div" title="Add Div">div</button>
        <button class="wde-toolbar-btn" data-tool="create-span" title="Add Span">span</button>
        <button class="wde-toolbar-btn" data-tool="create-p" title="Add Paragraph">p</button>
        <button class="wde-toolbar-btn" data-tool="create-h1" title="Add Heading">h1</button>
        <button class="wde-toolbar-btn" data-tool="create-img" title="Add Image">img</button>
        <button class="wde-toolbar-btn" data-tool="create-a" title="Add Link">a</button>
        <button class="wde-toolbar-btn" data-tool="create-button" title="Add Button">btn</button>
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
      ${this.voiceRecognition ? `
      <div class="wde-toolbar-separator"></div>
      <div class="wde-toolbar-group">
        <button class="wde-toolbar-btn" data-action="voice-toggle" title="Toggle Voice Commands">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/>
            <path d="M19 10v2a7 7 0 0 1-14 0v-2"/>
            <path d="M12 19v4"/>
            <path d="M8 23h8"/>
          </svg>
          <div class="wde-voice-indicator"></div>
        </button>
        <button class="wde-toolbar-btn" data-action="voice-help" title="Voice Commands Help">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <circle cx="12" cy="12" r="10"/>
            <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/>
            <line x1="12" y1="17" x2="12.01" y2="17"/>
          </svg>
        </button>
      </div>
      ` : ''}
    `;

    // Setup toolbar event listeners
    this.toolbarEl.addEventListener('click', async (e) => {
      const button = (e.target as HTMLElement).closest('button');
      if (!button || button.hasAttribute('disabled')) return;

      const tool = button.dataset.tool as AppTool | undefined;
      const action = button.dataset.action;

      if (tool) {
        this.setTool(tool);
      } else if (action) {
        await this.handleAction(action);
      }
    });
  }

  private setTool(tool: AppTool): void {
    this.currentTool = tool;
    this.toolbarEl?.querySelectorAll('[data-tool]').forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-tool') === tool);
    });
  }

  private async handleAction(action: string): Promise<void> {
    switch (action) {
      case 'delete':
        this.deleteSelected();
        break;
      case 'duplicate':
        this.duplicateSelected();
        break;
      case 'wrap':
        this.wrapSelected();
        break;
      case 'unwrap':
        this.unwrapSelected();
        break;
      case 'undo':
        this.history.undo();
        break;
      case 'redo':
        this.history.redo();
        break;
      case 'voice-toggle':
        await this.toggleVoiceRecognition();
        break;
      case 'voice-help':
        this.showVoiceHelp();
        break;
    }
  }

  private setupBridgeHandlers(): void {
    this.bridge.onMessage((message) => {
      switch (message.type) {
        case 'bridgeReady':
          console.log('[App] Bridge ready');
          break;

        case 'domTree':
          this.handleDOMTree((message.payload as DOMTreePayload).tree);
          break;

        case 'elementClick':
          this.handleElementClick(message.payload as ElementClickPayload);
          break;

        case 'elementHover':
          this.handleElementHover(message.payload as ElementHoverPayload);
          break;

        case 'elementSelected':
          // Handle response to selectElement
          break;

        case 'documentChanged':
          this.scheduleSave();
          break;

        case 'scroll':
        case 'resize':
          this.updateOverlays();
          break;
      }
    });
  }

  private setupHistoryHandlers(): void {
    this.history.onChange((canUndo, canRedo) => {
      const undoBtn = this.toolbarEl?.querySelector('[data-action="undo"]');
      const redoBtn = this.toolbarEl?.querySelector('[data-action="redo"]');

      if (undoBtn) {
        if (canUndo) undoBtn.removeAttribute('disabled');
        else undoBtn.setAttribute('disabled', '');
      }

      if (redoBtn) {
        if (canRedo) redoBtn.removeAttribute('disabled');
        else redoBtn.setAttribute('disabled', '');
      }
    });
  }

  private handleDOMTree(tree: DOMTreeNode): void {
    this.domTree = tree;
    this.renderLayerTree();
  }

  private handleElementClick(payload: ElementClickPayload): void {
    const { info, styles } = payload;
    // Note: payload.shiftKey could be used for multi-select in the future

    if (this.currentTool === 'select') {
      this.selectElement(info.path, info, styles);
    } else if (this.currentTool.startsWith('create-')) {
      const tagName = this.currentTool.replace('create-', '').toUpperCase();
      this.createElementAt(info.path, tagName);
    }
  }

  private handleElementHover(payload: ElementHoverPayload): void {
    // Don't show hover if element is selected
    if (this.selection.path && this.pathsEqual(payload.path, this.selection.path)) {
      this.hideHoverOverlay();
      return;
    }

    this.showHoverOverlay(payload.rect);
  }

  private selectElement(path: ElementPath, info: ElementInfo, styles: ComputedStyles): void {
    this.selection = { path, info, styles };

    // Request selection from bridge (to update highlight in iframe)
    this.bridge.selectElement(path);

    // Update overlays
    this.showSelectionOverlay(info.rect);

    // Update inspector
    this.renderInspector();

    // Update layer tree selection
    this.renderLayerTree();
  }

  private clearSelection(): void {
    this.selection = { path: null, info: null, styles: null };
    this.hideSelectionOverlay();
    this.bridge.highlightElement(null);
    this.renderInspectorEmpty();
    this.renderLayerTree();
  }

  private showSelectionOverlay(rect: { top: number; left: number; width: number; height: number }): void {
    if (!this.selectionOverlay || !this.iframe) return;

    // Rect is relative to iframe viewport, overlay container is positioned over iframe
    this.selectionOverlay.style.display = 'block';
    this.selectionOverlay.style.top = `${rect.top}px`;
    this.selectionOverlay.style.left = `${rect.left}px`;
    this.selectionOverlay.style.width = `${rect.width}px`;
    this.selectionOverlay.style.height = `${rect.height}px`;
  }

  private hideSelectionOverlay(): void {
    if (this.selectionOverlay) {
      this.selectionOverlay.style.display = 'none';
    }
  }

  private showHoverOverlay(rect: { top: number; left: number; width: number; height: number }): void {
    if (!this.hoverOverlay || !this.iframe) return;

    this.hoverOverlay.style.display = 'block';
    this.hoverOverlay.style.top = `${rect.top}px`;
    this.hoverOverlay.style.left = `${rect.left}px`;
    this.hoverOverlay.style.width = `${rect.width}px`;
    this.hoverOverlay.style.height = `${rect.height}px`;
  }

  private hideHoverOverlay(): void {
    if (this.hoverOverlay) {
      this.hoverOverlay.style.display = 'none';
    }
  }

  private updateOverlays(): void {
    // Re-fetch rect for selection if we have one
    if (this.selection.path) {
      this.bridge.selectElement(this.selection.path).then(({ info }) => {
        this.showSelectionOverlay(info.rect);
      });
    }
  }

  private renderLayerTree(): void {
    if (!this.layerTreeEl || !this.domTree) return;

    this.layerTreeEl.innerHTML = '';
    this.renderLayerNode(this.domTree, this.layerTreeEl, 0);
  }

  private renderLayerNode(node: DOMTreeNode, parent: HTMLElement, depth: number): void {
    const pathKey = node.path.join('-');
    const isExpanded = this.expandedNodes.has(pathKey) || depth === 0;
    const isSelected = this.selection.path && this.pathsEqual(node.path, this.selection.path);
    const hasChildren = node.children.length > 0;

    const item = document.createElement('div');
    item.className = `wde-layer-item${isSelected ? ' selected' : ''}`;
    item.style.paddingLeft = `${depth * 16 + 8}px`;
    item.dataset.path = JSON.stringify(node.path);

    const icon = this.getElementIcon(node.tagName);
    const name = this.getElementName(node);

    item.innerHTML = `
      <span class="wde-layer-toggle ${hasChildren ? '' : 'hidden'} ${isExpanded ? 'expanded' : ''}">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <polyline points="9 18 15 12 9 6"/>
        </svg>
      </span>
      <span class="wde-layer-icon">${icon}</span>
      <span class="wde-layer-name">${name}</span>
    `;

    // Click to select
    item.addEventListener('click', (e) => {
      e.stopPropagation();
      this.bridge.selectElement(node.path).then(({ info, styles }) => {
        this.selectElement(node.path, info, styles);
      });
    });

    // Toggle expand
    const toggle = item.querySelector('.wde-layer-toggle');
    toggle?.addEventListener('click', (e) => {
      e.stopPropagation();
      if (isExpanded) {
        this.expandedNodes.delete(pathKey);
      } else {
        this.expandedNodes.add(pathKey);
      }
      this.renderLayerTree();
    });

    parent.appendChild(item);

    if (isExpanded && hasChildren) {
      const childContainer = document.createElement('div');
      childContainer.className = 'wde-layer-children';
      node.children.forEach(child => this.renderLayerNode(child, childContainer, depth + 1));
      parent.appendChild(childContainer);
    }
  }

  private getElementIcon(tagName: string): string {
    const icons: Record<string, string> = {
      div: '◻', span: '⊡', p: '¶', h1: 'H1', h2: 'H2', h3: 'H3',
      img: '🖼', a: '🔗', button: '⬚', input: '⌨', form: '📝',
      ul: '•', ol: '1.', li: '•', table: '⊞',
      header: '▬', footer: '▬', nav: '☰', section: '§',
      article: '📄', aside: '▸', main: '◈', body: '◇'
    };
    return icons[tagName.toLowerCase()] || '◇';
  }

  private getElementName(node: DOMTreeNode): string {
    let name = node.tagName;
    if (node.id) name += `#${node.id}`;
    if (node.className) {
      const classes = node.className.split(' ').slice(0, 2).join('.');
      if (classes) name += `.${classes}`;
    }
    return name.length > 30 ? name.substring(0, 27) + '...' : name;
  }

  private renderInspectorEmpty(): void {
    if (!this.inspectorEl) return;
    this.inspectorEl.innerHTML = `
      <div class="wde-inspector-empty">Select an element to edit its properties</div>
    `;
  }

  private renderInspector(): void {
    if (!this.inspectorEl || !this.selection.info || !this.selection.styles) return;

    const { info, styles } = this.selection;

    this.inspectorEl.innerHTML = `
      <div class="wde-inspector-section">
        <div class="wde-inspector-section-header">Element</div>
        <div class="wde-inspector-row">
          <label>Tag</label>
          <span class="wde-tag-display">${info.tagName}</span>
        </div>
        <div class="wde-inspector-row">
          <label>ID</label>
          <input type="text" class="wde-input" data-attr="id" value="${info.id}">
        </div>
        <div class="wde-inspector-row">
          <label>Class</label>
          <input type="text" class="wde-input" data-attr="class" value="${info.className}">
        </div>
      </div>

      ${info.textContent !== null ? `
      <div class="wde-inspector-section">
        <div class="wde-inspector-section-header">Text Content</div>
        <div class="wde-inspector-row full">
          <textarea class="wde-textarea" data-text>${info.textContent}</textarea>
        </div>
      </div>
      ` : ''}

      <div class="wde-inspector-section">
        <div class="wde-inspector-section-header">Size</div>
        <div class="wde-inspector-grid">
          <div class="wde-inspector-row">
            <label>W</label>
            <input type="text" class="wde-input" data-style="width" value="${styles.width}">
          </div>
          <div class="wde-inspector-row">
            <label>H</label>
            <input type="text" class="wde-input" data-style="height" value="${styles.height}">
          </div>
        </div>
      </div>

      <div class="wde-inspector-section">
        <div class="wde-inspector-section-header">Layout</div>
        <div class="wde-inspector-row">
          <label>Display</label>
          <select class="wde-select" data-style="display">
            <option value="">auto</option>
            <option value="block" ${styles.display === 'block' ? 'selected' : ''}>block</option>
            <option value="inline" ${styles.display === 'inline' ? 'selected' : ''}>inline</option>
            <option value="inline-block" ${styles.display === 'inline-block' ? 'selected' : ''}>inline-block</option>
            <option value="flex" ${styles.display === 'flex' ? 'selected' : ''}>flex</option>
            <option value="grid" ${styles.display === 'grid' ? 'selected' : ''}>grid</option>
            <option value="none" ${styles.display === 'none' ? 'selected' : ''}>none</option>
          </select>
        </div>
        <div class="wde-inspector-row">
          <label>Position</label>
          <select class="wde-select" data-style="position">
            <option value="">auto</option>
            <option value="relative" ${styles.position === 'relative' ? 'selected' : ''}>relative</option>
            <option value="absolute" ${styles.position === 'absolute' ? 'selected' : ''}>absolute</option>
            <option value="fixed" ${styles.position === 'fixed' ? 'selected' : ''}>fixed</option>
            <option value="sticky" ${styles.position === 'sticky' ? 'selected' : ''}>sticky</option>
          </select>
        </div>
      </div>

      <div class="wde-inspector-section">
        <div class="wde-inspector-section-header">Appearance</div>
        <div class="wde-inspector-row">
          <label>BG</label>
          <input type="text" class="wde-input" data-style="background-color" value="${styles.backgroundColor}">
        </div>
        <div class="wde-inspector-row">
          <label>Color</label>
          <input type="text" class="wde-input" data-style="color" value="${styles.color}">
        </div>
        <div class="wde-inspector-row">
          <label>Opacity</label>
          <input type="text" class="wde-input" data-style="opacity" value="${styles.opacity}">
        </div>
      </div>

      <div class="wde-inspector-section">
        <div class="wde-inspector-section-header">Typography</div>
        <div class="wde-inspector-row">
          <label>Size</label>
          <input type="text" class="wde-input" data-style="font-size" value="${styles.fontSize}">
        </div>
        <div class="wde-inspector-row">
          <label>Weight</label>
          <input type="text" class="wde-input" data-style="font-weight" value="${styles.fontWeight}">
        </div>
        <div class="wde-inspector-row">
          <label>Align</label>
          <input type="text" class="wde-input" data-style="text-align" value="${styles.textAlign}">
        </div>
      </div>

      <div class="wde-inspector-section">
        <div class="wde-inspector-section-header">Border</div>
        <div class="wde-inspector-row">
          <label>Width</label>
          <input type="text" class="wde-input" data-style="border-width" value="${styles.borderWidth}">
        </div>
        <div class="wde-inspector-row">
          <label>Style</label>
          <input type="text" class="wde-input" data-style="border-style" value="${styles.borderStyle}">
        </div>
        <div class="wde-inspector-row">
          <label>Radius</label>
          <input type="text" class="wde-input" data-style="border-radius" value="${styles.borderRadius}">
        </div>
      </div>

      <div class="wde-inspector-section">
        <div class="wde-inspector-section-header">Spacing</div>
        <div class="wde-inspector-row">
          <label>Margin</label>
          <input type="text" class="wde-input small" data-style="margin-top" value="${styles.marginTop}" placeholder="T">
          <input type="text" class="wde-input small" data-style="margin-right" value="${styles.marginRight}" placeholder="R">
          <input type="text" class="wde-input small" data-style="margin-bottom" value="${styles.marginBottom}" placeholder="B">
          <input type="text" class="wde-input small" data-style="margin-left" value="${styles.marginLeft}" placeholder="L">
        </div>
        <div class="wde-inspector-row">
          <label>Padding</label>
          <input type="text" class="wde-input small" data-style="padding-top" value="${styles.paddingTop}" placeholder="T">
          <input type="text" class="wde-input small" data-style="padding-right" value="${styles.paddingRight}" placeholder="R">
          <input type="text" class="wde-input small" data-style="padding-bottom" value="${styles.paddingBottom}" placeholder="B">
          <input type="text" class="wde-input small" data-style="padding-left" value="${styles.paddingLeft}" placeholder="L">
        </div>
      </div>
    `;

    this.setupInspectorHandlers();
  }

  private setupInspectorHandlers(): void {
    if (!this.inspectorEl) return;

    // Style inputs
    this.inspectorEl.querySelectorAll('[data-style]').forEach(input => {
      input.addEventListener('change', () => {
        if (!this.selection.path || !this.selection.styles) return;

        const property = (input as HTMLElement).dataset.style!;
        const newValue = (input as HTMLInputElement | HTMLSelectElement).value;
        const oldValue = (this.selection.styles as unknown as Record<string, string>)[this.camelCase(property)] || '';

        const cmd = new BridgeSetStyleCommand(
          this.bridge,
          this.selection.path,
          property,
          newValue,
          oldValue
        );
        this.history.execute(cmd);
      });
    });

    // Attribute inputs
    this.inspectorEl.querySelectorAll('[data-attr]').forEach(input => {
      input.addEventListener('change', () => {
        if (!this.selection.path || !this.selection.info) return;

        const attr = (input as HTMLElement).dataset.attr!;
        const newValue = (input as HTMLInputElement).value || null;
        const oldValue = attr === 'id' ? this.selection.info.id : this.selection.info.className;

        const cmd = new BridgeSetAttributeCommand(
          this.bridge,
          this.selection.path,
          attr,
          newValue,
          oldValue || null
        );
        this.history.execute(cmd);
      });
    });

    // Text content
    this.inspectorEl.querySelectorAll('[data-text]').forEach(textarea => {
      textarea.addEventListener('change', () => {
        if (!this.selection.path || !this.selection.info) return;

        const newValue = (textarea as HTMLTextAreaElement).value;
        const oldValue = this.selection.info.textContent || '';

        const cmd = new BridgeSetTextContentCommand(
          this.bridge,
          this.selection.path,
          newValue,
          oldValue
        );
        this.history.execute(cmd);
      });
    });
  }

  private camelCase(str: string): string {
    return str.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
  }

  private pathsEqual(a: ElementPath, b: ElementPath): boolean {
    if (a.length !== b.length) return false;
    return a.every((v, i) => v === b[i]);
  }

  private async createElementAt(parentPath: ElementPath, tagName: string): Promise<void> {
    const defaults: Record<string, { textContent?: string; styles?: Record<string, string>; attributes?: Record<string, string> }> = {
      'DIV': { textContent: 'New div', styles: { padding: '16px', 'background-color': '#f0f0f0' } },
      'SPAN': { textContent: 'New span' },
      'P': { textContent: 'New paragraph' },
      'H1': { textContent: 'New heading' },
      'IMG': { attributes: { src: 'https://via.placeholder.com/150', alt: 'Placeholder' } },
      'A': { textContent: 'New link', attributes: { href: '#' } },
      'BUTTON': { textContent: 'Button' }
    };

    const options = defaults[tagName] || {};

    try {
      const info = await this.bridge.createElement(parentPath, tagName, options);
      this.bridge.selectElement(info.path).then(({ info: newInfo, styles }) => {
        this.selectElement(info.path, newInfo, styles);
      });
      this.setTool('select');
    } catch (error) {
      console.error('[App] Failed to create element:', error);
    }
  }

  private async deleteSelected(): Promise<void> {
    if (!this.selection.path) return;

    try {
      await this.bridge.deleteElement(this.selection.path);
      this.clearSelection();
    } catch (error) {
      console.error('[App] Failed to delete element:', error);
    }
  }

  private async duplicateSelected(): Promise<void> {
    if (!this.selection.path) return;

    try {
      const info = await this.bridge.duplicateElement(this.selection.path);
      this.bridge.selectElement(info.path).then(({ info: newInfo, styles }) => {
        this.selectElement(info.path, newInfo, styles);
      });
    } catch (error) {
      console.error('[App] Failed to duplicate element:', error);
    }
  }

  private async wrapSelected(): Promise<void> {
    if (!this.selection.path) return;

    try {
      const info = await this.bridge.wrapElement(this.selection.path, 'div');
      this.bridge.selectElement(info.path).then(({ info: newInfo, styles }) => {
        this.selectElement(info.path, newInfo, styles);
      });
    } catch (error) {
      console.error('[App] Failed to wrap element:', error);
    }
  }

  private async unwrapSelected(): Promise<void> {
    if (!this.selection.path) return;

    try {
      await this.bridge.unwrapElement(this.selection.path);
      this.clearSelection();
    } catch (error) {
      console.error('[App] Failed to unwrap element:', error);
    }
  }

  private setupKeyboardShortcuts(): void {
    document.addEventListener('keydown', (e) => {
      // Ignore if typing in input
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }

      const key = e.key.toLowerCase();
      const ctrl = e.ctrlKey || e.metaKey;

      // Undo/Redo
      if (ctrl && key === 'z' && !e.shiftKey) {
        e.preventDefault();
        this.history.undo();
      } else if (ctrl && (key === 'y' || (key === 'z' && e.shiftKey))) {
        e.preventDefault();
        this.history.redo();
      }

      // Delete
      else if (key === 'delete' || key === 'backspace') {
        e.preventDefault();
        this.deleteSelected();
      }

      // Duplicate
      else if (ctrl && key === 'd') {
        e.preventDefault();
        this.duplicateSelected();
      }

      // Select tool
      else if (key === 'v') {
        this.setTool('select');
      }

      // Escape - deselect
      else if (key === 'escape') {
        this.clearSelection();
      }
    });
  }

  private connectWebSocket(): void {
    console.log(`[App] Connecting to WebSocket: ${this.config.serverWsUrl}`);

    this.wsConnection = new WebSocket(this.config.serverWsUrl);

    this.wsConnection.onopen = () => {
      console.log('[App] WebSocket connected');
      this.updateConnectionStatus('Connected');

      // Request config
      this.wsConnection?.send(JSON.stringify({ type: 'getConfig' }));
    };

    this.wsConnection.onmessage = (event) => {
      const message = JSON.parse(event.data);
      this.handleServerMessage(message);
    };

    this.wsConnection.onclose = () => {
      console.log('[App] WebSocket disconnected');
      this.updateConnectionStatus('Disconnected');

      // Reconnect after 2 seconds
      setTimeout(() => this.connectWebSocket(), 2000);
    };

    this.wsConnection.onerror = (error) => {
      console.error('[App] WebSocket error:', error);
    };
  }

  private handleServerMessage(message: { type: string; payload?: unknown }): void {
    switch (message.type) {
      case 'config':
        const config = message.payload as { rootDir: string };
        this.updateWorkspacePath(config.rootDir);
        break;

      case 'file-changed':
        // Reload iframe when file changes externally
        if (this.iframe) {
          this.iframe.contentWindow?.location.reload();
        }
        break;

      case 'save-success':
        console.log('[App] File saved');
        break;

      case 'save-error':
        console.error('[App] Save failed:', message.payload);
        break;
    }
  }

  private updateConnectionStatus(status: string): void {
    const statusEl = this.container.querySelector('#wde-connection-status');
    if (statusEl) {
      statusEl.textContent = status;
      statusEl.className = status.toLowerCase();
    }
  }

  private updateWorkspacePath(path: string): void {
    const pathEl = this.container.querySelector('#wde-workspace-path');
    if (pathEl) {
      pathEl.textContent = path;
    }
  }

  private scheduleSave(): void {
    if (this.saveTimeout) {
      clearTimeout(this.saveTimeout);
    }

    this.saveTimeout = window.setTimeout(() => {
      this.save();
    }, this.saveDebounceMs);
  }

  private async save(): Promise<void> {
    if (!this.wsConnection || this.wsConnection.readyState !== WebSocket.OPEN) return;
    if (!this.currentFilePath) return;

    try {
      const html = await this.bridge.getDocument();

      // Remove bridge script from saved HTML
      const cleanHtml = html.replace(/<script src="\/__bridge__\.js"><\/script>\n?/g, '');

      this.wsConnection.send(JSON.stringify({
        type: 'save',
        payload: {
          path: this.currentFilePath,
          content: cleanHtml
        }
      }));
    } catch (error) {
      console.error('[App] Failed to save:', error);
    }
  }

  async mount(parentElement: HTMLElement = document.body): Promise<void> {
    parentElement.appendChild(this.container);

    // Set iframe src
    if (this.iframe) {
      const iframeSrc = this.config.initialFile
        ? `${this.config.serverHttpUrl}/${this.config.initialFile}`
        : `${this.config.serverHttpUrl}/`;

      this.currentFilePath = this.config.initialFile || 'index.html';

      this.iframe.src = iframeSrc;

      // Wait for iframe to load
      await new Promise<void>((resolve) => {
        this.iframe!.onload = () => {
          // Set iframe reference in bridge
          this.bridge.setIframe(this.iframe!);
          resolve();
        };
      });

      // Wait for bridge to be ready
      await this.bridge.waitForReady();
      console.log('[App] Bridge is ready');
    }

    // Connect to WebSocket server
    this.connectWebSocket();

    // Setup keyboard shortcuts
    this.setupKeyboardShortcuts();
  }

  unmount(): void {
    if (this.wsConnection) {
      this.wsConnection.close();
    }
    this.container.remove();
  }

  // Voice Recognition Methods
  private setupVoiceRecognition(): void {
    this.voiceRecognition = new VoiceRecognitionManager({
      language: 'en-US',
      continuous: true,          // Keep continuous mode for persistent listening
      interimResults: true,      // Enable interim results for debugging
      maxAlternatives: 1,
      confidenceThreshold: 0.5, // Lower threshold for debugging
      noSpeechTimeout: 10000,    // Longer timeout before no-speech error
      autoRestart: false         // Disable auto-restart - manual toggle only
    });

    // Create a simple selection manager that works with bridge
    const bridgeSelectionManager = {
      getFirstSelected: () => this.selection.path,
      getSelected: () => this.selection.path ? [this.selection.path] : [],
      select: (path: any) => {
        if (typeof path === 'string') {
          // Handle ID/class selection by triggering a click on the element in the iframe
          const iframe = this.iframe;
          if (iframe && iframe.contentWindow) {
            const element = iframe.contentDocument?.getElementById(path) ||
                          iframe.contentDocument?.getElementsByClassName(path)[0];
            if (element) {
              // Simulate a click to select the element through the bridge
              const event = new MouseEvent('click', { bubbles: true });
              element.dispatchEvent(event);
            }
          }
        }
      },
      clear: () => this.clearSelection(),
      isSelected: () => !!this.selection.path,
      onChange: () => {}, // Not needed for this implementation
    };

    this.voiceCommandHandler = new VoiceCommandHandler(bridgeSelectionManager as any, this.history);

    // Handle voice commands
    this.voiceRecognition.onCommand((command: VoiceCommand) => {
      this.handleVoiceCommand(command);
    });

    // Handle voice status changes
    this.voiceRecognition.onStatusChange((listening: boolean) => {
      this.updateVoiceStatus(listening);
    });

    // Handle voice errors
    this.voiceRecognition.onError((error: string) => {
      // Only show meaningful errors in the UI (skip routine no-speech timeouts)
      if (!error.includes('no-speech') && !error.includes('No speech')) {
        this.showVoiceFeedback(error, 'error');

        // Add error to command history for visibility
        const errorRecord: VoiceCommandRecord = {
          id: Date.now().toString(),
          timestamp: new Date(),
          command: error,
          action: 'error',
          status: 'error',
          details: error
        };
        this.addVoiceCommandRecord(errorRecord);
        this.renderVoicePanel();
      }
    });

    // Initialize voice panel
    this.initializeVoicePanel();
  }

  private handleVoiceCommand(command: VoiceCommand): void {
    console.log('[App] handleVoiceCommand called with:', command);

    if (!this.voiceCommandHandler) {
      console.log('[App] No voice command handler available');
      return;
    }

    // Create command record
    const commandRecord: VoiceCommandRecord = {
      id: `cmd_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      timestamp: new Date(),
      command: this.formatVoiceCommand(command),
      action: command.action,
      status: 'pending',
    };

    console.log('[App] Created command record:', commandRecord);

    // Add to history and update UI
    this.addVoiceCommandRecord(commandRecord);
    console.log('[App] Added to command history');
    this.activeVoiceCommand = commandRecord.command;
    console.log('[App] Set active voice command:', this.activeVoiceCommand);
    try {
      this.updateVoicePanel();
      console.log('[App] Updated voice panel');
    } catch (error) {
      console.error('[App] Error updating voice panel:', error);
    }

    const startTime = Date.now();
    console.log('[App] About to start command execution');

    try {
      console.log('[App] Executing command:', command);

      // Handle test commands for debugging
      if (command.action === 'test') {
        console.log('[App] Handling test command');
        commandRecord.status = 'success';
        commandRecord.duration = Date.now() - startTime;
        commandRecord.details = 'Test command executed successfully';
        this.updateVoiceCommandRecord(commandRecord);
        this.showVoiceFeedback('✓ Test command received!', 'success');
        return;
      }

      // Handle bridge-specific commands
      if (command.action === 'create' && command.element) {
        console.log('[App] Handling create command in bridge mode');
        this.handleVoiceCreateCommand(command);

        // Mark as success
        commandRecord.status = 'success';
        commandRecord.duration = Date.now() - startTime;
        commandRecord.details = `Created ${command.element} element`;
        this.updateVoiceCommandRecord(commandRecord);
        this.showVoiceFeedback(`✓ Created ${command.element}`, 'success');
        return;
      }

      if (command.action === 'style' && command.styles) {
        console.log('[App] Handling style command');
        this.handleVoiceStyleCommand(command);

        // Mark as success
        commandRecord.status = 'success';
        commandRecord.duration = Date.now() - startTime;
        commandRecord.details = `Applied ${command.styles.length} CSS properties`;
        this.updateVoiceCommandRecord(commandRecord);
        this.showVoiceFeedback(`✓ ${command.action}`, 'success');
        return;
      }

      // Use existing command handler for other commands
      console.log('[App] Using voice command handler for:', command.action);
      const result = this.voiceCommandHandler.executeCommand(command);
      console.log('[App] Command execution result:', result);

      if (result) {
        commandRecord.status = 'success';
        commandRecord.duration = Date.now() - startTime;
        commandRecord.details = `${command.action} command executed successfully`;
        this.updateVoiceCommandRecord(commandRecord);
        this.showVoiceFeedback(`✓ ${command.action}`, 'success');
      } else {
        commandRecord.status = 'error';
        commandRecord.duration = Date.now() - startTime;
        commandRecord.details = `${command.action} command failed - no result returned`;
        this.updateVoiceCommandRecord(commandRecord);
        this.showVoiceFeedback(`✗ Failed: ${command.action}`, 'error');
      }
    } catch (error) {
      commandRecord.status = 'error';
      commandRecord.duration = Date.now() - startTime;
      commandRecord.details = `Error: ${error}`;
      this.updateVoiceCommandRecord(commandRecord);
      console.error('[App] Voice command error:', error);
      this.showVoiceFeedback(`Error: ${error}`, 'error');
    }

    // Clear active command after a delay
    setTimeout(() => {
      this.activeVoiceCommand = null;
      this.updateVoicePanel();
    }, 2000);
  }

  private handleVoiceCreateCommand(command: VoiceCommand): void {
    if (!command.element) return;

    // Use current selection or default to body
    const parentPath = this.selection.path || [0]; // Body is at path [0]

    console.log('[App] Using parent:', parentPath === this.selection.path ? 'selected element' : 'body');

    console.log('[App] Creating element:', command.element, 'in parent:', parentPath);

    // Create element using bridge
    const cmd = new BridgeCreateElementCommand(
      this.bridge,
      parentPath,
      command.element,
      command.position || 'append'
    );

    this.history.execute(cmd);

    console.log('[App] Element creation command executed');
  }

  private handleVoiceStyleCommand(command: VoiceCommand): void {
    if (!this.selection.path || !command.styles) return;

    // Apply styles using bridge
    for (const style of command.styles) {
      const oldValue = ''; // We can't easily get old values in bridge mode
      const cmd = new BridgeSetStyleCommand(
        this.bridge,
        this.selection.path,
        style.property,
        style.value,
        oldValue
      );
      this.history.execute(cmd);
    }

    this.showVoiceFeedback(`✓ Applied ${command.styles.length} CSS properties`, 'success');
  }

  private async toggleVoiceRecognition(): Promise<void> {
    if (!this.voiceRecognition) return;

    if (this.voiceRecognition.getListening()) {
      this.voiceRecognition.stop();
      this.showVoiceFeedback('🎤 Voice recognition stopped', 'info');
    } else {
      await this.voiceRecognition.start();
      this.showVoiceFeedback('🎤 Listening for commands...', 'info');
    }
  }

  private updateVoiceStatus(listening: boolean): void {
    const voiceBtn = this.toolbarEl?.querySelector('[data-action="voice-toggle"]');
    if (voiceBtn) {
      voiceBtn.className = `wde-toolbar-btn ${listening ? 'active listening' : ''}`;
    }
  }

  private showVoiceHelp(): void {
    const helpModal = this.createVoiceHelpModal();
    document.body.appendChild(helpModal);

    const removeModal = () => {
      if (helpModal.parentNode) {
        helpModal.remove();
      }
    };

    helpModal.addEventListener('click', removeModal);
    setTimeout(removeModal, 10000);
  }

  private createVoiceHelpModal(): HTMLElement {
    const modal = document.createElement('div');
    modal.className = 'wde-voice-help-modal';
    modal.innerHTML = `
      <div class="wde-voice-help-content">
        <h3>🎤 Voice Commands</h3>
        <div class="wde-voice-help-commands">
          <div class="wde-voice-help-group">
            <h4>🎯 Target Elements</h4>
            <ul>
              <li><strong>Select element by id [name]</strong></li>
              <li><strong>Target class name [name]</strong></li>
            </ul>
          </div>
          <div class="wde-voice-help-group">
            <h4>🎨 CSS Styling</h4>
            <ul>
              <li><strong>Style [property] [value]</strong></li>
              <li><strong>Style [prop1] [val1] [prop2] [val2]</strong></li>
              <li><em>Examples: "style background red", "style padding 20px color white"</em></li>
            </ul>
          </div>
          <div class="wde-voice-help-group">
            <h4>➕ Create Elements</h4>
            <ul>
              <li><strong>Append [element]</strong></li>
              <li><strong>Prepend [element]</strong></li>
              <li><em>Elements: div, span, paragraph, button, heading</em></li>
            </ul>
          </div>
          <div class="wde-voice-help-group">
            <h4>🔄 Modify Elements</h4>
            <ul>
              <li><strong>Change to [element]</strong></li>
              <li><strong>Move up / Move down</strong></li>
              <li><strong>Delete / Remove</strong></li>
            </ul>
          </div>
        </div>
        <div class="wde-voice-help-footer">
          <small>Click anywhere to close • Voice powered by Web Speech API</small>
        </div>
      </div>
    `;

    return modal;
  }

  private showVoiceFeedback(message: string, type: 'success' | 'error' | 'info'): void {
    const feedback = document.createElement('div');
    feedback.className = `wde-voice-feedback ${type}`;
    feedback.textContent = message;

    document.body.appendChild(feedback);

    setTimeout(() => {
      if (feedback.parentNode) {
        feedback.style.opacity = '0';
        feedback.style.transform = 'translateX(100%)';
        setTimeout(() => feedback.remove(), 300);
      }
    }, 3000);
  }

  // Public API for voice recognition
  isVoiceEnabled(): boolean {
    return this.voiceRecognition !== null;
  }

  isVoiceSupported(): boolean {
    return this.voiceRecognition ? this.voiceRecognition.isSupported() : false;
  }

  isVoiceListening(): boolean {
    return this.voiceRecognition ? this.voiceRecognition.getListening() : false;
  }

  // Voice Panel Management Methods
  private initializeVoicePanel(): void {
    if (!this.voicePanelEl) return;

    this.renderVoicePanel();
  }

  private renderVoicePanel(): void {
    if (!this.voicePanelEl) return;

    const isListening = this.voiceRecognition?.getListening() || false;
    const isSupported = this.voiceRecognition?.isSupported() || false;

    this.voicePanelEl.innerHTML = `
      <div class="wde-voice-panel">
        <div class="wde-voice-status-section">
          <div class="wde-voice-status-indicator ${isListening ? 'listening' : isSupported ? 'ready' : 'disabled'}">
            <div class="wde-voice-status-icon">🎤</div>
            <div class="wde-voice-status-text">
              ${isListening ? 'Listening for commands...' : isSupported ? 'Click microphone button to start listening' : 'Voice recognition not supported'}
            </div>
          </div>
        </div>

        ${this.activeVoiceCommand ? `
        <div class="wde-voice-active-section">
          <div class="wde-voice-section-header">Active Command</div>
          <div class="wde-voice-active-command">
            <div class="wde-voice-command-text">${this.activeVoiceCommand}</div>
            <div class="wde-voice-command-spinner"></div>
          </div>
        </div>
        ` : ''}

        <div class="wde-voice-history-section">
          <div class="wde-voice-section-header">
            Command History
            ${this.voiceCommandHistory.length > 0 ? `
            <button class="wde-voice-clear-btn" onclick="window.webDomEditor?.clearVoiceHistory()">Clear</button>
            ` : ''}
          </div>
          <div class="wde-voice-history-list">
            ${this.voiceCommandHistory.length === 0 ? `
              <div class="wde-voice-history-empty">
                No commands yet. Click the microphone to start!
              </div>
            ` : this.voiceCommandHistory.slice(-10).reverse().map(record => `
              <div class="wde-voice-history-item ${record.status}">
                <div class="wde-voice-history-command">${record.command}</div>
                <div class="wde-voice-history-meta">
                  <span class="wde-voice-history-status">
                    ${record.status === 'success' ? '✓' : record.status === 'error' ? '✗' : '⏳'}
                  </span>
                  <span class="wde-voice-history-time">${this.formatTime(record.timestamp)}</span>
                  ${record.duration ? `<span class="wde-voice-history-duration">${record.duration}ms</span>` : ''}
                </div>
                ${record.details ? `<div class="wde-voice-history-details">${record.details}</div>` : ''}
              </div>
            `).join('')}
          </div>
        </div>

        <div class="wde-voice-stats-section">
          <div class="wde-voice-section-header">Statistics</div>
          <div class="wde-voice-stats">
            <div class="wde-voice-stat">
              <div class="wde-voice-stat-value">${this.voiceCommandHistory.length}</div>
              <div class="wde-voice-stat-label">Total</div>
            </div>
            <div class="wde-voice-stat">
              <div class="wde-voice-stat-value">${this.voiceCommandHistory.filter(r => r.status === 'success').length}</div>
              <div class="wde-voice-stat-label">Success</div>
            </div>
            <div class="wde-voice-stat">
              <div class="wde-voice-stat-value">${this.voiceCommandHistory.filter(r => r.status === 'error').length}</div>
              <div class="wde-voice-stat-label">Failed</div>
            </div>
            ${this.voiceCommandHistory.length > 0 ? `
            <div class="wde-voice-stat">
              <div class="wde-voice-stat-value">${Math.round((this.voiceCommandHistory.filter(r => r.status === 'success').length / this.voiceCommandHistory.length) * 100)}%</div>
              <div class="wde-voice-stat-label">Success Rate</div>
            </div>
            ` : ''}
          </div>
        </div>
      </div>
    `;
  }

  private updateVoicePanel(): void {
    this.renderVoicePanel();
  }

  private addVoiceCommandRecord(record: VoiceCommandRecord): void {
    this.voiceCommandHistory.push(record);

    // Keep only last 50 commands
    if (this.voiceCommandHistory.length > 50) {
      this.voiceCommandHistory = this.voiceCommandHistory.slice(-50);
    }
  }

  private updateVoiceCommandRecord(record: VoiceCommandRecord): void {
    const index = this.voiceCommandHistory.findIndex(r => r.id === record.id);
    if (index >= 0) {
      this.voiceCommandHistory[index] = record;
    }
    this.updateVoicePanel();
  }

  private formatVoiceCommand(command: VoiceCommand): string {
    if (command.action === 'style' && command.styles) {
      const styleStr = command.styles.map(s => `${s.property}: ${s.value}`).join(', ');
      return `style ${styleStr}`;
    }

    if (command.action === 'select' && command.target) {
      return `select ${command.targetType} ${command.target}`;
    }

    if (command.action === 'create' && command.element) {
      return `${command.position} ${command.element}`;
    }

    if (command.action === 'changeType' && command.element) {
      return `change to ${command.element}`;
    }

    if (command.action === 'move' && command.direction) {
      return `move ${command.direction}`;
    }

    return command.action;
  }

  private formatTime(date: Date): string {
    return date.toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    });
  }

  // Public method to clear voice history (called from UI)
  clearVoiceHistory(): void {
    this.voiceCommandHistory = [];
    this.updateVoicePanel();
  }
}
