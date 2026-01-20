export type PropertyChangeHandler = (property: string, value: string) => void;
export type TextChangeHandler = (value: string) => void;
export type AttributeChangeHandler = (attribute: string, value: string | null) => void;

export class Inspector {
  private container: HTMLElement;
  private element: Element | null = null;
  private propertyChangeHandlers: Set<PropertyChangeHandler> = new Set();
  private textChangeHandlers: Set<TextChangeHandler> = new Set();
  private attributeChangeHandlers: Set<AttributeChangeHandler> = new Set();

  constructor() {
    this.container = document.createElement('div');
    this.container.id = 'wde-inspector';
    this.renderEmpty();
  }

  private renderEmpty(): void {
    this.container.innerHTML = `
      <div class="wde-panel-header">Properties</div>
      <div class="wde-inspector-content">
        <div class="wde-inspector-empty">Select an element to edit its properties</div>
      </div>
    `;
  }

  updateElement(element: Element | null): void {
    this.element = element;
    if (!element) {
      this.renderEmpty();
      return;
    }
    this.render();
  }

  private render(): void {
    if (!this.element) return;

    const computed = window.getComputedStyle(this.element);
    const htmlElement = this.element as HTMLElement;

    this.container.innerHTML = `
      <div class="wde-panel-header">Properties</div>
      <div class="wde-inspector-content">
        <div class="wde-inspector-section">
          <div class="wde-inspector-section-header">Element</div>
          <div class="wde-inspector-row">
            <label>Tag</label>
            <span class="wde-tag-display">${this.element.tagName.toLowerCase()}</span>
          </div>
          <div class="wde-inspector-row">
            <label>ID</label>
            <input type="text" class="wde-input" data-attr="id" value="${this.element.id || ''}">
          </div>
          <div class="wde-inspector-row">
            <label>Class</label>
            <input type="text" class="wde-input" data-attr="class" value="${this.element.className || ''}">
          </div>
        </div>

        ${this.element.childNodes.length === 1 && this.element.firstChild?.nodeType === Node.TEXT_NODE ? `
        <div class="wde-inspector-section">
          <div class="wde-inspector-section-header">Text Content</div>
          <div class="wde-inspector-row full">
            <textarea class="wde-textarea" data-text>${this.element.textContent || ''}</textarea>
          </div>
        </div>
        ` : ''}

        <div class="wde-inspector-section">
          <div class="wde-inspector-section-header">Size</div>
          <div class="wde-inspector-grid">
            <div class="wde-inspector-row">
              <label>W</label>
              <input type="text" class="wde-input" data-style="width" value="${htmlElement.style.width || 'auto'}">
            </div>
            <div class="wde-inspector-row">
              <label>H</label>
              <input type="text" class="wde-input" data-style="height" value="${htmlElement.style.height || 'auto'}">
            </div>
          </div>
        </div>

        <div class="wde-inspector-section">
          <div class="wde-inspector-section-header">Spacing</div>
          <div class="wde-spacing-box">
            <div class="wde-spacing-label">Margin</div>
            <div class="wde-spacing-inputs margin">
              <input type="text" data-style="margin-top" value="${htmlElement.style.marginTop || '0'}" placeholder="T">
              <input type="text" data-style="margin-right" value="${htmlElement.style.marginRight || '0'}" placeholder="R">
              <input type="text" data-style="margin-bottom" value="${htmlElement.style.marginBottom || '0'}" placeholder="B">
              <input type="text" data-style="margin-left" value="${htmlElement.style.marginLeft || '0'}" placeholder="L">
            </div>
            <div class="wde-spacing-inner">
              <div class="wde-spacing-label">Padding</div>
              <div class="wde-spacing-inputs padding">
                <input type="text" data-style="padding-top" value="${htmlElement.style.paddingTop || '0'}" placeholder="T">
                <input type="text" data-style="padding-right" value="${htmlElement.style.paddingRight || '0'}" placeholder="R">
                <input type="text" data-style="padding-bottom" value="${htmlElement.style.paddingBottom || '0'}" placeholder="B">
                <input type="text" data-style="padding-left" value="${htmlElement.style.paddingLeft || '0'}" placeholder="L">
              </div>
            </div>
          </div>
        </div>

        <div class="wde-inspector-section">
          <div class="wde-inspector-section-header">Layout</div>
          <div class="wde-inspector-row">
            <label>Display</label>
            <select class="wde-select" data-style="display">
              <option value="">auto</option>
              <option value="block" ${htmlElement.style.display === 'block' ? 'selected' : ''}>block</option>
              <option value="inline" ${htmlElement.style.display === 'inline' ? 'selected' : ''}>inline</option>
              <option value="inline-block" ${htmlElement.style.display === 'inline-block' ? 'selected' : ''}>inline-block</option>
              <option value="flex" ${htmlElement.style.display === 'flex' ? 'selected' : ''}>flex</option>
              <option value="grid" ${htmlElement.style.display === 'grid' ? 'selected' : ''}>grid</option>
              <option value="none" ${htmlElement.style.display === 'none' ? 'selected' : ''}>none</option>
            </select>
          </div>
          <div class="wde-inspector-row">
            <label>Position</label>
            <select class="wde-select" data-style="position">
              <option value="">auto</option>
              <option value="relative" ${htmlElement.style.position === 'relative' ? 'selected' : ''}>relative</option>
              <option value="absolute" ${htmlElement.style.position === 'absolute' ? 'selected' : ''}>absolute</option>
              <option value="fixed" ${htmlElement.style.position === 'fixed' ? 'selected' : ''}>fixed</option>
              <option value="sticky" ${htmlElement.style.position === 'sticky' ? 'selected' : ''}>sticky</option>
            </select>
          </div>
        </div>

        <div class="wde-inspector-section">
          <div class="wde-inspector-section-header">Appearance</div>
          <div class="wde-inspector-row">
            <label>BG</label>
            <div class="wde-color-input">
              <input type="color" data-style="background-color" value="${this.rgbToHex(computed.backgroundColor)}">
              <input type="text" class="wde-input" data-style="background-color" value="${htmlElement.style.backgroundColor || ''}">
            </div>
          </div>
          <div class="wde-inspector-row">
            <label>Color</label>
            <div class="wde-color-input">
              <input type="color" data-style="color" value="${this.rgbToHex(computed.color)}">
              <input type="text" class="wde-input" data-style="color" value="${htmlElement.style.color || ''}">
            </div>
          </div>
          <div class="wde-inspector-row">
            <label>Opacity</label>
            <input type="range" min="0" max="1" step="0.1" data-style="opacity" value="${htmlElement.style.opacity || '1'}">
            <span class="wde-range-value">${htmlElement.style.opacity || '1'}</span>
          </div>
        </div>

        <div class="wde-inspector-section">
          <div class="wde-inspector-section-header">Typography</div>
          <div class="wde-inspector-row">
            <label>Size</label>
            <input type="text" class="wde-input" data-style="font-size" value="${htmlElement.style.fontSize || ''}">
          </div>
          <div class="wde-inspector-row">
            <label>Weight</label>
            <select class="wde-select" data-style="font-weight">
              <option value="">auto</option>
              <option value="300" ${htmlElement.style.fontWeight === '300' ? 'selected' : ''}>Light</option>
              <option value="400" ${htmlElement.style.fontWeight === '400' ? 'selected' : ''}>Normal</option>
              <option value="500" ${htmlElement.style.fontWeight === '500' ? 'selected' : ''}>Medium</option>
              <option value="600" ${htmlElement.style.fontWeight === '600' ? 'selected' : ''}>Semi Bold</option>
              <option value="700" ${htmlElement.style.fontWeight === '700' ? 'selected' : ''}>Bold</option>
            </select>
          </div>
          <div class="wde-inspector-row">
            <label>Align</label>
            <div class="wde-button-group">
              <button data-style="text-align" data-value="left" class="${htmlElement.style.textAlign === 'left' ? 'active' : ''}" title="Left">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="15" y2="12"/><line x1="3" y1="18" x2="18" y2="18"/>
                </svg>
              </button>
              <button data-style="text-align" data-value="center" class="${htmlElement.style.textAlign === 'center' ? 'active' : ''}" title="Center">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <line x1="3" y1="6" x2="21" y2="6"/><line x1="6" y1="12" x2="18" y2="12"/><line x1="5" y1="18" x2="19" y2="18"/>
                </svg>
              </button>
              <button data-style="text-align" data-value="right" class="${htmlElement.style.textAlign === 'right' ? 'active' : ''}" title="Right">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <line x1="3" y1="6" x2="21" y2="6"/><line x1="9" y1="12" x2="21" y2="12"/><line x1="6" y1="18" x2="21" y2="18"/>
                </svg>
              </button>
            </div>
          </div>
        </div>

        <div class="wde-inspector-section">
          <div class="wde-inspector-section-header">Border</div>
          <div class="wde-inspector-row">
            <label>Width</label>
            <input type="text" class="wde-input" data-style="border-width" value="${htmlElement.style.borderWidth || ''}">
          </div>
          <div class="wde-inspector-row">
            <label>Style</label>
            <select class="wde-select" data-style="border-style">
              <option value="">none</option>
              <option value="solid" ${htmlElement.style.borderStyle === 'solid' ? 'selected' : ''}>solid</option>
              <option value="dashed" ${htmlElement.style.borderStyle === 'dashed' ? 'selected' : ''}>dashed</option>
              <option value="dotted" ${htmlElement.style.borderStyle === 'dotted' ? 'selected' : ''}>dotted</option>
            </select>
          </div>
          <div class="wde-inspector-row">
            <label>Color</label>
            <div class="wde-color-input">
              <input type="color" data-style="border-color" value="${this.rgbToHex(computed.borderColor)}">
              <input type="text" class="wde-input" data-style="border-color" value="${htmlElement.style.borderColor || ''}">
            </div>
          </div>
          <div class="wde-inspector-row">
            <label>Radius</label>
            <input type="text" class="wde-input" data-style="border-radius" value="${htmlElement.style.borderRadius || ''}">
          </div>
        </div>
      </div>
    `;

    this.setupEventListeners();
  }

