export interface VoiceCommand {
  action: string;
  target?: string;
  targetType?: 'id' | 'class' | 'tag' | 'current';
  element?: string;
  position?: 'before' | 'after' | 'inside' | 'append' | 'prepend';
  direction?: 'up' | 'down';
  styles?: Array<{ property: string; value: string }>;
}

export interface VoiceRecognitionConfig {
  language?: string;
  continuous?: boolean;
  interimResults?: boolean;
  maxAlternatives?: number;
  confidenceThreshold?: number;
}

export type VoiceCommandHandler = (command: VoiceCommand) => void;
export type VoiceErrorHandler = (error: string) => void;
export type VoiceStatusHandler = (listening: boolean) => void;

export class VoiceRecognitionManager {
  private recognition: SpeechRecognition | null = null;
  private isSupported = false;
  private isListening = false;
  private config: Required<VoiceRecognitionConfig>;

  private commandHandlers: Set<VoiceCommandHandler> = new Set();
  private errorHandlers: Set<VoiceErrorHandler> = new Set();
  private statusHandlers: Set<VoiceStatusHandler> = new Set();

  constructor(config: VoiceRecognitionConfig = {}) {
    this.config = {
      language: config.language || 'en-US',
      continuous: config.continuous ?? true,
      interimResults: config.interimResults ?? false,
      maxAlternatives: config.maxAlternatives || 1,
      confidenceThreshold: config.confidenceThreshold || 0.7
    };

    this.initialize();
  }

  private initialize(): void {
    // Check for browser support
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;

    if (!SpeechRecognition) {
      this.isSupported = false;
      console.warn('[VoiceRecognition] Speech recognition not supported');
      return;
    }

    this.isSupported = true;
    this.recognition = new SpeechRecognition();
    this.setupRecognition();
  }

  private setupRecognition(): void {
    if (!this.recognition) return;

    this.recognition.continuous = this.config.continuous;
    this.recognition.interimResults = this.config.interimResults;
    this.recognition.maxAlternatives = this.config.maxAlternatives;
    this.recognition.lang = this.config.language;

    this.recognition.onstart = () => {
      this.isListening = true;
      this.notifyStatusChange();
      console.log('[VoiceRecognition] Listening started');
    };

    this.recognition.onend = () => {
      this.isListening = false;
      this.notifyStatusChange();
      console.log('[VoiceRecognition] Listening ended');

      // Auto-restart if continuous mode and not manually stopped
      if (this.config.continuous && this.isSupported) {
        setTimeout(() => this.start(), 100);
      }
    };

    this.recognition.onresult = (event) => {
      this.handleResults(event);
    };

    this.recognition.onerror = (event) => {
      this.handleError(event.error);
    };

    this.recognition.onnomatch = () => {
      this.notifyError('No speech was recognized');
    };
  }

