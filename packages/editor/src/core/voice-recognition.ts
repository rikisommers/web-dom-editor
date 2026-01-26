export interface VoiceCommand {
  action: string;
  target?: string;
  targetType?: 'id' | 'class' | 'tag' | 'current';
  element?: string;
  position?: 'before' | 'after' | 'inside' | 'append' | 'prepend';
  direction?: 'up' | 'down';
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