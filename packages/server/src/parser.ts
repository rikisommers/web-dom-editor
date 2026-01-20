import * as parse5 from 'parse5';

type Document = parse5.DefaultTreeAdapterMap['document'];
type Element = parse5.DefaultTreeAdapterMap['element'];
type ParentNode = parse5.DefaultTreeAdapterMap['parentNode'];
type ChildNode = parse5.DefaultTreeAdapterMap['childNode'];
type TextNode = parse5.DefaultTreeAdapterMap['textNode'];

export interface ParsedDocument {
  doctype: string;
  html: Document;
}

export function parseHTML(content: string): ParsedDocument {
  const document = parse5.parse(content);
  const doctype = content.match(/<!DOCTYPE[^>]*>/i)?.[0] || '<!DOCTYPE html>';

  return {
    doctype,
    html: document
  };
}

export function serializeHTML(document: ParsedDocument): string {
  const html = parse5.serialize(document.html);
  return `${document.doctype}\n${html}`;
}

export function findElementByPath(
  document: Document,
  path: number[]
): Element | null {
  let current: Document | Element = document;

  for (const index of path) {
    if (!('childNodes' in current)) return null;
    const parent = current as ParentNode;
    const elements: Element[] = [];
    for (const node of parent.childNodes) {
      if ('tagName' in node) {
        elements.push(node as Element);
      }
    }
    if (index >= elements.length) return null;
    current = elements[index];
  }

  return current as Element;
}

export function setElementAttribute(
  element: Element,
  name: string,
  value: string | null
): void {
  const attr = element.attrs.find(a => a.name === name);

  if (value === null) {
    if (attr) {
      element.attrs = element.attrs.filter(a => a.name !== name);
    }
  } else if (attr) {
    attr.value = value;
  } else {
    element.attrs.push({ name, value });
  }
}

export function getElementAttribute(
  element: Element,
  name: string
): string | null {
  const attr = element.attrs.find(a => a.name === name);
  return attr ? attr.value : null;
}

export function updateInlineStyle(
  element: Element,
  property: string,
  value: string
): void {
  let style = getElementAttribute(element, 'style') || '';

  // Parse existing styles
  const styles = new Map<string, string>();
  style.split(';').forEach(part => {
    const [prop, val] = part.split(':').map(s => s.trim());
    if (prop && val) {
      styles.set(prop, val);
    }
  });

  // Update or remove property
  if (value) {
    styles.set(property, value);
  } else {
    styles.delete(property);
  }

  // Serialize back
  const newStyle = Array.from(styles.entries())
    .map(([prop, val]) => `${prop}: ${val}`)
    .join('; ');

  if (newStyle) {
    setElementAttribute(element, 'style', newStyle);
  } else {
    setElementAttribute(element, 'style', null);
  }
}

export function setTextContent(
  element: Element,
  text: string
): void {
  // Remove all child nodes
  element.childNodes = [];

  // Add text node
  const textNode = {
    nodeName: '#text',
    value: text,
    parentNode: element
  } as TextNode;
  element.childNodes.push(textNode);
}

export function createElement(
  tagName: string,
  attrs: { name: string; value: string }[] = []
): Element {
  return {
    nodeName: tagName,
    tagName,
    attrs,
    namespaceURI: 'http://www.w3.org/1999/xhtml' as const,
    childNodes: [],
    parentNode: null
  } as Element;
}

export function insertElement(
  parent: ParentNode,
  element: Element,
  index: number | null = null
): void {
  (element as { parentNode: ParentNode }).parentNode = parent;

  if (index === null || index >= parent.childNodes.length) {
    parent.childNodes.push(element as ChildNode);
  } else {
    parent.childNodes.splice(index, 0, element as ChildNode);
  }
}

export function removeElement(element: Element): void {
  const parent = element.parentNode as ParentNode | null;
  if (!parent) return;

  const index = parent.childNodes.indexOf(element as ChildNode);
  if (index !== -1) {
    parent.childNodes.splice(index, 1);
  }
}

export function moveElement(
  element: Element,
  newParent: ParentNode,
  index: number | null = null
): void {
  removeElement(element);
  insertElement(newParent, element, index);
}