  private handleResults(event: SpeechRecognitionEvent): void {
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const result = event.results[i];

      if (result.isFinal) {
        const transcript = result[0].transcript.trim().toLowerCase();
        const confidence = result[0].confidence;

        console.log(`[VoiceRecognition] Transcript: "${transcript}" (confidence: ${confidence})`);

        if (confidence >= this.config.confidenceThreshold) {
          const command = this.parseCommand(transcript);
          if (command) {
            this.notifyCommand(command);
          }
        } else {
          this.notifyError(`Low confidence speech recognition: ${confidence}`);
        }
      }
    }
  }

  private parseCommand(transcript: string): VoiceCommand | null {
    const words = transcript.split(' ');

    // Target context commands
    if (transcript.includes('select') || transcript.includes('target')) {
      return this.parseTargetCommand(transcript);
    }

    // Element creation commands
    if (transcript.includes('append') || transcript.includes('add')) {
      return this.parseCreateCommand(transcript, 'append');
    }

    if (transcript.includes('prepend') || transcript.includes('insert before')) {
      return this.parseCreateCommand(transcript, 'prepend');
    }

    // Element type change commands
    if (transcript.includes('change to') || transcript.includes('make this')) {
      return this.parseChangeTypeCommand(transcript);
    }

    // Element ordering commands
    if (transcript.includes('move')) {
      return this.parseMoveCommand(transcript);
    }

    // CSS styling commands
    if (transcript.includes('style')) {
      return this.parseStyleCommand(transcript);
    }

    // Delete command
    if (transcript.includes('delete') || transcript.includes('remove')) {
      return { action: 'delete', targetType: 'current' };
    }

    return null;
  }

  private parseTargetCommand(transcript: string): VoiceCommand | null {
    // "select element by id header" or "target class name button"
    if (transcript.includes('by id')) {
      const match = transcript.match(/(?:by id|id)\s+(\w+)/);
      if (match) {
        return {
          action: 'select',
          targetType: 'id',
          target: match[1]
        };
      }
    }

    if (transcript.includes('class') || transcript.includes('className')) {
      const match = transcript.match(/(?:class|className)(?:\s+name)?\s+(\w+)/);
      if (match) {
        return {
          action: 'select',
          targetType: 'class',
          target: match[1]
        };
      }
    }

    return null;
  }

  private parseCreateCommand(transcript: string, position: 'append' | 'prepend'): VoiceCommand | null {
    // Extract element type, default to 'div'
    let element = 'div';

    const elementTypes = ['div', 'span', 'paragraph', 'button', 'heading', 'image', 'link'];
    for (const type of elementTypes) {
      if (transcript.includes(type)) {
        element = type === 'paragraph' ? 'p' : type === 'heading' ? 'h1' : type;
        break;
      }
    }

    return {
      action: 'create',
      element,
      position,
      targetType: 'current'
    };
  }

  private parseChangeTypeCommand(transcript: string): VoiceCommand | null {
    // "change to heading" or "make this a button"
    const elementTypes = ['div', 'span', 'paragraph', 'button', 'heading', 'image', 'link'];

    for (const type of elementTypes) {
      if (transcript.includes(type)) {
        const element = type === 'paragraph' ? 'p' : type === 'heading' ? 'h1' : type;
        return {
          action: 'changeType',
          element,
          targetType: 'current'
        };
      }
    }

    return null;
  }

  private parseMoveCommand(transcript: string): VoiceCommand | null {
    // "move up" or "move down" or "move before" or "move after"
    if (transcript.includes('move up')) {
      return {
        action: 'move',
        direction: 'up',
        targetType: 'current'
      };
    }

    if (transcript.includes('move down')) {
      return {
        action: 'move',
        direction: 'down',
        targetType: 'current'
      };
    }

    if (transcript.includes('move before')) {
      return {
        action: 'move',
        position: 'before',
        targetType: 'current'
      };
    }

    if (transcript.includes('move after')) {
      return {
        action: 'move',
        position: 'after',
        targetType: 'current'
      };
    }

    return null;
  }

  private parseStyleCommand(transcript: string): VoiceCommand | null {
    // Remove "style" from the beginning
    const styleText = transcript.replace(/^.*?style\s+/, '');

    if (!styleText) return null;

    // Parse CSS property-value pairs
    const styles = this.parseCSSProperties(styleText);

    if (styles.length === 0) return null;

    return {
      action: 'style',
      targetType: 'current',
      styles
    };
  }

  private parseCSSProperties(text: string): Array<{ property: string; value: string }> {
    const styles: Array<{ property: string; value: string }> = [];
    const words = text.split(/\s+/);

    // CSS property mappings for voice commands
    const propertyMappings: Record<string, string> = {
      'background': 'background-color',
      'color': 'color',
      'padding': 'padding',
      'margin': 'margin',
      'width': 'width',
      'height': 'height',
      'border': 'border',
      'font': 'font-size', // "font size 16px" -> font-size
      'size': 'font-size',
      'weight': 'font-weight',
      'align': 'text-align',
      'display': 'display',
      'position': 'position',
      'top': 'top',
      'bottom': 'bottom',
      'left': 'left',
      'right': 'right',
      'opacity': 'opacity',
      'radius': 'border-radius',
      'shadow': 'box-shadow',
      'transform': 'transform',
      'transition': 'transition'
    };

    // Color name mappings
    const colorMappings: Record<string, string> = {
      'red': '#ff0000',
      'blue': '#0000ff',
      'green': '#008000',
      'yellow': '#ffff00',
      'orange': '#ffa500',
      'purple': '#800080',
      'pink': '#ffc0cb',
      'black': '#000000',
      'white': '#ffffff',
      'gray': '#808080',
      'grey': '#808080',
      'transparent': 'transparent'
    };

    let i = 0;
    while (i < words.length) {
      const word = words[i].toLowerCase();

      // Check if this word is a CSS property
      if (propertyMappings[word]) {
        const property = propertyMappings[word];
        const valueWords: string[] = [];

        // Collect value words until next property or end
        i++;
        while (i < words.length && !propertyMappings[words[i].toLowerCase()]) {
          valueWords.push(words[i]);
          i++;
        }

        if (valueWords.length > 0) {
          let value = this.processStyleValue(property, valueWords, colorMappings);
          styles.push({ property, value });
        }
      } else {
        i++;
      }
    }

    return styles;
  }

  private processStyleValue(property: string, words: string[], colorMappings: Record<string, string>): string {
    // Handle different property types

    // Color properties
    if (property === 'background-color' || property === 'color' || property === 'border-color') {
      return this.processColorValue(words, colorMappings);
    }

    // Size properties (add px if no unit)
    if (['width', 'height', 'padding', 'margin', 'font-size', 'top', 'bottom', 'left', 'right', 'border-radius'].includes(property)) {
      return this.processSizeValue(words);
    }

    // Border shorthand
    if (property === 'border') {
      return this.processBorderValue(words, colorMappings);
    }

    // Box shadow
    if (property === 'box-shadow') {
      return this.processShadowValue(words, colorMappings);
    }

    // Transform
    if (property === 'transform') {
      return this.processTransformValue(words);
    }

    // Default: join words with spaces
    return words.join(' ');
  }

  private processColorValue(words: string[], colorMappings: Record<string, string>): string {
    const colorWord = words[0]?.toLowerCase();

    // Named color
    if (colorMappings[colorWord]) {
      return colorMappings[colorWord];
    }

    // Hex color (if starts with #)
    if (words[0]?.startsWith('#')) {
      return words[0];
    }

    // RGB/RGBA
    if (words[0]?.toLowerCase() === 'rgb' || words[0]?.toLowerCase() === 'rgba') {
      return words.join('');
    }

    // Default: return as is
    return words.join(' ');
  }

  private processSizeValue(words: string[]): string {
    if (words.length === 0) return '';

    // Handle multiple values (for padding/margin)
    const values = words.filter(word => word.match(/^\d+/) || word === 'auto' || word === 'inherit');

    return values.map(value => {
      // If it's a number without unit, add px
      if (value.match(/^\d+$/)) {
        return `${value}px`;
      }
      return value;
    }).join(' ');
  }

  private processBorderValue(words: string[], colorMappings: Record<string, string>): string {
    // "border 1px solid red" -> "1px solid red"
    const parts: string[] = [];

    for (const word of words) {
      if (word.match(/^\d+/)) {
        parts.push(word.match(/^\d+$/) ? `${word}px` : word);
      } else if (['solid', 'dashed', 'dotted', 'double', 'groove', 'ridge', 'inset', 'outset', 'none'].includes(word.toLowerCase())) {
        parts.push(word);
      } else if (colorMappings[word.toLowerCase()]) {
        parts.push(colorMappings[word.toLowerCase()]);
      } else {
        parts.push(word);
      }
    }

    return parts.join(' ');
  }

  private processShadowValue(words: string[], colorMappings: Record<string, string>): string {
    // "shadow 0 2px 10px black" -> "0 2px 10px black"
    return words.map(word => {
      if (word.match(/^\d+$/) && !word.includes('px')) {
        return `${word}px`;
      }
      if (colorMappings[word.toLowerCase()]) {
        return colorMappings[word.toLowerCase()];
      }
      return word;
    }).join(' ');
  }

  private processTransformValue(words: string[]): string {
    // "transform rotate 45 degrees" -> "rotate(45deg)"
    if (words[0] === 'rotate') {
      const angle = words[1] || '0';
      const unit = words[2]?.includes('deg') ? '' : 'deg';
      return `rotate(${angle}${unit})`;
    }

    if (words[0] === 'scale') {
      const scale = words[1] || '1';
      return `scale(${scale})`;
    }

    return words.join(' ');
  }

  private handleError(error: string): void {
    console.error('[VoiceRecognition] Error:', error);

    // Handle specific errors
    switch (error) {
      case 'network':
        this.notifyError('Network error during speech recognition');
        break;
      case 'not-allowed':
        this.notifyError('Microphone access denied');
        break;
      case 'no-speech':
        // Don't treat this as an error, just restart
        break;
      default:
        this.notifyError(`Speech recognition error: ${error}`);
    }
  }

  // Public API
  start(): void {
    if (!this.isSupported) {
      this.notifyError('Speech recognition not supported');
      return;
    }

    if (!this.isListening && this.recognition) {
      try {
        this.recognition.start();
      } catch (error) {
        console.error('[VoiceRecognition] Failed to start:', error);
        this.notifyError('Failed to start voice recognition');
      }
    }
  }

  stop(): void {
    if (this.isListening && this.recognition) {
      this.recognition.stop();
    }
  }

  toggle(): void {
    if (this.isListening) {
      this.stop();
    } else {
      this.start();
    }
  }

  isSupported(): boolean {
    return this.isSupported;
  }

  getListening(): boolean {
    return this.isListening;
  }

  // Event handlers
  onCommand(handler: VoiceCommandHandler): () => void {
    this.commandHandlers.add(handler);
    return () => this.commandHandlers.delete(handler);
  }

  onError(handler: VoiceErrorHandler): () => void {
    this.errorHandlers.add(handler);
    return () => this.errorHandlers.delete(handler);
  }

  onStatusChange(handler: VoiceStatusHandler): () => void {
    this.statusHandlers.add(handler);
    return () => this.statusHandlers.delete(handler);
  }

  private notifyCommand(command: VoiceCommand): void {
    this.commandHandlers.forEach(handler => handler(command));
  }

  private notifyError(error: string): void {
    this.errorHandlers.forEach(handler => handler(error));
  }

  private notifyStatusChange(): void {
    this.statusHandlers.forEach(handler => handler(this.isListening));
  }
}

// Extend the Window interface for TypeScript
declare global {
  interface Window {
    SpeechRecognition: typeof SpeechRecognition;
    webkitSpeechRecognition: typeof SpeechRecognition;
  }
}