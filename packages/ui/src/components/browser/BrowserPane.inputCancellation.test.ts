import { test } from 'bun:test';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// Mounting BrowserPane registers the desktop relay listener at import time.
// Its renderer must not capture the relay or IPC bindings of other test files.
test('desktop pane input dispatch during focus preparation', () => {
  const fixture = fileURLToPath(new URL('./BrowserPane.inputCancellation.fixture.tsx', import.meta.url));
  execFileSync(process.execPath, ['test', fixture], { stdio: 'inherit', timeout: 25_000 });
}, 30_000);
