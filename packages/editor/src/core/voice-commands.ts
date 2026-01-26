import type { VoiceCommand } from './voice-recognition.js';
import type { SelectionManager } from './selection.js';
import type { HistoryManager } from './history.js';
import { Command } from './history.js';
import {
  InsertElementCommand,
  RemoveElementCommand,
  MoveElementCommand,
  SetStyleCommand,
  SetAttributeCommand
} from './commands.js';

export class ChangeElementTypeCommand implements Command {
  type = 'changeElementType';
  description: string;
  private element: Element;
  private newTagName: string;
  private oldElement: Element;
  private parent: Element;
  private nextSibling: Node | null;

  constructor(element: Element, newTagName: string) {
    this.element = element;
    this.newTagName = newTagName.toUpperCase();
    this.oldElement = element;
    this.parent = element.parentElement!;
    this.nextSibling = element.nextSibling;
    this.description = `Change ${element.tagName.toLowerCase()} to ${newTagName}`;
  }

  execute(): void {
    const newElement = document.createElement(this.newTagName);

    // Copy attributes
    for (const attr of this.oldElement.attributes) {
      newElement.setAttribute(attr.name, attr.value);
    }

    // Copy children
    while (this.oldElement.firstChild) {
      newElement.appendChild(this.oldElement.firstChild);
    }

    // Copy text content if no children
    if (newElement.children.length === 0 && this.oldElement.textContent) {
      newElement.textContent = this.oldElement.textContent;
    }

    // Replace in DOM
    this.parent.insertBefore(newElement, this.nextSibling);
    this.oldElement.remove();

    // Update reference for undo
    this.element = newElement;
  }

  undo(): void {
    // Replace new element with original
    this.parent.insertBefore(this.oldElement, this.element);
    this.element.remove();
    this.element = this.oldElement;
  }

  getNewElement(): Element {
    return this.element;
  }
}

export class AppendElementCommand implements Command {
  type = 'appendElement';
  description: string;
  private parent: Element;
  private element: Element;

  constructor(parent: Element, tagName: string) {
    this.parent = parent;
    this.element = this.createDefaultElement(tagName);
    this.description = `Append ${tagName}`;
  }

  private createDefaultElement(tagName: string): Element {
    const element = document.createElement(tagName.toUpperCase());

    switch (tagName.toLowerCase()) {
      case 'div':
        element.textContent = 'New div';
        (element as HTMLElement).style.padding = '16px';
        (element as HTMLElement).style.backgroundColor = '#f0f0f0';
        break;
      case 'span':
        element.textContent = 'New span';
        break;
      case 'p':
        element.textContent = 'New paragraph';
        break;
      case 'h1':
        element.textContent = 'New heading';
        break;
      case 'button':
        element.textContent = 'Button';
        break;
      case 'img':
        element.setAttribute('src', 'https://via.placeholder.com/150');
        element.setAttribute('alt', 'Placeholder');
        break;
      case 'a':
        element.textContent = 'New link';
        element.setAttribute('href', '#');
        break;
      default:
        element.textContent = `New ${tagName}`;
    }

    return element;
  }

  execute(): void {
    this.parent.appendChild(this.element);
  }

  undo(): void {
    this.element.remove();
  }

  getElement(): Element {
    return this.element;
  }
}

export class PrependElementCommand implements Command {
  type = 'prependElement';
  description: string;
  private parent: Element;
  private element: Element;

  constructor(parent: Element, tagName: string) {
    this.parent = parent;
    this.element = this.createDefaultElement(tagName);
    this.description = `Prepend ${tagName}`;
  }

  private createDefaultElement(tagName: string): Element {
    const element = document.createElement(tagName.toUpperCase());

    switch (tagName.toLowerCase()) {
      case 'div':
        element.textContent = 'New div';
        (element as HTMLElement).style.padding = '16px';
        (element as HTMLElement).style.backgroundColor = '#f0f0f0';
        break;
      case 'span':
        element.textContent = 'New span';
        break;
      case 'p':
        element.textContent = 'New paragraph';
        break;
      case 'h1':
        element.textContent = 'New heading';
        break;
      case 'button':
        element.textContent = 'Button';
        break;
      case 'img':
        element.setAttribute('src', 'https://via.placeholder.com/150');
        element.setAttribute('alt', 'Placeholder');
        break;
      case 'a':
        element.textContent = 'New link';
        element.setAttribute('href', '#');
        break;
      default:
        element.textContent = `New ${tagName}`;
    }

    return element;
  }

  execute(): void {
    this.parent.insertBefore(this.element, this.parent.firstChild);
  }

  undo(): void {
    this.element.remove();
  }

  getElement(): Element {
    return this.element;
  }
}

export class VoiceCommandHandler {
  private selection: SelectionManager;
  private history: HistoryManager;

  constructor(selection: SelectionManager, history: HistoryManager) {
    this.selection = selection;
    this.history = history;
  }

