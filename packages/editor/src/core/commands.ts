import { Command } from './history.js';

export class SetStyleCommand implements Command {
  type = 'setStyle';
  description: string;
  private element: HTMLElement;
  private property: string;
  private newValue: string;
  private oldValue: string;

  constructor(element: HTMLElement, property: string, value: string) {
    this.element = element;
    this.property = property;
    this.newValue = value;
    this.oldValue = element.style.getPropertyValue(property);
    this.description = `Set ${property} to ${value}`;
  }

  execute(): void {
    if (this.newValue) {
      this.element.style.setProperty(this.property, this.newValue);
    } else {
      this.element.style.removeProperty(this.property);
    }
  }

  undo(): void {
    if (this.oldValue) {
      this.element.style.setProperty(this.property, this.oldValue);
    } else {
      this.element.style.removeProperty(this.property);
    }
  }
}

export class SetAttributeCommand implements Command {
  type = 'setAttribute';
  description: string;
  private element: Element;
  private attribute: string;
  private newValue: string | null;
  private oldValue: string | null;

  constructor(element: Element, attribute: string, value: string | null) {
    this.element = element;
    this.attribute = attribute;
    this.newValue = value;
    this.oldValue = element.getAttribute(attribute);
    this.description = `Set ${attribute}`;
  }

  execute(): void {
    if (this.newValue !== null) {
      this.element.setAttribute(this.attribute, this.newValue);
    } else {
      this.element.removeAttribute(this.attribute);
    }
  }

  undo(): void {
    if (this.oldValue !== null) {
      this.element.setAttribute(this.attribute, this.oldValue);
    } else {
      this.element.removeAttribute(this.attribute);
    }
  }
}

export class SetTextContentCommand implements Command {
  type = 'setTextContent';
  description = 'Edit text content';
  private element: Element;
  private newValue: string;
  private oldValue: string;

  constructor(element: Element, value: string) {
    this.element = element;
    this.newValue = value;
    this.oldValue = element.textContent || '';
  }

  execute(): void {
    this.element.textContent = this.newValue;
  }

  undo(): void {
    this.element.textContent = this.oldValue;
  }
}

export class InsertElementCommand implements Command {
  type = 'insertElement';
  description: string;
  private parent: Element;
  private element: Element;
  private referenceNode: Node | null;

  constructor(parent: Element, element: Element, referenceNode: Node | null = null) {
    this.parent = parent;
    this.element = element;
    this.referenceNode = referenceNode;
    this.description = `Insert ${element.tagName.toLowerCase()}`;
  }

  execute(): void {
    this.parent.insertBefore(this.element, this.referenceNode);
  }

  undo(): void {
    this.element.remove();
  }
}

export class RemoveElementCommand implements Command {
  type = 'removeElement';
  description: string;
  private parent: Element;
  private element: Element;
  private nextSibling: Node | null;

  constructor(element: Element) {
    this.element = element;
    this.parent = element.parentElement!;
    this.nextSibling = element.nextSibling;
    this.description = `Remove ${element.tagName.toLowerCase()}`;
  }

  execute(): void {
    this.element.remove();
  }

  undo(): void {
    this.parent.insertBefore(this.element, this.nextSibling);
  }
}

export class MoveElementCommand implements Command {
  type = 'moveElement';
  description = 'Move element';
  private element: Element;
  private oldParent: Element;
  private oldNextSibling: Node | null;
  private newParent: Element;
  private newNextSibling: Node | null;

  constructor(element: Element, newParent: Element, newNextSibling: Node | null = null) {
    this.element = element;
    this.oldParent = element.parentElement!;
    this.oldNextSibling = element.nextSibling;
    this.newParent = newParent;
    this.newNextSibling = newNextSibling;
  }

  execute(): void {
    this.newParent.insertBefore(this.element, this.newNextSibling);
  }

  undo(): void {
    this.oldParent.insertBefore(this.element, this.oldNextSibling);
  }
}

export class DuplicateElementCommand implements Command {
  type = 'duplicateElement';
  description: string;
  private original: Element;
  private clone: Element;

  constructor(element: Element) {
    this.original = element;
    this.clone = element.cloneNode(true) as Element;
    this.description = `Duplicate ${element.tagName.toLowerCase()}`;
  }

  execute(): void {
    this.original.parentElement?.insertBefore(this.clone, this.original.nextSibling);
  }

  undo(): void {
    this.clone.remove();
  }

  getClone(): Element {
    return this.clone;
  }
}

export class WrapElementCommand implements Command {
  type = 'wrapElement';
  description = 'Wrap element';
  private element: Element;
  private wrapper: Element;
  private parent: Element;
  private nextSibling: Node | null;

  constructor(element: Element, wrapperTag: string = 'div') {
    this.element = element;
    this.wrapper = document.createElement(wrapperTag);
    this.parent = element.parentElement!;
    this.nextSibling = element.nextSibling;
  }

  execute(): void {
    this.parent.insertBefore(this.wrapper, this.nextSibling);
    this.wrapper.appendChild(this.element);
  }

  undo(): void {
    this.parent.insertBefore(this.element, this.wrapper);
    this.wrapper.remove();
  }
}

export class UnwrapElementCommand implements Command {
  type = 'unwrapElement';
  description = 'Unwrap element';
  private wrapper: Element;
  private parent: Element;
  private nextSibling: Node | null;
  private children: Node[];

  constructor(wrapper: Element) {
    this.wrapper = wrapper;
    this.parent = wrapper.parentElement!;
    this.nextSibling = wrapper.nextSibling;
    this.children = Array.from(wrapper.childNodes);
  }

  execute(): void {
    this.children.forEach(child => {
      this.parent.insertBefore(child, this.wrapper);
    });
    this.wrapper.remove();
  }

  undo(): void {
    this.children.forEach(child => {
      this.wrapper.appendChild(child);
    });
    this.parent.insertBefore(this.wrapper, this.nextSibling);
  }
}
