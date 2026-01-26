import { App, AppConfig } from './app.js';
import './styles.css';

export { App };
export type { AppConfig };
export { BridgeClient } from './core/bridge-client.js';
export { HistoryManager } from './core/history.js';

// Get config from URL params or use defaults
function getConfig(): AppConfig {
  const params = new URLSearchParams(window.location.search);

  return {
    serverHttpUrl: params.get('http') || 'http://localhost:3000',
    serverWsUrl: params.get('ws') || 'ws://localhost:6666',
    initialFile: params.get('file') || 'index.html',
    enableVoice: true  // Enable voice by default
  };
}

// Auto-initialize the app
async function autoInit(): Promise<void> {
  const config = getConfig();

  console.log('[WebDomEditor] Initializing with config:', config);

  const app = new App(config);
  await app.mount(document.body);

  // Expose globally for debugging
  (window as unknown as { webDomEditor: App }).webDomEditor = app;
}

// Initialize when DOM is ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', autoInit);
} else {
  autoInit();
}

export default App;