  private setupEventListeners(): void {
    // Style inputs
    this.container.querySelectorAll('[data-style]').forEach(input => {
      const handleChange = () => {
        const property = (input as HTMLElement).dataset.style!;
        let value: string;

        if (input instanceof HTMLInputElement && input.type === 'range') {
          value = input.value;
          const rangeValue = input.nextElementSibling;
          if (rangeValue) rangeValue.textContent = value;
        } else if (input instanceof HTMLSelectElement) {
          value = input.value;
        } else if (input instanceof HTMLButtonElement) {
          value = input.dataset.value || '';
          // Update button group active state
          input.parentElement?.querySelectorAll('button').forEach(btn => {
            btn.classList.toggle('active', btn === input);
          });
        } else {
          value = (input as HTMLInputElement).value;
        }

        this.propertyChangeHandlers.forEach(h => h(property, value));
      };

      if (input instanceof HTMLButtonElement) {
        input.addEventListener('click', handleChange);
      } else {
        input.addEventListener('change', handleChange);
        input.addEventListener('input', (e) => {
          if ((e.target as HTMLInputElement).type === 'range') {
            handleChange();
          }
        });
      }
    });

    // Attribute inputs
    this.container.querySelectorAll('[data-attr]').forEach(input => {
      input.addEventListener('change', () => {
        const attr = (input as HTMLElement).dataset.attr!;
        const value = (input as HTMLInputElement).value || null;
        this.attributeChangeHandlers.forEach(h => h(attr, value));
      });
    });

    // Text content
    this.container.querySelectorAll('[data-text]').forEach(textarea => {
      textarea.addEventListener('change', () => {
        const value = (textarea as HTMLTextAreaElement).value;
        this.textChangeHandlers.forEach(h => h(value));
      });
    });
  }

  private rgbToHex(rgb: string): string {
    if (!rgb || rgb === 'transparent' || rgb === 'rgba(0, 0, 0, 0)') return '#000000';
    const match = rgb.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)/);
    if (!match) return '#000000';
    const r = parseInt(match[1]).toString(16).padStart(2, '0');
    const g = parseInt(match[2]).toString(16).padStart(2, '0');
    const b = parseInt(match[3]).toString(16).padStart(2, '0');
    return `#${r}${g}${b}`;
  }

  mount(parent: HTMLElement): void {
    parent.appendChild(this.container);
  }

  unmount(): void {
    this.container.remove();
  }

  onPropertyChange(handler: PropertyChangeHandler): () => void {
    this.propertyChangeHandlers.add(handler);
    return () => this.propertyChangeHandlers.delete(handler);
  }

  onTextChange(handler: TextChangeHandler): () => void {
    this.textChangeHandlers.add(handler);
    return () => this.textChangeHandlers.delete(handler);
  }

  onAttributeChange(handler: AttributeChangeHandler): () => void {
    this.attributeChangeHandlers.add(handler);
    return () => this.attributeChangeHandlers.delete(handler);
  }

  getElement(): HTMLElement {
    return this.container;
  }
}
