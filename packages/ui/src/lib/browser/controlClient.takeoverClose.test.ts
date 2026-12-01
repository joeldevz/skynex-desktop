import { afterEach, expect, mock, test } from 'bun:test';

type RequestParameters = { readonly tabId?: string; readonly url?: string; readonly reason?: string };
type Event = { type: string; requestId: string; action: string; parameters: RequestParameters; context: { directory: string; sessionId: string } };
let listener: ((event: Event) => void) | null = null;
const posted: Array<{ ok: boolean; error?: string }> = [];
mock.module('@/lib/runtime-fetch', () => ({ runtimeFetch: async (path: string, init?: { body?: string }) => {
  if (path.endsWith('/claim')) return { ok: true, json: async () => ({ granted: true }) };
  posted.push(JSON.parse(init?.body ?? '{}'));
  return { ok: true };
} }));
mock.module('@/lib/openchamberEvents', () => ({ subscribeOpenchamberEvents: (handler: (event: Event) => void) => {
  listener = handler;
  return () => { listener = null; };
} }));
const { registerBrowserCloser, registerBrowserController, setShownBrowserTab } = await import('./controlClient');
const { browserTabControlKey, requestAgentTabHelp, takeOverAgentTab, returnAgentTab, resetAgentTabControlForTests } = await import('./agentControl');
const cleanups: Array<() => void> = [];
afterEach(() => { while (cleanups.length) cleanups.pop()?.(); resetAgentTabControlForTests(); posted.length = 0; });

test('human takeover refuses close, named open and control requests', async () => {
  const calls: string[] = [];
  cleanups.push(registerBrowserController({ tabId: 'takeover-close', directory: '/repo', ownerSessionId: 'a', describe: () => ({ title: '', url: '' }), run: async (action) => { calls.push(action); return {}; } }));
  cleanups.push(registerBrowserCloser(() => { calls.push('close'); return true; }));
  setShownBrowserTab('/repo', 'takeover-close');
  takeOverAgentTab(browserTabControlKey('/repo', 'takeover-close'));
  for (const [action, parameters] of [
    ['browser.close', {}],
    ['browser.close', { tabId: 'takeover-close' }],
    ['browser.open', { tabId: 'takeover-close', url: 'https://example.test' }],
    ['browser.requestControl', { tabId: 'takeover-close', reason: 'Help' }],
  ] as const) {
    listener?.({ type: 'browser-control-request', requestId: action + posted.length, action, parameters, context: { directory: '/repo', sessionId: 'a' } });
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  expect(calls).toEqual([]);
  expect(posted).toHaveLength(4);
  expect(posted.every((result) => !result.ok && result.error?.includes('user has taken control'))).toBe(true);
});

test('help mode refuses close and named open requests from another session', async () => {
  const calls: string[] = [];
  cleanups.push(registerBrowserController({ tabId: 'help-tab', directory: '/repo', ownerSessionId: 'a', describe: () => ({ title: '', url: '' }), run: async (action) => { calls.push(action); return {}; } }));
  cleanups.push(registerBrowserCloser(() => { calls.push('close'); return true; }));
  setShownBrowserTab('/repo', 'help-tab');
  const key = browserTabControlKey('/repo', 'help-tab');
  const pending = requestAgentTabHelp(key, 'b', 'Enter a verification code', { timeoutMs: 1_000 });

  for (const [action, parameters] of [
    ['browser.close', { tabId: 'help-tab' }],
    ['browser.open', { tabId: 'help-tab', url: 'https://example.test' }],
  ] as const) {
    listener?.({ type: 'browser-control-request', requestId: action + posted.length, action, parameters, context: { directory: '/repo', sessionId: 'a' } });
    await new Promise((resolve) => setTimeout(resolve, 10));
  }

  expect(calls).toEqual([]);
  expect(posted).toHaveLength(2);
  expect(posted.every((result) => !result.ok && result.error?.toLowerCase().includes('help'))).toBe(true);
  takeOverAgentTab(key);
  returnAgentTab(key);
  await expect(pending).resolves.toEqual({ handedBack: true });
});
