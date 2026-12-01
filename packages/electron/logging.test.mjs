import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const mainPath = fileURLToPath(new URL('./main.mjs', import.meta.url));

test('packaged logging disables console output while preserving file logging', async () => {
  const source = await readFile(mainPath, 'utf8');
  const configMatch = source.match(/log\.transports\.console\.level\s*=\s*([^;]+);/);
  assert.ok(configMatch, 'main process must configure the electron-log console transport');
  const packagedConsoleLevel = Function('isDev', `return ${configMatch[1]}`)(false);
  assert.equal(packagedConsoleLevel, false);
  assert.equal(Function('isDev', `return ${configMatch[1]}`)(true), 'debug');
  const directory = await mkdtemp(path.join(os.tmpdir(), 'electron-log-'));
  const logPath = path.join(directory, 'main.log');

  try {
    const script = `
      import log from 'electron-log/main.js';
      log.initialize();
      log.transports.file.resolvePathFn = () => ${JSON.stringify(logPath)};
      log.transports.file.level = 'info';
      log.transports.console.level = ${JSON.stringify(packagedConsoleLevel)};
      Object.assign(console, log.functions);
      console.info('packaged-file-log-proof');
      console.warn('closed-pipe-proof');
    `;
    const child = spawn(process.execPath, ['--input-type=module', '-e', script], {
      cwd: path.dirname(mainPath),
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    child.stdout.destroy();
    child.stderr.destroy();
    const result = await new Promise((resolve, reject) => {
      child.once('error', reject);
      child.once('close', (code, signal) => resolve({ code, signal }));
    });

    assert.deepEqual(result, { code: 0, signal: null });
    const contents = await readFile(logPath, 'utf8');
    assert.match(contents, /packaged-file-log-proof/);
    assert.match(contents, /closed-pipe-proof/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
