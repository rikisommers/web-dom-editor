// Element path system - identifies elements across iframe boundary
export type ElementPath = number[];

export interface ElementRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

export interface ElementInfo {
  path: ElementPath;
  tagName: string;
  id: string;
  className: string;
  rect: ElementRect;
  hasChildren: boolean;
  textContent: string | null;
}

export interface DOMTreeNode {
  path: ElementPath;
  tagName: string;
  id: string;
  className: string;
  children: DOMTreeNode[];
}

export interface ComputedStyles {
  // Size
  width: string;
  height: string;
  // Spacing
  marginTop: string;
  marginRight: string;
  marginBottom: string;
  marginLeft: string;
  paddingTop: string;
  paddingRight: string;
  paddingBottom: string;
  paddingLeft: string;
  // Layout
  display: string;
  position: string;
  // Appearance
  backgroundColor: string;
  color: string;
  opacity: string;
  // Typography
  fontSize: string;
  fontWeight: string;
  textAlign: string;
  // Border
  borderWidth: string;
  borderStyle: string;
  borderColor: string;
  borderRadius: string;
}

export function getElementPath(element: Element): ElementPath {
  const path: ElementPath = [];
  let current: Element | null = element;

  while (current && current !== document.body && current.parentElement) {
    const parent = current.parentElement;
    const children = Array.from(parent.children);
    const index = children.indexOf(current);
    path.unshift(index);
    current = parent;
  }

  return path;
}

export function getElementByPath(path: ElementPath): Element | null {
  let current: Element = document.body;

  for (const index of path) {
    const children = Array.from(current.children);
    if (index >= children.length) {
      return null;
    }
    current = children[index];
  }

  return current;
}

export function getElementInfo(element: Element): ElementInfo {
  const rect = element.getBoundingClientRect();
  const textNode = element.childNodes.length === 1 &&
                   element.firstChild?.nodeType === Node.TEXT_NODE
                   ? element.textContent : null;

  return {
    path: getElementPath(element),
    tagName: element.tagName.toLowerCase(),
    id: element.id || '',
    className: element.className || '',
    rect: {
      top: rect.top,
      left: rect.left,
      width: rect.width,
      height: rect.height
    },
    hasChildren: element.children.length > 0,
    textContent: textNode
  };
}

export function getElementStyles(element: Element): ComputedStyles {
  const computed = window.getComputedStyle(element);
  const htmlElement = element as HTMLElement;

  return {
    width: htmlElement.style.width || 'auto',
    height: htmlElement.style.height || 'auto',
    marginTop: htmlElement.style.marginTop || computed.marginTop,
    marginRight: htmlElement.style.marginRight || computed.marginRight,
    marginBottom: htmlElement.style.marginBottom || computed.marginBottom,
    marginLeft: htmlElement.style.marginLeft || computed.marginLeft,
    paddingTop: htmlElement.style.paddingTop || computed.paddingTop,
    paddingRight: htmlElement.style.paddingRight || computed.paddingRight,
    paddingBottom: htmlElement.style.paddingBottom || computed.paddingBottom,
    paddingLeft: htmlElement.style.paddingLeft || computed.paddingLeft,
    display: htmlElement.style.display || computed.display,
    position: htmlElement.style.position || computed.position,
    backgroundColor: computed.backgroundColor,
    color: computed.color,
    opacity: htmlElement.style.opacity || computed.opacity,
    fontSize: htmlElement.style.fontSize || computed.fontSize,
    fontWeight: htmlElement.style.fontWeight || computed.fontWeight,
    textAlign: htmlElement.style.textAlign || computed.textAlign,
    borderWidth: htmlElement.style.borderWidth || computed.borderWidth,
    borderStyle: htmlElement.style.borderStyle || computed.borderStyle,
    borderColor: computed.borderColor,
    borderRadius: htmlElement.style.borderRadius || computed.borderRadius
  };
}

export function buildDOMTree(root: Element = document.body): DOMTreeNode {
  function buildNode(element: Element, parentPath: ElementPath, index: number): DOMTreeNode {
    const path = [...parentPath, index];
    const children: DOMTreeNode[] = [];

    Array.from(element.children).forEach((child, i) => {
      children.push(buildNode(child, path, i));
    });

    return {
      path,
      tagName: element.tagName.toLowerCase(),
      id: element.id || '',
      className: element.className || '',
      children
    };
  }

  // Root is body, path is empty
  const children: DOMTreeNode[] = [];
  Array.from(root.children).forEach((child, i) => {
    children.push(buildNode(child, [], i));
  });

  return {
    path: [],
    tagName: root.tagName.toLowerCase(),
    id: root.id || '',
    className: root.className || '',
    children
  };
}

export function serializeDocument(): string {
  return '<!DOCTYPE html>\n' + document.documentElement.outerHTML;
}

export function setElementStyle(element: HTMLElement, property: string, value: string): void {
  // Convert CSS property name to camelCase for style object
  const camelProperty = property.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
  (element.style as unknown as Record<string, string>)[camelProperty] = value;
}

export function setElementAttribute(element: Element, name: string, value: string | null): void {
  if (value === null || value === '') {
    element.removeAttribute(name);
  } else {
    element.setAttribute(name, value);
  }
}

export function setTextContent(element: Element, text: string): void {
  element.textContent = text;
}

export function createElement(tagName: string): Element {
  return document.createElement(tagName);
}

export function insertElement(parent: Element, element: Element, beforeIndex: number | null = null): void {
  if (beforeIndex === null || beforeIndex >= parent.children.length) {
    parent.appendChild(element);
  } else {
    parent.insertBefore(element, parent.children[beforeIndex]);
  }
}

export function removeElement(element: Element): void {
  element.remove();
}

export function duplicateElement(element: Element): Element {
  const clone = element.cloneNode(true) as Element;
  element.after(clone);
  return clone;
}

export function wrapElement(element: Element, wrapperTagName: string): Element {
  const wrapper = document.createElement(wrapperTagName);
  element.before(wrapper);
  wrapper.appendChild(element);
  return wrapper;
}

export function unwrapElement(element: Element): void {
  const parent = element.parentElement;
  if (!parent) return;

  while (element.firstChild) {
    element.before(element.firstChild);
  }
  element.remove();
}

export function moveElement(element: Element, newParent: Element, beforeIndex: number | null = null): void {
  if (beforeIndex === null || beforeIndex >= newParent.children.length) {
    newParent.appendChild(element);
  } else {
    newParent.insertBefore(element, newParent.children[beforeIndex]);
  }
}
