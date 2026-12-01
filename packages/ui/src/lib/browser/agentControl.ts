type TabState = { mode: 'agent' | 'help' | 'human'; sessionId: string | null; reason: string | null };
type HelpResult = { handedBack: true } | { handedBack: false; reason: 'timeout' | 'cancelled' | 'ended' };
const states = new Map<string, TabState>();
const actions = new Map<string, Map<string | null, Set<AbortController>>>();
const holders = new Map<string, Set<string | null>>();
const helps = new Map<string, { sessionId: string | null; finish: (result: HelpResult) => void }>();
const listeners = new Set<() => void>();
export const browserTabControlKey = (directory: string, tabId: string): string => `${directory}\u0000${tabId}`;
/**
 * An immutable view of the control state, replaced on every change. React
 * consumers read it through `useSyncExternalStore` and derive from the value
 * they get back: the React Compiler memoizes a module getter called with no
 * reactive inputs, so reading the maps directly after subscribing leaves a
 * component showing the state from its first render.
 */
export type AgentControlSnapshot = {
  readonly revision: number;
  readonly tabs: readonly (readonly [string, TabState])[];
  /** Sessions holding or owning a tab, whose turn end releases it. */
  readonly sessions: readonly string[];
  /** Sessions whose browser work waits on the user: a help request, or a tab the user took over. */
  readonly attention: ReadonlySet<string>;
};
const buildSnapshot = (revision: number): AgentControlSnapshot => ({
  revision,
  tabs: Array.from(states.entries()),
  sessions: Array.from(new Set([
    ...Array.from(holders.values()).flatMap((sessions) => Array.from(sessions)),
    ...Array.from(states.values(), (state) => state.sessionId),
  ].filter((sessionId): sessionId is string => sessionId !== null))),
  attention: new Set(Array.from(states.values())
    .flatMap((state) => (state.mode !== 'agent' && state.sessionId !== null ? [state.sessionId] : []))),
});
let snapshot = buildSnapshot(0);
const setState = (tabId: string, state: TabState | null) => {
  if (state) states.set(tabId, state); else states.delete(tabId);
  snapshot = buildSnapshot(snapshot.revision + 1);
  for (const listener of listeners) listener();
};
export const getAgentTabControl = (tabId: string): TabState | null => states.get(tabId) ?? null;
export const getAgentControlSnapshot = (): AgentControlSnapshot => snapshot;
export const subscribeAgentTabControl = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};
export const agentTabControlError = (tabId: string): string | null => {
  const mode = states.get(tabId)?.mode;
  if (mode === 'human') return 'The user has taken control of this browser tab.';
  if (mode === 'help') return 'This browser tab is paused while waiting for help with control.';
  return null;
};
export const beginAgentAction = (tabId: string, sessionId: string | null) => {
  const state = states.get(tabId);
  const error = agentTabControlError(tabId);
  if (error) return { ok: false as const, error };
  const sessions = holders.get(tabId) ?? new Set<string | null>();
  const added = !sessions.has(sessionId);
  sessions.add(sessionId);
  holders.set(tabId, sessions);
  if (!state || (state.mode === 'agent' && state.sessionId !== sessionId)) setState(tabId, { mode: 'agent', sessionId, reason: null });
  else if (added) setState(tabId, state);
  const controller = new AbortController();
  const bySession = actions.get(tabId) ?? new Map<string | null, Set<AbortController>>();
  const active = bySession.get(sessionId) ?? new Set<AbortController>();
  active.add(controller);
  bySession.set(sessionId, active);
  actions.set(tabId, bySession);
  return { ok: true as const, signal: controller.signal, finish: () => {
    active.delete(controller);
    if (!active.size && bySession.get(sessionId) === active) bySession.delete(sessionId);
    if (!bySession.size && actions.get(tabId) === bySession) actions.delete(tabId);
  } };
};
export const takeOverAgentTab = (tabId: string) => {
  const state = states.get(tabId);
  if (state?.mode === 'human') return;
  setState(tabId, { mode: 'human', sessionId: state?.sessionId ?? null, reason: null });
  for (const active of actions.get(tabId)?.values() ?? []) {
    for (const controller of active) controller.abort(new Error('The user has taken control of this browser tab.'));
  }
};
export const returnAgentTab = (tabId: string) => {
  const state = states.get(tabId);
  if (!state || state.mode !== 'human') return;
  if (state.sessionId !== null && !holders.has(tabId)) {
    setState(tabId, null);
    helps.get(tabId)?.finish({ handedBack: true });
    return;
  }
  const sessions = holders.get(tabId);
  const sessionId = sessions?.has(state.sessionId) ? state.sessionId : sessions?.values().next().value ?? state.sessionId;
  setState(tabId, { mode: 'agent', sessionId, reason: null });
  helps.get(tabId)?.finish({ handedBack: true });
};
export const requestAgentTabHelp = (tabId: string, sessionId: string | null, reason: string, options: { timeoutMs: number; signal?: AbortSignal }): Promise<HelpResult> => {
  if (agentTabControlError(tabId) || helps.has(tabId)) return Promise.resolve({ handedBack: false, reason: 'cancelled' });
  const sessions = holders.get(tabId) ?? new Set<string | null>();
  sessions.add(sessionId);
  holders.set(tabId, sessions);
  setState(tabId, { mode: 'help', sessionId, reason });
  for (const active of actions.get(tabId)?.values() ?? []) {
    for (const controller of active) controller.abort(new Error('This browser tab is paused while waiting for help with control.'));
  }
  return new Promise((resolve) => {
    const finish = (result: HelpResult) => {
      clearTimeout(timer);
      options.signal?.removeEventListener('abort', abort);
      helps.delete(tabId);
      const state = states.get(tabId);
      if (state?.mode === 'help') setState(tabId, { ...state, mode: 'agent', reason: null });
      resolve(result);
    };
    const abort = () => finish({ handedBack: false, reason: 'cancelled' });
    const timer = setTimeout(() => finish({ handedBack: false, reason: 'timeout' }), options.timeoutMs);
    helps.set(tabId, { sessionId, finish });
    if (options.signal?.aborted) abort(); else options.signal?.addEventListener('abort', abort, { once: true });
  });
};
export const endAgentTurn = (sessionId: string) => {
  for (const [tabId, state] of states) {
    const sessions = holders.get(tabId);
    if (!sessions?.has(sessionId)) continue;
    sessions.delete(sessionId);
    const bySession = actions.get(tabId);
    const active = bySession?.get(sessionId);
    bySession?.delete(sessionId);
    if (bySession && !bySession.size) actions.delete(tabId);
    for (const controller of active ?? []) controller.abort(new Error('Agent turn ended'));
    if (helps.get(tabId)?.sessionId === sessionId) helps.get(tabId)?.finish({ handedBack: false, reason: 'ended' });
    if (!sessions.size) holders.delete(tabId);
    if (state.mode === 'human') continue;
    const current = states.get(tabId);
    if (!sessions.size) setState(tabId, null);
    else if (current?.sessionId === sessionId) setState(tabId, { mode: 'agent', sessionId: sessions.values().next().value ?? null, reason: null });
    else if (current) setState(tabId, current);
  }
};
export const stopBrowserAgentTurn = (sessionId: string, abort: (id: string) => Promise<void> = async (id) => {
  const { abortCurrentOperation } = await import('@/sync/session-actions');
  await abortCurrentOperation(id);
}) => {
  void abort(sessionId);
  endAgentTurn(sessionId);
};
/** Stop from a tab's bar: ends the owning turn and, if the user holds the tab, releases it, since nothing is left to hand back. */
export const stopAgentTab = (tabId: string, abort?: (id: string) => Promise<void>) => {
  const state = states.get(tabId);
  if (!state?.sessionId) return;
  stopBrowserAgentTurn(state.sessionId, abort);
  if (states.get(tabId)?.mode === 'human') returnAgentTab(tabId);
};
export const resetAgentTabControlForTests = () => {
  for (const help of helps.values()) help.finish({ handedBack: false, reason: 'cancelled' });
  states.clear(); actions.clear(); holders.clear(); listeners.clear();
  snapshot = buildSnapshot(snapshot.revision + 1);
};
