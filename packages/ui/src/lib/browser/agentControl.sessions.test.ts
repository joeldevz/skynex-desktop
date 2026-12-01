import { afterEach, expect, test } from 'bun:test';
import { beginAgentAction, endAgentTurn, getAgentTabControl, requestAgentTabHelp, resetAgentTabControlForTests, returnAgentTab, takeOverAgentTab } from './agentControl';

afterEach(resetAgentTabControlForTests);

test('ending either session aborts only its actions and retains the other turn', () => {
  for (const ending of ['a', 'b']) {
    resetAgentTabControlForTests();
    const a = beginAgentAction('tab', 'a');
    const b = beginAgentAction('tab', 'b');
    if (!a.ok || !b.ok) throw new Error('actions refused');
    endAgentTurn(ending);
    expect(a.signal.aborted).toBe(ending === 'a');
    expect(b.signal.aborted).toBe(ending === 'b');
    expect(getAgentTabControl('tab')?.sessionId).toBe(ending === 'a' ? 'b' : 'a');
    endAgentTurn(ending === 'a' ? 'b' : 'a');
    expect(getAgentTabControl('tab')).toBeNull();
    a.finish(); b.finish();
  }
});

test('completed actions retain turn ownership and takeover aborts all sessions', () => {
  const a = beginAgentAction('tab', 'a');
  const b = beginAgentAction('tab', 'b');
  if (!a.ok || !b.ok) throw new Error('actions refused');
  a.finish();
  endAgentTurn('b');
  expect(getAgentTabControl('tab')?.sessionId).toBe('a');
  const c = beginAgentAction('tab', 'c');
  if (!c.ok) throw new Error('action refused');
  takeOverAgentTab('tab');
  expect(c.signal.aborted).toBe(true);
  expect(b.signal.aborted).toBe(true);
  endAgentTurn('a');
  expect(getAgentTabControl('tab')?.mode).toBe('human');
});

test('ending a session settles only its help and preserves another session', async () => {
  const action = beginAgentAction('tab', 'a');
  if (!action.ok) throw new Error('action refused');
  const help = requestAgentTabHelp('tab', 'b', 'Help', { timeoutMs: 1000 });
  endAgentTurn('a');
  expect(action.signal.aborted).toBe(true);
  expect(getAgentTabControl('tab')).toEqual({ mode: 'help', sessionId: 'b', reason: 'Help' });
  endAgentTurn('b');
  await expect(help).resolves.toEqual({ handedBack: false, reason: 'ended' });
  expect(getAgentTabControl('tab')).toBeNull();
});

test('help cannot replace human control', async () => {
  takeOverAgentTab('tab');
  await requestAgentTabHelp('tab', 'a', 'Help', { timeoutMs: 1000 });
  expect(getAgentTabControl('tab')?.mode).toBe('human');
});

test('takeover aborts both sessions and handback selects a surviving turn', () => {
  const a = beginAgentAction('tab', 'a');
  const b = beginAgentAction('tab', 'b');
  if (!a.ok || !b.ok) throw new Error('actions refused');
  takeOverAgentTab('tab');
  expect(a.signal.aborted).toBe(true);
  expect(b.signal.aborted).toBe(true);
  endAgentTurn('b');
  returnAgentTab('tab');
  expect(getAgentTabControl('tab')).toEqual({ mode: 'agent', sessionId: 'a', reason: null });
});