  executeCommand(command: VoiceCommand): Element | null {
    switch (command.action) {
      case 'select':
        return this.handleSelectCommand(command);
      case 'create':
        return this.handleCreateCommand(command);
      case 'changeType':
        return this.handleChangeTypeCommand(command);
      case 'move':
        return this.handleMoveCommand(command);
      case 'delete':
        return this.handleDeleteCommand(command);
      case 'style':
        return this.handleStyleCommand(command);
      default:
        console.warn('[VoiceCommands] Unknown command:', command);
        return null;
    }
  }

  private handleSelectCommand(command: VoiceCommand): Element | null {
    if (!command.target || !command.targetType) return null;

    let element: Element | null = null;

    switch (command.targetType) {
      case 'id':
        element = document.getElementById(command.target);
        break;
      case 'class':
        element = document.getElementsByClassName(command.target)[0] || null;
        break;
      case 'tag':
        element = document.getElementsByTagName(command.target)[0] || null;
        break;
    }

    if (element) {
      this.selection.select(element);
      return element;
    }

    console.warn(`[VoiceCommands] Element not found: ${command.targetType} "${command.target}"`);
    return null;
  }

  private handleCreateCommand(command: VoiceCommand): Element | null {
    const parent = this.getTargetElement(command) || document.body;
    if (!command.element) return null;

    let cmd: Command;

    if (command.position === 'append') {
      cmd = new AppendElementCommand(parent, command.element);
    } else if (command.position === 'prepend') {
      cmd = new PrependElementCommand(parent, command.element);
    } else {
      // Default to append
      cmd = new AppendElementCommand(parent, command.element);
    }

    this.history.execute(cmd);

    const newElement = (cmd as any).getElement();
    if (newElement) {
      this.selection.select(newElement);
    }

    return newElement;
  }

  private handleChangeTypeCommand(command: VoiceCommand): Element | null {
    const element = this.getTargetElement(command);
    if (!element || !command.element) return null;

    const cmd = new ChangeElementTypeCommand(element, command.element);
    this.history.execute(cmd);

    const newElement = cmd.getNewElement();
    if (newElement) {
      this.selection.select(newElement);
    }

    return newElement;
  }

  private handleMoveCommand(command: VoiceCommand): Element | null {
    const element = this.getTargetElement(command);
    if (!element) return null;

    let targetElement: Element | null = null;
    let newParent: Element;
    let nextSibling: Node | null = null;

    if (command.direction === 'up') {
      targetElement = element.previousElementSibling;
      if (targetElement) {
        newParent = element.parentElement!;
        nextSibling = targetElement;
      }
    } else if (command.direction === 'down') {
      targetElement = element.nextElementSibling;
      if (targetElement) {
        newParent = element.parentElement!;
        nextSibling = targetElement.nextSibling;
      }
    }

    if (!targetElement) {
      console.warn('[VoiceCommands] No valid move target found');
      return null;
    }

    const cmd = new MoveElementCommand(element, newParent!, nextSibling);
    this.history.execute(cmd);

    return element;
  }

  private handleDeleteCommand(command: VoiceCommand): Element | null {
    const element = this.getTargetElement(command);
    if (!element || !element.parentElement) return null;

    const cmd = new RemoveElementCommand(element);
    this.history.execute(cmd);
    this.selection.clear();

    return null;
  }

  private handleStyleCommand(command: VoiceCommand): Element | null {
    const element = this.getTargetElement(command) as HTMLElement;
    if (!element || !command.styles) return null;

    // Apply multiple styles in a single command for undo/redo
    const styleCommands: SetStyleCommand[] = [];

    for (const style of command.styles) {
      const oldValue = element.style.getPropertyValue(style.property) || '';
      const cmd = new SetStyleCommand(element, style.property, style.value);
      styleCommands.push(cmd);
      this.history.execute(cmd);
    }

    return element;
  }

  private getTargetElement(command: VoiceCommand): Element | null {
    switch (command.targetType) {
      case 'current':
        return this.selection.getFirstSelected();
      case 'id':
        return command.target ? document.getElementById(command.target) : null;
      case 'class':
        return command.target ? document.getElementsByClassName(command.target)[0] || null : null;
      case 'tag':
        return command.target ? document.getElementsByTagName(command.target)[0] || null : null;
      default:
        return null;
    }
  }

  // Helper method to get available voice commands for help
  getAvailableCommands(): string[] {
    return [
      'Select element by id [name]',
      'Target class name [name]',
      'Append [div|span|paragraph|button|heading|image|link]',
      'Prepend [div|span|paragraph|button|heading|image|link]',
      'Change to [div|span|paragraph|button|heading|image|link]',
      'Make this a [div|span|paragraph|button|heading|image|link]',
      'Move up',
      'Move down',
      'Delete',
      'Remove',
      'Style [property] [value]',
      'Style [prop1] [val1] [prop2] [val2]',
      'Style background red',
      'Style padding 20px color white',
      'Style border 1px solid black'
    ];
  }
}