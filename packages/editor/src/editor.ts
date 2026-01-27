import { Connection, EditorMessage } from './connection.js';
import { SelectionManager } from './core/selection.js';
import { HistoryManager } from './core/history.js';
import { DragDropManager } from './core/drag-drop.js';
import {
  SetStyleCommand,
  SetAttributeCommand,
  SetTextContentCommand,
  InsertElementCommand,
  RemoveElementCommand,
  MoveElementCommand,
  DuplicateElementCommand,
  WrapElementCommand,
  UnwrapElementCommand
} from './core/commands.js';
import { OverlayManager, ResizeHandle } from './ui/overlay.js';
import { Toolbar, ToolbarAction } from './ui/toolbar.js';
import { LayerTree } from './ui/layer-tree.js';
import { Inspector } from './ui/inspector.js';
import { VoiceRecognitionManager, VoiceCommand } from './core/voice-recognition.js';
import { VoiceCommandHandler } from './core/voice-commands.js';

export interface EditorOptions {
  serverUrl?: string;
  filePath?: string;
  enableVoice?: boolean;
}

export class Editor {
  private container: HTMLElement;
  private connection: Connection;
  private selection: SelectionManager;
  private history: HistoryManager;
  private dragDrop: DragDropManager;
  private overlay: OverlayManager;
  private toolbar: Toolbar;
  private layerTree: LayerTree;
  private inspector: Inspector;
  private voiceRecognition: VoiceRecognitionManager | null = null;
  private voiceCommandHandler: VoiceCommandHandler | null = null;

  private resizeStartWidth = 0;
  private resizeStartHeight = 0;
  private resizeHandle: ResizeHandle | null = null;
  private resizeElement: HTMLElement | null = null;

  private filePath: string | null = null;
  private saveTimeout: number | null = null;
  private saveDebounceMs = 300;

  constructor(options: EditorOptions = {}) {
    this.connection = new Connection(options.serverUrl);
    this.selection = new SelectionManager();
    this.history = new HistoryManager();
    this.dragDrop = new DragDropManager();
    this.overlay = new OverlayManager();
    this.toolbar = new Toolbar();
    this.layerTree = new LayerTree();
    this.inspector = new Inspector();

    // Initialize voice recognition if enabled
    if (options.enableVoice !== false) {
      this.voiceRecognition = new VoiceRecognitionManager();
      this.voiceCommandHandler = new VoiceCommandHandler(this.selection, this.history);
    }

    this.filePath = options.filePath || null;

    // Create main container
    this.container = document.createElement('div');
    this.container.id = 'wde-editor';

    this.setupUI();
    this.setupEventListeners();
    this.setupKeyboardShortcuts();
    this.setupVoiceRecognition();
  }

  private setupUI(): void {
    // Create layout structure
    this.container.innerHTML = `
      <div id="wde-header"></div>
      <div id="wde-body">
        <div id="wde-left-panel"></div>
        <div id="wde-canvas"></div>
        <div id="wde-right-panel"></div>
      </div>
    `;

    // Mount components
    const header = this.container.querySelector('#wde-header') as HTMLElement;
    const leftPanel = this.container.querySelector('#wde-left-panel') as HTMLElement;
    const rightPanel = this.container.querySelector('#wde-right-panel') as HTMLElement;

    this.toolbar.mount(header);
    this.layerTree.mount(leftPanel);
    this.inspector.mount(rightPanel);
  }

