# Web DOM Editor

A Figma-like visual DOM editor for web development that wraps around your static HTML projects. Provides real-time editing with live file saving.

## Features

- **Visual Element Selection** - Click to select any element, with highlight overlays
- **Layer Tree Panel** - Navigate and reorder elements via a tree view
- **Properties Inspector** - Edit styles, attributes, and text content
- **Drag & Drop** - Reorder elements by dragging in the canvas or layer tree
- **Element Creation** - Create new elements (div, span, p, h1, img, a, button)
- **Resize Handles** - Visually resize elements with corner/edge handles
- **Undo/Redo** - Full history support with Ctrl+Z / Ctrl+Y
- **Real-time File Sync** - Changes automatically saved to disk via companion server
- **Keyboard Shortcuts** - Delete, duplicate, navigate with keyboard

## Architecture

```
┌─────────────────────────────────────────────────────────┐
│                    Browser (Editor UI)                   │
│  ┌─────────┐  ┌──────────────────┐  ┌───────────────┐  │
│  │  Layer  │  │     Canvas       │  │  Properties   │  │
│  │  Tree   │  │  (User's Page)   │  │   Inspector   │  │
│  └─────────┘  └──────────────────┘  └───────────────┘  │
│  ┌─────────────────────────────────────────────────┐   │
│  │              Toolbar (Create, Select, etc)       │   │
│  └─────────────────────────────────────────────────┘   │
└────────────────────────┬────────────────────────────────┘
                         │ WebSocket
┌────────────────────────┴────────────────────────────────┐
│              Companion Server (Node.js CLI)             │
│  - File system read/write                               │
│  - File watcher for external changes                    │
└─────────────────────────────────────────────────────────┘
```

## Quick Start

### Installation

```bash
npm install
```

### Development

Start the editor development server:

```bash
npm run dev
```

In another terminal, start the companion server:

```bash
npm run dev:server
```

### Production Build

```bash
npm run build
```

## Usage

### Standalone (Development)

Open `http://localhost:5173` to see the editor with a demo page.

### With Your HTML Files

1. Start the companion server pointing to your project:

```bash
cd packages/server
npm run dev -- -d /path/to/your/project
```

2. Add the editor script to your HTML file:

```html
<script src="http://localhost:5173/src/index.ts" type="module"
        data-file-path="index.html"></script>
```

### Keyboard Shortcuts

| Key | Action |
|-----|--------|
| V | Select tool |
| Delete/Backspace | Delete selected element |
| Ctrl+D | Duplicate selected element |
| Ctrl+Z | Undo |
| Ctrl+Y / Ctrl+Shift+Z | Redo |
| Escape | Deselect all |
| Alt+↑ | Select parent element |
| Alt+↓ | Select first child |
| Alt+← | Select previous sibling |
| Alt+→ | Select next sibling |
| Shift+Click | Multi-select |

## Project Structure

```
web-dom-editor/
├── packages/
│   ├── editor/                 # Browser-side editor UI
│   │   ├── src/
│   │   │   ├── core/           # Selection, history, commands, drag-drop
│   │   │   ├── ui/             # Toolbar, layer-tree, inspector, overlay
│   │   │   ├── connection.ts   # WebSocket client
│   │   │   ├── editor.ts       # Main editor class
│   │   │   └── index.ts        # Entry point
│   │   └── package.json
│   │
│   └── server/                 # Node.js companion server
│       ├── src/
│       │   ├── watcher.ts      # File system watcher
│       │   ├── parser.ts       # HTML parsing/serialization
│       │   ├── websocket.ts    # WebSocket server
│       │   └── index.ts        # CLI entry point
│       └── package.json
│
├── package.json                # Monorepo root
└── README.md
```

## API

### Editor Class

```typescript
import { Editor } from '@web-dom-editor/editor';

const editor = new Editor({
  serverUrl: 'ws://localhost:3002',
  filePath: 'index.html'
});

await editor.mount();

// Access selection
const selected = editor.getSelection().getSelected();

// Access history
editor.getHistory().undo();
editor.getHistory().redo();
```

### Server CLI

```bash
web-dom-editor [options]

Options:
  -p, --port <port>   Port to listen on (default: 3002)
  -d, --dir <path>    Root directory for files (default: current directory)
  -h, --help          Show help message
```

## Tech Stack

- **Editor UI**: Vanilla TypeScript (no runtime dependencies)
- **Build Tool**: Vite (dev) + Rollup (production)
- **Server**: Node.js + WebSocket (ws) + chokidar
- **HTML Parsing**: parse5

## License

MIT
