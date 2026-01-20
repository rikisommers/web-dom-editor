export type ColorChangeHandler = (color: string) => void;

export class ColorPicker {
  private container: HTMLElement;
  private colorInput: HTMLInputElement;
  private textInput: HTMLInputElement;
  private handlers: Set<ColorChangeHandler> = new Set();
  private currentColor = '#000000';

  constructor() {
    this.container = document.createElement('div');
    this.container.className = 'wde-color-picker';

    this.colorInput = document.createElement('input');
    this.colorInput.type = 'color';
    this.colorInput.className = 'wde-color-swatch';

    this.textInput = document.createElement('input');
    this.textInput.type = 'text';
    this.textInput.className = 'wde-color-text wde-input';
    this.textInput.placeholder = '#000000';

    this.container.appendChild(this.colorInput);
    this.container.appendChild(this.textInput);

    this.setupEventListeners();
  }

  private setupEventListeners(): void {
    this.colorInput.addEventListener('input', () => {
      this.currentColor = this.colorInput.value;
      this.textInput.value = this.currentColor;
      this.notifyChange();
    });

    this.textInput.addEventListener('change', () => {
      const value = this.textInput.value.trim();
      if (this.isValidColor(value)) {
        this.currentColor = value;
        this.colorInput.value = this.toHex(value);
        this.notifyChange();
      }
    });
  }

  private isValidColor(value: string): boolean {
    const s = new Option().style;
    s.color = value;
    return s.color !== '';
  }

  private toHex(color: string): string {
    const ctx = document.createElement('canvas').getContext('2d');
    if (!ctx) return '#000000';
    ctx.fillStyle = color;
    return ctx.fillStyle;
  }

  setColor(color: string): void {
    this.currentColor = color;
    this.colorInput.value = this.toHex(color);
    this.textInput.value = color;
  }

  getColor(): string {
    return this.currentColor;
  }

  onChange(handler: ColorChangeHandler): () => void {
    this.handlers.add(handler);
    return () => this.handlers.delete(handler);
  }

  private notifyChange(): void {
    this.handlers.forEach(h => h(this.currentColor));
  }

  getElement(): HTMLElement {
    return this.container;
  }
}