  private setupEventListeners(): void {
    // Set editor root for components
    this.selection.setEditorRoot(this.container);
    this.dragDrop.setEditorRoot(this.container);
    this.layerTree.setEditorRoot(this.container);

    // Selection changes
    this.selection.onChange((elements) => {
      this.overlay.updateSelections(elements);
      this.layerTree.updateSelection(elements);
      this.inspector.updateElement(elements[0] || null);
    });

    // History changes
    this.history.onChange((canUndo, canRedo) => {
      this.toolbar.updateHistoryButtons(canUndo, canRedo);
    });

    // Toolbar actions
    this.toolbar.onAction(async (action) => await this.handleToolbarAction(action));

    // Layer tree selection
    this.layerTree.onSelect((element) => {
      this.selection.select(element);
    });

    // Layer tree drag
    this.layerTree.onDrag((element, target, position) => {
      this.handleElementMove(element, target, position);
    });

    // Inspector changes
    this.inspector.onPropertyChange((property, value) => {
      const element = this.selection.getFirstSelected() as HTMLElement;
      if (element) {
        const cmd = new SetStyleCommand(element, property, value);
        this.history.execute(cmd);
        this.scheduleSave();
      }
    });

    this.inspector.onTextChange((value) => {
      const element = this.selection.getFirstSelected();
      if (element) {
        const cmd = new SetTextContentCommand(element, value);
        this.history.execute(cmd);
        this.scheduleSave();
      }
    });

    this.inspector.onAttributeChange((attr, value) => {
      const element = this.selection.getFirstSelected();
      if (element) {
        const cmd = new SetAttributeCommand(element, attr, value);
        this.history.execute(cmd);
        this.scheduleSave();
      }
    });

    // Overlay resize
    this.overlay.onResizeStart((handle, element) => {
      this.resizeHandle = handle;
      this.resizeElement = element as HTMLElement;
      const rect = element.getBoundingClientRect();
      this.resizeStartWidth = rect.width;
      this.resizeStartHeight = rect.height;
    });

    this.overlay.onResizeMove((dx, dy) => {
      if (!this.resizeElement || !this.resizeHandle) return;
      this.handleResize(dx, dy);
    });

    this.overlay.onResizeEnd(() => {
      this.resizeHandle = null;
      this.resizeElement = null;
      this.scheduleSave();
    });

    // Drag drop
    this.dragDrop.onDropIndicator((target) => {
      if (target) {
        this.overlay.showDropIndicator(target);
      } else {
        this.overlay.hideDropIndicator();
      }
    });

    this.dragDrop.onDragEnd((target) => {
      if (target) {
        const element = this.dragDrop.getDraggedElement();
        if (element) {
          this.handleElementMove(element, target.element, target.position);
        }
      }
    });

    // Canvas click handling
    document.addEventListener('click', (e) => this.handleCanvasClick(e), true);
    document.addEventListener('mousemove', (e) => this.handleCanvasMouseMove(e));
    document.addEventListener('mousedown', (e) => this.handleCanvasMouseDown(e));
    document.addEventListener('mouseup', () => this.handleCanvasMouseUp());

    // Connection messages
    this.connection.onMessage((message) => this.handleServerMessage(message));

    // Scroll/resize handlers
    window.addEventListener('scroll', () => this.overlay.refresh(), true);
    window.addEventListener('resize', () => this.overlay.refresh());

    // MutationObserver for DOM changes
    const observer = new MutationObserver(() => {
      this.layerTree.refresh();
      this.overlay.refresh();
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }

  private setupKeyboardShortcuts(): void {
    document.addEventListener('keydown', async (e) => {
      // Ignore if typing in input
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }

      // Ignore if inside editor UI
      if (this.container.contains(e.target as Node)) {
        return;
      }

      const key = e.key.toLowerCase();
      const ctrl = e.ctrlKey || e.metaKey;

      // Undo/Redo
      if (ctrl && key === 'z' && !e.shiftKey) {
        e.preventDefault();
        this.history.undo();
        this.overlay.refresh();
      } else if (ctrl && (key === 'y' || (key === 'z' && e.shiftKey))) {
        e.preventDefault();
        this.history.redo();
        this.overlay.refresh();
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
        await this.handleToolbarAction('select');
      }

      // Escape - deselect
      else if (key === 'escape') {
        this.selection.clear();
      }

      // Arrow keys - navigate selection
      else if (key === 'arrowup' && e.altKey) {
        e.preventDefault();
        this.selection.selectParent();
      } else if (key === 'arrowdown' && e.altKey) {
        e.preventDefault();
        this.selection.selectFirstChild();
      } else if (key === 'arrowleft' && e.altKey) {
        e.preventDefault();
        this.selection.selectPreviousSibling();
      } else if (key === 'arrowright' && e.altKey) {
        e.preventDefault();
        this.selection.selectNextSibling();
      }
    });
  }

  private handleCanvasClick(e: MouseEvent): void {
    const target = e.target as Element;

    // Ignore clicks on editor UI
    if (this.container.contains(target)) return;
    if (this.overlay.getContainer().contains(target)) return;

    // Check current tool
    const tool = this.toolbar.getCurrentTool();

    if (tool === 'select') {
      if (e.shiftKey) {
        this.selection.toggle(target);
      } else {
        this.selection.select(target);
      }
    } else if (tool.startsWith('create-')) {
      e.preventDefault();
      e.stopPropagation();
      const tagName = tool.replace('create-', '').toUpperCase();
      this.createElement(tagName, target);
    }
  }

  private handleCanvasMouseMove(e: MouseEvent): void {
    const target = e.target as Element;

    // Ignore editor UI
    if (this.container.contains(target)) {
      this.overlay.hideHover();
      return;
    }
    if (this.overlay.getContainer().contains(target)) return;

    // Handle drag
    if (this.dragDrop.isDragging()) {
      this.dragDrop.moveDrag(e.clientX, e.clientY);
      return;
    }

    // Show hover overlay
    if (!this.selection.isSelected(target)) {
      this.overlay.showHover(target);
    } else {
      this.overlay.hideHover();
    }
  }

  private handleCanvasMouseDown(e: MouseEvent): void {
    const target = e.target as Element;

    // Start drag if clicking on selected element
    if (this.selection.isSelected(target) && !this.overlay.isResizing()) {
      this.dragDrop.startDrag(target, e.clientX, e.clientY);
    }
  }

  private handleCanvasMouseUp(): void {
    if (this.dragDrop.isDragging()) {
      this.dragDrop.endDrag();
    }
  }

  private async handleToolbarAction(action: ToolbarAction): Promise<void> {
    switch (action) {
      case 'undo':
        this.history.undo();
        this.overlay.refresh();
        break;
      case 'redo':
        this.history.redo();
        this.overlay.refresh();
        break;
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
      case 'voice-toggle':
        await this.toggleVoiceRecognition();
        break;
      case 'voice-help':
        this.showVoiceHelp();
        break;
      // create-* and select handled by click
    }
  }

  private handleResize(dx: number, dy: number): void {
    if (!this.resizeElement || !this.resizeHandle) return;

    let newWidth = this.resizeStartWidth;
    let newHeight = this.resizeStartHeight;

    // Calculate new dimensions based on handle
    if (this.resizeHandle.includes('e')) {
      newWidth = this.resizeStartWidth + dx;
    }
    if (this.resizeHandle.includes('w')) {
      newWidth = this.resizeStartWidth - dx;
    }
    if (this.resizeHandle.includes('s')) {
      newHeight = this.resizeStartHeight + dy;
    }
    if (this.resizeHandle.includes('n')) {
      newHeight = this.resizeStartHeight - dy;
    }

    // Apply dimensions
    if (newWidth > 0) {
      this.resizeElement.style.width = `${newWidth}px`;
    }
    if (newHeight > 0) {
      this.resizeElement.style.height = `${newHeight}px`;
    }

    this.overlay.refresh();
  }

  private handleElementMove(
    element: Element,
    target: Element,
    position: 'before' | 'after' | 'inside'
  ): void {
    let newParent: Element;
    let nextSibling: Node | null;

    if (position === 'inside') {
      newParent = target;
      nextSibling = null;
    } else if (position === 'before') {
      newParent = target.parentElement!;
      nextSibling = target;
    } else {
      newParent = target.parentElement!;
      nextSibling = target.nextSibling;
    }

    const cmd = new MoveElementCommand(element, newParent, nextSibling);
    this.history.execute(cmd);
    this.scheduleSave();
    this.overlay.refresh();
  }

  private createElement(tagName: string, target: Element): void {
    const element = document.createElement(tagName);

    // Add default content/attributes
    switch (tagName) {
      case 'DIV':
        element.textContent = 'New div';
        element.style.padding = '16px';
        element.style.backgroundColor = '#f0f0f0';
        break;
      case 'SPAN':
        element.textContent = 'New span';
        break;
      case 'P':
        element.textContent = 'New paragraph';
        break;
      case 'H1':
        element.textContent = 'New heading';
        break;
      case 'IMG':
        element.setAttribute('src', 'https://via.placeholder.com/150');
        element.setAttribute('alt', 'Placeholder');
        break;
      case 'A':
        element.textContent = 'New link';
        element.setAttribute('href', '#');
        break;
      case 'BUTTON':
        element.textContent = 'Button';
        break;
    }

    const cmd = new InsertElementCommand(target, element);
    this.history.execute(cmd);
    this.selection.select(element);
    this.scheduleSave();
  }

  private deleteSelected(): void {
    const selected = this.selection.getSelected();
    if (selected.length === 0) return;

    selected.forEach((element) => {
      if (element.parentElement) {
        const cmd = new RemoveElementCommand(element);
        this.history.execute(cmd);
      }
    });

    this.selection.clear();
    this.scheduleSave();
  }

  private duplicateSelected(): void {
    const element = this.selection.getFirstSelected();
    if (!element) return;

    const cmd = new DuplicateElementCommand(element);
    this.history.execute(cmd);
    this.selection.select(cmd.getClone());
    this.scheduleSave();
  }

  private wrapSelected(): void {
    const element = this.selection.getFirstSelected();
    if (!element) return;

    const cmd = new WrapElementCommand(element, 'div');
    this.history.execute(cmd);
    this.scheduleSave();
  }

  private unwrapSelected(): void {
    const element = this.selection.getFirstSelected();
    if (!element || element.children.length === 0) return;

    const cmd = new UnwrapElementCommand(element);
    this.history.execute(cmd);
    this.selection.clear();
    this.scheduleSave();
  }

  private handleServerMessage(message: EditorMessage): void {
    switch (message.type) {
      case 'file-loaded':
        console.log('[WebDomEditor] File loaded from server');
        break;
      case 'file-changed':
        console.log('[WebDomEditor] File changed externally');
        // Could prompt user or auto-reload
        break;
      case 'save-success':
        console.log('[WebDomEditor] File saved');
        break;
      case 'save-error':
        console.error('[WebDomEditor] Save failed:', message.payload);
        break;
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

  private save(): void {
    if (!this.connection.isConnected) return;

    // Get the document HTML excluding editor UI
    const clone = document.documentElement.cloneNode(true) as HTMLElement;
    const editorUI = clone.querySelector('#wde-editor');
    editorUI?.remove();
    const overlayContainer = clone.querySelector('#wde-overlay-container');
    overlayContainer?.remove();

    // Remove any editor-injected scripts/styles
    clone.querySelectorAll('[data-wde-injected]').forEach(el => el.remove());

    const html = clone.outerHTML;

    this.connection.send({
      type: 'save',
      payload: {
        path: this.filePath,
        content: `<!DOCTYPE html>\n${html}`
      }
    });
  }

  async mount(): Promise<void> {
    document.body.appendChild(this.container);
    this.overlay.mount();
    this.layerTree.buildTree();

    // Try to connect to server
    try {
      await this.connection.connect();
      if (this.filePath) {
        this.connection.send({
          type: 'load',
          payload: { path: this.filePath }
        });
      }
    } catch (error) {
      console.warn('[WebDomEditor] Could not connect to server. Running in standalone mode.');
    }
  }

  unmount(): void {
    this.container.remove();
    this.overlay.unmount();
    this.connection.disconnect();
  }

  getSelection(): SelectionManager {
    return this.selection;
  }

  getHistory(): HistoryManager {
    return this.history;
  }

  // Voice Recognition Methods
  private setupVoiceRecognition(): void {
    if (!this.voiceRecognition || !this.voiceCommandHandler) return;

    // Handle voice commands
    this.voiceRecognition.onCommand((command: VoiceCommand) => {
      this.handleVoiceCommand(command);
    });

    // Handle voice status changes
    this.voiceRecognition.onStatusChange((listening: boolean) => {
      this.toolbar.updateVoiceStatus(listening);
    });

    // Handle voice errors
    this.voiceRecognition.onError((error: string) => {
      this.showVoiceFeedback(error, 'error');
    });
  }

  private handleVoiceCommand(command: VoiceCommand): void {
    if (!this.voiceCommandHandler) return;

    try {
      const result = this.voiceCommandHandler.executeCommand(command);

      if (result) {
        this.showVoiceFeedback(`Executed: ${command.action}`, 'success');
        this.scheduleSave();
        this.overlay.refresh();
      } else {
        this.showVoiceFeedback(`Failed to execute: ${command.action}`, 'error');
      }
    } catch (error) {
      console.error('[Editor] Voice command error:', error);
      this.showVoiceFeedback(`Error executing command: ${error}`, 'error');
    }
  }

  private async toggleVoiceRecognition(): Promise<void> {
    if (!this.voiceRecognition) return;

    if (this.voiceRecognition.getListening()) {
      this.voiceRecognition.stop();
      this.showVoiceFeedback('Voice recognition stopped', 'info');
    } else {
      await this.voiceRecognition.start();
      this.showVoiceFeedback('Voice recognition started - say a command', 'info');
    }
  }

  private showVoiceHelp(): void {
    this.toolbar.showVoiceHelp();
  }

  private showVoiceFeedback(message: string, type: 'success' | 'error' | 'info'): void {
    const feedback = document.createElement('div');
    feedback.className = `wde-voice-feedback ${type}`;
    feedback.textContent = message;

    document.body.appendChild(feedback);

    // Auto-remove after 3 seconds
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
}
