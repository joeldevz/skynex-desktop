import { afterEach, describe, expect, test } from 'bun:test';

const loadAgentControl = async () => {
  try {
    return await import('./agentControl');
  } catch {
    return null;
  }
};

describe('agent control of browser tabs', () => {
  afterEach(async () => {
    const control = await loadAgentControl();
    control?.resetAgentTabControlForTests?.();
  });

  test('starts idle and notifies subscribers on each state change', async () => {
    const control = await loadAgentControl();
    expect(control).not.toBeNull();
    if (!control) return;

    const changes: Array<ReturnType<typeof control.getAgentTabControl>> = [];
    const unsubscribe = control.subscribeAgentTabControl(() => {
      changes.push(control.getAgentTabControl('tab-a'));
    });

    expect(control.getAgentTabControl('tab-a')).toBeNull();
    const action = control.beginAgentAction('tab-a', 'session-a');
    expect(action.ok).toBe(true);
    expect(control.getAgentTabControl('tab-a')).toEqual({ mode: 'agent', sessionId: 'session-a', reason: null });
    if (action.ok) action.finish();
    expect(control.getAgentTabControl('tab-a')).toEqual({ mode: 'agent', sessionId: 'session-a', reason: null });
    control.takeOverAgentTab('tab-a');
    expect(changes).toEqual([
      { mode: 'agent', sessionId: 'session-a', reason: null },
      { mode: 'human', sessionId: 'session-a', reason: null },
    ]);
    unsubscribe();
  });

  test('pauses actions during help and resumes them only after takeover handback', async () => {
    const control = await loadAgentControl();
    expect(control).not.toBeNull();
    if (!control) return;

    const pending = control.requestAgentTabHelp('tab-a', 'session-a', 'Sign in', { timeoutMs: 1_000 });
    expect(control.getAgentTabControl('tab-a')).toEqual({ mode: 'help', sessionId: 'session-a', reason: 'Sign in' });
    const action = control.beginAgentAction('tab-a', 'session-a');
    expect(action.ok).toBe(false);
    if (!action.ok) expect(action.error).toContain('control');
    expect(control.getAgentTabControl('tab-a')).toEqual({ mode: 'help', sessionId: 'session-a', reason: 'Sign in' });

    control.takeOverAgentTab('tab-a');
    const refused = control.beginAgentAction('tab-a', 'session-a');
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.error).toContain('user has taken control');
    control.returnAgentTab('tab-a');
    await expect(pending).resolves.toEqual({ handedBack: true });
  });

  test('help cancels active actions on its tab without cancelling other tabs', async () => {
    const control = await loadAgentControl();
    expect(control).not.toBeNull();
    if (!control) return;

    const sameTab = control.beginAgentAction('tab-a', 'session-a');
    const otherTab = control.beginAgentAction('tab-b', 'session-b');
    expect(sameTab.ok).toBe(true);
    expect(otherTab.ok).toBe(true);
    if (!sameTab.ok || !otherTab.ok) return;

    const pending = control.requestAgentTabHelp('tab-a', 'session-a', 'Enter a code', { timeoutMs: 1_000 });
    expect(sameTab.signal.aborted).toBe(true);
    expect(otherTab.signal.aborted).toBe(false);
    control.takeOverAgentTab('tab-a');
    control.returnAgentTab('tab-a');
    await expect(pending).resolves.toEqual({ handedBack: true });
    sameTab.finish();
    otherTab.finish();
  });

  test('help blocks actions from every session on that tab while leaving other tabs available', async () => {
    const control = await loadAgentControl();
    expect(control).not.toBeNull();
    if (!control) return;

    const pending = control.requestAgentTabHelp('tab-a', 'session-a', 'Enter a code', { timeoutMs: 1_000 });
    const foreign = control.beginAgentAction('tab-a', 'session-b');
    expect(foreign.ok).toBe(false);
    const otherAllowed = control.beginAgentAction('tab-b', 'session-b');
    expect(otherAllowed.ok).toBe(true);

    control.takeOverAgentTab('tab-a');
    control.returnAgentTab('tab-a');
    await expect(pending).resolves.toEqual({ handedBack: true });
    if (otherAllowed.ok) otherAllowed.finish();
  });

  test('a same-session duplicate help request cannot replace the first owner, reason, or promise', async () => {
    const control = await loadAgentControl();
    expect(control).not.toBeNull();
    if (!control) return;

    const first = control.requestAgentTabHelp('tab-a', 'session-a', 'Sign in', { timeoutMs: 1_000 });
    const sameSessionDuplicate = control.requestAgentTabHelp('tab-a', 'session-a', 'Different reason', { timeoutMs: 1_000 });

    expect(control.getAgentTabControl('tab-a')).toEqual({ mode: 'help', sessionId: 'session-a', reason: 'Sign in' });
    await expect(sameSessionDuplicate).resolves.toEqual({ handedBack: false, reason: 'cancelled' });
    expect(await Promise.race([first.then(() => 'settled'), Promise.resolve('pending')])).toBe('pending');
    control.takeOverAgentTab('tab-a');
    control.returnAgentTab('tab-a');
    await expect(first).resolves.toEqual({ handedBack: true });
  });

  test('a foreign duplicate help request cannot replace the first owner, reason, or promise', async () => {
    const control = await loadAgentControl();
    expect(control).not.toBeNull();
    if (!control) return;

    const first = control.requestAgentTabHelp('tab-a', 'session-a', 'Sign in', { timeoutMs: 1_000 });
    const foreignDuplicate = control.requestAgentTabHelp('tab-a', 'session-b', 'Approve payment', { timeoutMs: 1_000 });

    expect(control.getAgentTabControl('tab-a')).toEqual({ mode: 'help', sessionId: 'session-a', reason: 'Sign in' });
    await expect(foreignDuplicate).resolves.toEqual({ handedBack: false, reason: 'cancelled' });
    expect(await Promise.race([first.then(() => 'settled'), Promise.resolve('pending')])).toBe('pending');
    control.returnAgentTab('tab-a');
    expect(control.getAgentTabControl('tab-a')).toEqual({ mode: 'help', sessionId: 'session-a', reason: 'Sign in' });
    control.takeOverAgentTab('tab-a');
    control.returnAgentTab('tab-a');
    await expect(first).resolves.toEqual({ handedBack: true });
  });

  test('direct handback during help does nothing until the user takes over', async () => {
    const control = await loadAgentControl();
    expect(control).not.toBeNull();
    if (!control) return;

    const pending = control.requestAgentTabHelp('tab-a', 'session-a', 'Sign in', { timeoutMs: 1_000 });
    control.returnAgentTab('tab-a');
    expect(control.getAgentTabControl('tab-a')).toEqual({ mode: 'help', sessionId: 'session-a', reason: 'Sign in' });
    expect(await Promise.race([pending.then(() => 'settled'), Promise.resolve('pending')])).toBe('pending');
    control.takeOverAgentTab('tab-a');
    control.returnAgentTab('tab-a');
    await expect(pending).resolves.toEqual({ handedBack: true });
  });

  test('takeover aborts in-flight actions with the takeover reason and return restores agent control', async () => {
    const control = await loadAgentControl();
    expect(control).not.toBeNull();
    if (!control) return;

    const action = control.beginAgentAction('tab-a', 'session-a');
    expect(action.ok).toBe(true);
    if (!action.ok) return;

    control.takeOverAgentTab('tab-a');
    expect(action.signal.aborted).toBe(true);
    expect(String(action.signal.reason)).toContain('user has taken control');
    expect(control.getAgentTabControl('tab-a')).toEqual({ mode: 'human', sessionId: 'session-a', reason: null });
    control.returnAgentTab('tab-a');
    expect(control.getAgentTabControl('tab-a')).toEqual({ mode: 'agent', sessionId: 'session-a', reason: null });
  });

  test('expires help back to agent mode and reports timeout', async () => {
    const control = await loadAgentControl();
    expect(control).not.toBeNull();
    if (!control) return;

    await expect(control.requestAgentTabHelp('tab-a', 'session-a', 'Enter a code', { timeoutMs: 5 }))
      .resolves.toEqual({ handedBack: false, reason: 'timeout' });
    expect(control.getAgentTabControl('tab-a')).toEqual({ mode: 'agent', sessionId: 'session-a', reason: null });
    const resumed = control.beginAgentAction('tab-a', 'session-a');
    expect(resumed.ok).toBe(true);
    if (resumed.ok) resumed.finish();
  });

  test('timeout after takeover preserves the human pause until return', async () => {
    const control = await loadAgentControl();
    expect(control).not.toBeNull();
    if (!control) return;

    const pending = control.requestAgentTabHelp('tab-a', 'session-a', 'Enter a code', { timeoutMs: 5 });
    control.takeOverAgentTab('tab-a');
    await expect(pending).resolves.toEqual({ handedBack: false, reason: 'timeout' });
    expect(control.getAgentTabControl('tab-a')).toEqual({ mode: 'human', sessionId: 'session-a', reason: null });
    expect(control.beginAgentAction('tab-a', 'session-a').ok).toBe(false);
    control.returnAgentTab('tab-a');
    expect(control.getAgentTabControl('tab-a')).toEqual({ mode: 'agent', sessionId: 'session-a', reason: null });
  });

  test('cancels help when its abort signal fires', async () => {
    const control = await loadAgentControl();
    expect(control).not.toBeNull();
    if (!control) return;

    const cancellation = new AbortController();
    const pending = control.requestAgentTabHelp('tab-a', 'session-a', 'Confirm access', {
      timeoutMs: 1_000,
      signal: cancellation.signal,
    });
    cancellation.abort();
    await expect(pending).resolves.toEqual({ handedBack: false, reason: 'cancelled' });
    expect(control.getAgentTabControl('tab-a')).toEqual({ mode: 'agent', sessionId: 'session-a', reason: null });
    const resumed = control.beginAgentAction('tab-a', 'session-a');
    expect(resumed.ok).toBe(true);
    if (resumed.ok) resumed.finish();
  });

  test('cancellation after takeover preserves the human pause until return', async () => {
    const control = await loadAgentControl();
    expect(control).not.toBeNull();
    if (!control) return;

    const cancellation = new AbortController();
    const pending = control.requestAgentTabHelp('tab-a', 'session-a', 'Confirm access', {
      timeoutMs: 1_000,
      signal: cancellation.signal,
    });
    control.takeOverAgentTab('tab-a');
    cancellation.abort();
    await expect(pending).resolves.toEqual({ handedBack: false, reason: 'cancelled' });
    expect(control.getAgentTabControl('tab-a')).toEqual({ mode: 'human', sessionId: 'session-a', reason: null });
    expect(control.beginAgentAction('tab-a', 'session-a').ok).toBe(false);
    control.returnAgentTab('tab-a');
    expect(control.getAgentTabControl('tab-a')).toEqual({ mode: 'agent', sessionId: 'session-a', reason: null });
  });

  test('ends agent and help tabs for a session, aborts actions, and preserves human takeover', async () => {
    const control = await loadAgentControl();
    expect(control).not.toBeNull();
    if (!control) return;

    const action = control.beginAgentAction('agent-tab', 'session-a');
    expect(action.ok).toBe(true);
    if (!action.ok) return;
    const help = control.requestAgentTabHelp('help-tab', 'session-a', 'Approve payment', { timeoutMs: 1_000 });
    const human = control.beginAgentAction('human-tab', 'session-a');
    expect(human.ok).toBe(true);
    control.takeOverAgentTab('human-tab');
    control.endAgentTurn('session-a');

    expect(action.signal.aborted).toBe(true);
    expect(String(action.signal.reason)).toContain('ended');
    expect(control.getAgentTabControl('agent-tab')).toBeNull();
    expect(control.getAgentTabControl('help-tab')).toBeNull();
    expect(control.getAgentTabControl('human-tab')).toEqual({ mode: 'human', sessionId: 'session-a', reason: null });
    await expect(help).resolves.toEqual({ handedBack: false, reason: 'ended' });
  });
});
