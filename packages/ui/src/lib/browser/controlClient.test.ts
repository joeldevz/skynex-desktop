import { afterEach, beforeEach, describe, expect, mock, spyOn, test } from 'bun:test';
import * as runtime from '@/lib/runtime-switch';
import { selectBrowserProfileTabs, useUIStore } from '@/stores/useUIStore';
import { endAgentTurn } from './agentControl';
import { forgetBrowserTabOpenedWithAddress } from './devServerWait';

type RequestContext = { directory: string | null; sessionId: string | null };
type Listener = (event: {
  type: 'browser-control-request';
  requestId: string;
  action: string;
  parameters: Record<string, unknown>;
  context: RequestContext;
} | { type: 'browser-control-cancel'; requestId: string }) => void;

const posted: Array<{ requestId: string; ok: boolean; data?: unknown; error?: string }> = [];
let onResult: ((result: (typeof posted)[number]) => void) | undefined;
const claims: string[] = [];
/** Flipped to false to play the client that lost the race for a request. */
let grantClaims = true;
let listener: Listener | null = null;

mock.module('@/lib/runtime-fetch', () => ({
  runtimeFetch: mock(async (path: string, init?: { body?: string }) => {
    const body = JSON.parse(init?.body ?? '{}');
    if (path.endsWith('/claim')) {
      claims.push(body.requestId);
      return { ok: true, status: 200, json: async () => ({ granted: grantClaims }) };
    }
    posted.push(body);
    onResult?.(body);
    return { ok: true, status: 200 };
  }),
}));
mock.module('@/lib/openchamberEvents', () => ({
  subscribeOpenchamberEvents: (handler: Listener) => {
    listener = handler;
    return () => { listener = null; };
  },
}));

const {
  registerBrowserCloser,
  registerBrowserController,
  registerBrowserOpener,
  registerBrowserProfileController,
  registerSleepingBrowserTab,
  setShownBrowserTab,
} = await import('./controlClient');

/** A request from an older server or a caller with no session. */
const UNKNOWN_CONTEXT: RequestContext = { directory: null, sessionId: null };
/** The project every tab below lives in unless a test says otherwise. */
const REPO = '/repo';

/** Registrations are module-global, so every test unwinds its own. */
const cleanups: Array<() => void> = [];

const emitOpen = (parameters: Record<string, unknown>, context: RequestContext = UNKNOWN_CONTEXT): void => {
  listener?.({ type: 'browser-control-request', requestId: 'req-1', action: 'browser.open', parameters, context });
};

const emit = (action: string, parameters: Record<string, unknown>, context: RequestContext = UNKNOWN_CONTEXT): void => {
  listener?.({ type: 'browser-control-request', requestId: 'req-1', action, parameters, context });
};

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** A mounted tab that records the actions it ran. */
const tab = (
  tabId: string,
  ran: string[],
  { directory = REPO, ownerSessionId = null }: { directory?: string; ownerSessionId?: string | null } = {},
) => registerBrowserController({
  tabId,
  directory,
  ownerSessionId,
  describe: () => ({ title: `Title ${tabId}`, url: `https://${tabId}.test/` }),
  run: async (action) => { ran.push(`${tabId}:${action}`); return { url: `https://${tabId}.test/` }; },
});

const resetRequests = (): void => {
  posted.length = 0;
  claims.length = 0;
  grantClaims = true;
  setShownBrowserTab(REPO, null);
};

describe('opening a page before any view exists', () => {
  beforeEach(resetRequests);

  afterEach(() => {
    while (cleanups.length > 0) cleanups.pop()?.();
  });

  test('lets the view that the open created apply the layout that was asked for', async () => {
    const opened: string[] = [];
    const ran: Array<{ action: string; parameters: Record<string, unknown> }> = [];

    cleanups.push(registerBrowserOpener((url) => {
      opened.push(url);
      // The pane mounts a moment after the tab is created, as it does in the app.
      setTimeout(() => {
        cleanups.push(registerBrowserController({
          tabId: 'tab-new',
          directory: REPO,
          ownerSessionId: null,
          describe: () => ({ title: '', url: '' }),
          run: async (action, parameters) => {
            ran.push({ action, parameters });
            return { viewport: { mode: 'mobile', width: 390, height: 844 } };
          },
        }));
      }, 120);
      return 'tab-new';
    }));

    emitOpen({ url: 'https://example.test', viewport: 'mobile' });
    await wait(400);

    expect(opened).toEqual(['https://example.test']);
    expect(ran).toEqual([{ action: 'browser.resize', parameters: { viewport: 'mobile' } }]);
    expect(posted[0]?.data).toEqual({
      url: 'https://example.test',
      opened: true,
      tabId: 'tab-new',
      viewportApplied: true,
      viewport: { mode: 'mobile', width: 390, height: 844 },
      drivable: false,
    });
  });

  test('does nothing at all when another client was granted the request', async () => {
    grantClaims = false;
    const opened: string[] = [];
    const ran: string[] = [];
    cleanups.push(registerBrowserOpener((url) => { opened.push(url); return 'tab-new'; }));
    cleanups.push(tab('tab-1', ran));

    emitOpen({ url: 'https://example.test' });
    await wait(50);

    expect(claims).toEqual(['req-1']);
    // The losing client must not act: a late result cannot undo a click.
    expect(ran).toEqual([]);
    expect(opened).toEqual([]);
    expect(posted).toEqual([]);
  });

  test('claims the request before touching a page', async () => {
    const ran: string[] = [];
    cleanups.push(tab('tab-1', ran));

    emit('browser.click', { selector: 'button' });
    await wait(50);

    expect(claims).toEqual(['req-1']);
    expect(ran).toEqual(['tab-1:browser.click']);
  });

  test('does not wait for a view when no layout was requested', async () => {
    cleanups.push(registerBrowserOpener(() => 'tab-new'));

    emitOpen({ url: 'https://example.test' });
    await wait(20);

    expect(posted[0]?.data).toEqual({ url: 'https://example.test', opened: true, tabId: 'tab-new', drivable: false });
  });

  test('on a driving host, an open reports that the page can be driven', async () => {
    // Only an Electron renderer can drive the page it shows.
    Object.defineProperty(globalThis, 'window', { value: Object.assign(new EventTarget(), { __OPENCHAMBER_ELECTRON__: {} }), configurable: true, writable: true });
    cleanups.push(() => Reflect.deleteProperty(globalThis, 'window'));
    cleanups.push(registerBrowserOpener(() => 'tab-new'));

    emitOpen({ url: 'https://example.test' });
    await wait(20);

    expect(posted[0]?.data).toEqual({ url: 'https://example.test', opened: true, tabId: 'tab-new', drivable: true });
  });

  test('says the layout was not applied when no view ever appears', async () => {
    cleanups.push(registerBrowserOpener(() => 'tab-new'));

    emitOpen({ url: 'https://example.test', viewport: 'mobile' });
    // Past the client's own attach deadline.
    await wait(2_400);

    const data = posted[0]?.data as { viewportApplied?: boolean; note?: string };
    expect(data.viewportApplied).toBe(false);
    expect(typeof data.note).toBe('string');
  });
});

describe('browser profile requests', () => {
  beforeEach(resetRequests);

  afterEach(() => {
    while (cleanups.length > 0) cleanups.pop()?.();
  });

  test('lists and creates profile metadata without selecting a profile', async () => {
    cleanups.push(registerBrowserProfileController({
      list: async () => [{ id: 'Main', name: 'Main', cookies: ['secret'] }],
      create: async (name) => ({ id: 'f80948e9-7bd2-4eaa-905e-e8714d894c77', name, cookies: ['secret'] }),
    }));

    emit('browser.profiles.list', {});
    await wait(10);
    emit('browser.profiles.create', { name: 'Research' });
    await wait(10);

    expect(posted.map(({ data }) => data)).toEqual([
      { profiles: [{ id: 'Main', name: 'Main' }] },
      { profile: { id: 'f80948e9-7bd2-4eaa-905e-e8714d894c77', name: 'Research' } },
    ]);
    expect(claims).toEqual(['req-1', 'req-1']);
  });

  test('refuses a legacy profile deletion request without dispatching to a tab', async () => {
    const profileId = 'f80948e9-7bd2-4eaa-905e-e8714d894c77';
    const ran: string[] = [];
    cleanups.push(tab('profile-page', ran));

    emit('browser.profiles.delete', { profileId, tabId: 'profile-page' });
    await wait(10);

    expect(ran).toEqual([]);
    expect(posted[0]).toEqual({
      requestId: 'req-1',
      ok: false,
      error: 'Browser profiles can only be deleted from the desktop interface.',
    });
  });

  test('does not expose the desktop profile controller to isolated spaces', async () => {
    const calls: string[] = [];
    const profileId = 'f80948e9-7bd2-4eaa-905e-e8714d894c77';
    cleanups.push(registerBrowserProfileController({
      list: async () => { calls.push('list'); return []; },
      create: async (name) => { calls.push('create'); return { id: profileId, name }; },
    }));
    const context = { ...UNKNOWN_CONTEXT, directory: '/spaces/0123456789ab/project' };
    emit('browser.profiles.list', {}, context);
    emit('browser.profiles.create', { name: 'Research' }, context);
    await wait(10);

    expect(calls).toEqual([]);
    expect(posted.map(({ error }) => error)).toEqual(Array(2).fill('Browser profiles are unavailable in isolated spaces.'));
  });

  test('opens in the requested profile and never falls back when the opener refuses it', async () => {
    const opened: Array<{ url: string; profileId?: string }> = [];
    const ran: string[] = [];
    cleanups.push(registerBrowserOpener((url, _context, profileId) => {
      opened.push({ url, profileId });
      return 'agent-tab';
    }));
    cleanups.push(tab('user-tab', ran));

    emitOpen({ url: 'https://example.test', profileId: 'Main' });
    await wait(10);
    expect(opened).toEqual([{ url: 'https://example.test', profileId: 'Main' }]);
    expect(ran).toEqual([]);

    cleanups.push(registerBrowserOpener(() => null));
    emitOpen({ url: 'https://example.test', profileId: 'f80948e9-7bd2-4eaa-905e-e8714d894c77' });
    await wait(10);
    expect(posted.at(-1)?.ok).toBe(false);
    expect(ran).toEqual([]);
  });

  test('rejects noncanonical profile ids before opening a tab', async () => {
    const opened: string[] = [];
    cleanups.push(registerBrowserOpener((url) => { opened.push(url); return 'new-tab'; }));

    emitOpen({ url: 'https://example.test', profileId: 'F80948E9-7BD2-4EAA-905E-E8714D894C77' });
    await wait(10);

    expect(opened).toEqual([]);
    expect(posted[0]?.ok).toBe(false);
  });

  test.each(['implicit', 'explicit'] as const)('remote desktop keeps %s actions out of a local named-profile tab', async (selection) => {
    const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
    Object.defineProperty(globalThis, 'window', {
      value: Object.assign(new EventTarget(), { __OPENCHAMBER_ELECTRON__: { runtime: 'electron' } }), configurable: true, writable: true,
    });
    cleanups.push(() => {
      if (previousWindow) Object.defineProperty(globalThis, 'window', previousWindow);
      else Reflect.deleteProperty(globalThis, 'window');
    });
    const key = spyOn(runtime, 'getRuntimeKey').mockReturnValue('local');
    cleanups.push(() => key.mockRestore());
    const context = { directory: '/profile-fixture', sessionId: 'fixture-session' };
    const url = 'https://fixture.invalid/';
    const store = useUIStore.getState();
    const { browserProfiles, contextPanelByDirectory } = store;
    cleanups.push(() => useUIStore.setState({ browserProfiles, contextPanelByDirectory }));

    const profile = store.createBrowserProfile('Broker fixture');
    if (!profile) throw new Error('Named browser profile fixture was not created');
    const tabId = store.openAgentBrowserTab(context.directory, url, context.sessionId, profile.id);
    if (!tabId) throw new Error('Local named-profile tab fixture was not opened');
    cleanups.push(() => forgetBrowserTabOpenedWithAddress(context.directory, tabId));
    const { tabs } = selectBrowserProfileTabs(useUIStore.getState(), context.directory, profile.id);
    const savedTab = tabs.find((entry) => entry.id === tabId);
    if (!savedTab || savedTab.profileId !== profile.id || savedTab.ownerSessionId !== context.sessionId) {
      throw new Error('Store did not assign the local tab to the fixture profile and session');
    }

    const ran: string[] = [];
    cleanups.push(registerBrowserController({
      tabId: savedTab.id,
      directory: context.directory,
      ownerSessionId: savedTab.ownerSessionId,
      describe: () => ({ title: '', url }),
      run: async (action) => { ran.push(action); return { url }; },
    }));
    cleanups.push(() => endAgentTurn(context.sessionId));
    const parameters = selection === 'explicit' ? { tabId } : {};
    const snapshot = () => new Promise<(typeof posted)[number]>((resolve) => {
      onResult = resolve;
      emit('browser.snapshot', parameters, context);
    });
    cleanups.push(() => { onResult = undefined; });

    expect(await snapshot()).toMatchObject({ requestId: 'req-1', ok: true, data: { url } });
    expect(ran).toEqual(['browser.snapshot']);

    key.mockReturnValue('host:fixture');
    const result = await snapshot();
    expect({ ok: result.ok, dispatched: ran.length }).toEqual({ ok: false, dispatched: 1 });
  }, 2_000);
});

describe('choosing the tab an action runs in', () => {
  beforeEach(resetRequests);

  afterEach(() => {
    while (cleanups.length > 0) cleanups.pop()?.();
  });

  test('runs in the tab the user sees, not the one that registered last', async () => {
    const ran: string[] = [];
    cleanups.push(tab('shown', ran));
    cleanups.push(tab('background', ran));
    setShownBrowserTab(REPO, 'shown');

    emit('browser.click', { selector: 'button' });
    await wait(50);

    expect(ran).toEqual(['shown:browser.click']);
  });

  test('routes browser.select with its option criterion', async () => {
    const seen: Array<{ action: string; parameters: Record<string, unknown> }> = [];
    cleanups.push(registerBrowserController({
      tabId: 'shown',
      directory: REPO,
      ownerSessionId: null,
      describe: () => ({ title: '', url: '' }),
      run: async (action, parameters) => { seen.push({ action, parameters }); return {}; },
    }));
    setShownBrowserTab(REPO, 'shown');

    emit('browser.select', { selector: '#country', label: 'Canada' });
    await wait(50);

    expect(seen).toEqual([{ action: 'browser.select', parameters: { selector: '#country', label: 'Canada' } }]);
  });

  test('runs in the named tab and passes the rest of the parameters without tabId', async () => {
    const seen: Array<Record<string, unknown>> = [];
    cleanups.push(tab('shown', []));
    cleanups.push(registerBrowserController({
      tabId: 'background',
      directory: REPO,
      ownerSessionId: null,
      describe: () => ({ title: '', url: '' }),
      run: async (_action, parameters) => { seen.push(parameters); return {}; },
    }));
    setShownBrowserTab(REPO, 'shown');

    emit('browser.click', { selector: 'button', tabId: 'background' });
    await wait(50);

    expect(seen).toEqual([{ selector: 'button' }]);
  });

  test('lists every tab in a snapshot, marking the one the user sees', async () => {
    cleanups.push(tab('shown', []));
    cleanups.push(tab('background', []));
    setShownBrowserTab(REPO, 'shown');

    emit('browser.snapshot', {});
    await wait(50);

    expect(posted[0]?.data).toEqual({
      url: 'https://shown.test/',
      tabs: [
        { id: 'shown', title: 'Title shown', url: 'https://shown.test/', owner: 'user', active: true },
        { id: 'background', title: 'Title background', url: 'https://background.test/', owner: 'user', active: false },
      ],
    });
  });

  test('refuses an unknown tab instead of acting on another one', async () => {
    const ran: string[] = [];
    cleanups.push(tab('shown', ran));

    emit('browser.click', { selector: 'button', tabId: 'gone' });
    await wait(600);

    expect(ran).toEqual([]);
    expect(posted[0]?.ok).toBe(false);
    expect(posted[0]?.error).toContain('no browser tab with id gone');
  });

  test('opens a page in a new background tab instead of replacing the one the user sees', async () => {
    const ran: string[] = [];
    const opened: string[] = [];
    cleanups.push(tab('shown', ran));
    setShownBrowserTab(REPO, 'shown');
    cleanups.push(registerBrowserOpener((url) => { opened.push(url); return 'agent-tab'; }));

    emit('browser.open', { url: 'https://example.test' });
    await wait(50);

    expect(ran).toEqual([]);
    expect(opened).toEqual(['https://example.test']);
    expect(posted[0]?.data).toEqual({ url: 'https://example.test', opened: true, tabId: 'agent-tab', drivable: false });
  });

  test('navigates the named tab when browser.open gives one', async () => {
    const ran: string[] = [];
    const opened: string[] = [];
    cleanups.push(tab('agent-tab', ran));
    cleanups.push(registerBrowserOpener((url) => { opened.push(url); return 'other'; }));

    emit('browser.open', { url: 'https://example.test', tabId: 'agent-tab' });
    await wait(50);

    expect(opened).toEqual([]);
    expect(ran).toEqual(['agent-tab:browser.open']);
  });
});

/**
 * Regression coverage for https://github.com/openchamber/openchamber/issues/3313:
 * two sessions sharing one browser panel must not read or drive each other's
 * pages, and a page opened by a session in another project lands in that
 * project.
 */
describe('tabs belong to the session that opened them', () => {
  beforeEach(resetRequests);

  afterEach(() => {
    while (cleanups.length > 0) cleanups.pop()?.();
  });

  const sessionA: RequestContext = { directory: '/repo-a', sessionId: 'ses_a' };
  const sessionB: RequestContext = { directory: '/repo-b', sessionId: 'ses_b' };

  test.each(['same project', 'other project'] as const)('explicit tab lookup stays scoped: %s', async (scope) => {
    const sameProject = scope === 'same project';
    const ran: string[] = [];
    const directory = sameProject ? '/repo-a' : '/repo-b';
    cleanups.push(tab('scoped-tab', ran, { directory, ownerSessionId: 'ses_a' }));
    setShownBrowserTab(directory, 'scoped-tab');

    emit('browser.snapshot', { tabId: 'scoped-tab' }, sessionA);
    await wait(sameProject ? 50 : 600);

    expect(posted).toHaveLength(1);
    expect(posted[0]?.ok).toBe(sameProject);
    expect(ran).toEqual(sameProject ? ['scoped-tab:browser.snapshot'] : []);
  });

  test('opens the tab with the calling session and its project', async () => {
    const contexts: RequestContext[] = [];
    cleanups.push(registerBrowserOpener((_url, context) => { contexts.push(context); return 'tab-a'; }));

    emitOpen({ url: 'https://a.test' }, sessionA);
    await wait(20);

    expect(contexts).toEqual([sessionA]);
  });

  test("an action without tabId runs in the session's own tab, not the one on screen", async () => {
    const ran: string[] = [];
    cleanups.push(tab('tab-a', ran, { directory: '/repo-a', ownerSessionId: 'ses_a' }));
    cleanups.push(tab('tab-b', ran, { directory: '/repo-b', ownerSessionId: 'ses_b' }));
    setShownBrowserTab('/repo-b', 'tab-b');

    emit('browser.snapshot', {}, sessionA);
    await wait(50);

    expect(ran).toEqual(['tab-a:browser.snapshot']);
  });

  test('returns to the tab the session opened last', async () => {
    const ran: string[] = [];
    cleanups.push(tab('tab-a1', ran, { directory: '/repo-a', ownerSessionId: 'ses_a' }));
    cleanups.push(registerBrowserOpener(() => 'tab-a2'));
    emitOpen({ url: 'https://a2.test' }, sessionA);
    await wait(20);
    cleanups.push(tab('tab-a2', ran, { directory: '/repo-a', ownerSessionId: 'ses_a' }));
    // A tab of the same session that registers later, as a restored one does
    // when it wakes, does not take over.
    cleanups.push(tab('tab-a3', ran, { directory: '/repo-a', ownerSessionId: 'ses_a' }));
    posted.length = 0;

    emit('browser.click', { selector: 'button' }, sessionA);
    await wait(50);

    expect(ran).toEqual(['tab-a2:browser.click']);
  });

  test("never drives another session's tab, and says why", async () => {
    const ran: string[] = [];
    cleanups.push(tab('tab-a', ran, { directory: '/repo-b', ownerSessionId: 'ses_a' }));
    setShownBrowserTab('/repo-b', 'tab-a');

    emit('browser.click', { selector: 'button' }, sessionB);
    await wait(600);

    expect(ran).toEqual([]);
    expect(posted[0]?.ok).toBe(false);
    expect(posted[0]?.error).toContain('no browser tab of its own');
    // Another session's tab in the caller's project is listed, so the agent
    // can still use it when the user asks for it by name.
    expect(posted[0]?.error).toContain('tab-a');
  });

  test("uses the user's tab on screen when the session has none of its own", async () => {
    const ran: string[] = [];
    cleanups.push(tab('mine', ran, { directory: '/repo-b' }));
    setShownBrowserTab('/repo-b', 'mine');

    emit('browser.snapshot', {}, sessionB);
    // Past the head start a client holding the session's own tab gets.
    await wait(600);

    expect(ran).toEqual(['mine:browser.snapshot']);
    expect(posted[0]?.data).toEqual({
      url: 'https://mine.test/',
      tabs: [{ id: 'mine', title: 'Title mine', url: 'https://mine.test/', owner: 'user', active: true }],
    });
  });

  test("leaves the user's tab alone when it is in another project", async () => {
    const ran: string[] = [];
    cleanups.push(tab('mine', ran, { directory: '/repo-b' }));
    setShownBrowserTab('/repo-b', 'mine');

    emit('browser.click', { selector: 'button' }, sessionA);
    await wait(600);

    expect(ran).toEqual([]);
    expect(posted[0]?.ok).toBe(false);
    // Not offered as a target either.
    expect(posted[0]?.error).not.toContain('mine');
  });

  test("lets a client holding the session's own tab claim before falling back to the user's tab", async () => {
    const ran: string[] = [];
    cleanups.push(tab('mine', ran, { directory: '/repo-a' }));
    setShownBrowserTab('/repo-a', 'mine');

    emit('browser.click', { selector: 'button' }, sessionA);
    await wait(100);
    expect(claims).toEqual([]);

    await wait(500);
    expect(claims).toEqual(['req-1']);
    expect(ran).toEqual(['mine:browser.click']);
  });

  test("a request with no session stays out of another project's agent tab", async () => {
    const ran: string[] = [];
    cleanups.push(tab('elsewhere', ran, { directory: '/repo-c', ownerSessionId: 'ses_c' }));

    emit('browser.click', { selector: 'button' });
    await wait(50);

    expect(ran).toEqual([]);
    expect(claims).toEqual([]);
  });

  test('a named tab runs wherever it belongs, and the listing says who opened each', async () => {
    const ran: string[] = [];
    cleanups.push(tab('tab-a', ran, { directory: '/repo-a', ownerSessionId: 'ses_a' }));
    cleanups.push(tab('tab-b', ran, { directory: '/repo-a', ownerSessionId: 'ses_b' }));
    cleanups.push(tab('elsewhere', ran, { directory: '/repo-c', ownerSessionId: 'ses_c' }));

    emit('browser.snapshot', { tabId: 'tab-b' }, sessionA);
    await wait(50);

    expect(ran).toEqual(['tab-b:browser.snapshot']);
    expect(posted[0]?.data).toEqual({
      url: 'https://tab-b.test/',
      tabs: [
        { id: 'tab-a', title: 'Title tab-a', url: 'https://tab-a.test/', owner: 'you', active: true },
        { id: 'tab-b', title: 'Title tab-b', url: 'https://tab-b.test/', owner: 'another session', active: false },
      ],
    });
  });
});

describe('tabs that have not loaded their page yet', () => {
  beforeEach(resetRequests);

  afterEach(() => {
    while (cleanups.length > 0) cleanups.pop()?.();
  });

  /** A sleeping tab whose view mounts a moment after it is woken, as in the app. */
  const sleepingTab = (tabId: string, ran: string[], woken: string[]) => {
    let release = () => {};
    release = registerSleepingBrowserTab({
      tabId,
      directory: REPO,
      ownerSessionId: null,
      describe: () => ({ title: '', url: `https://${tabId}.test/` }),
      wake: () => {
        woken.push(tabId);
        setTimeout(() => {
          release();
          cleanups.push(tab(tabId, ran));
        }, 80);
      },
    });
    return () => release();
  };

  test('lists sleeping tabs without waking them', async () => {
    const woken: string[] = [];
    cleanups.push(registerBrowserController({
      tabId: 'loaded',
      directory: REPO,
      ownerSessionId: null,
      describe: () => ({ title: 'Loaded', url: 'https://loaded.test/' }),
      run: async () => ({ url: 'https://loaded.test/' }),
    }));
    cleanups.push(sleepingTab('asleep', [], woken));
    setShownBrowserTab(REPO, 'loaded');

    emit('browser.snapshot', {});
    await wait(50);

    expect(woken).toEqual([]);
    expect(posted[0]?.data).toEqual({
      url: 'https://loaded.test/',
      tabs: [
        { id: 'loaded', title: 'Loaded', url: 'https://loaded.test/', owner: 'user', active: true },
        { id: 'asleep', title: '', url: 'https://asleep.test/', owner: 'user', active: false },
      ],
    });
  });

  test('wakes a named sleeping tab only after the claim, then runs there', async () => {
    const ran: string[] = [];
    const woken: string[] = [];
    cleanups.push(sleepingTab('asleep', ran, woken));

    grantClaims = false;
    emit('browser.click', { selector: 'button', tabId: 'asleep' });
    await wait(200);
    expect(woken).toEqual([]);

    grantClaims = true;
    emit('browser.click', { selector: 'button', tabId: 'asleep' });
    await wait(300);
    expect(woken).toEqual(['asleep']);
    expect(ran).toEqual(['asleep:browser.click']);
    expect(posted[0]?.ok).toBe(true);
  });

  test('wakes the shown tab when an action names none', async () => {
    const ran: string[] = [];
    const woken: string[] = [];
    cleanups.push(sleepingTab('shown-asleep', ran, woken));
    setShownBrowserTab(REPO, 'shown-asleep');

    emit('browser.snapshot', {});
    await wait(300);

    expect(woken).toEqual(['shown-asleep']);
    expect(ran).toEqual(['shown-asleep:browser.snapshot']);
  });

  test('says so when a woken tab never gets a view', async () => {
    cleanups.push(registerSleepingBrowserTab({
      tabId: 'stuck',
      directory: REPO,
      ownerSessionId: null,
      describe: () => ({ title: '', url: '' }),
      wake: () => {},
    }));

    emit('browser.click', { selector: 'button', tabId: 'stuck' });
    await wait(2_400);

    expect(posted[0]?.ok).toBe(false);
    expect(posted[0]?.error).toContain('could not be loaded');
  });
});

/**
 * Closing is panel state, and only a tab the calling session opened may be
 * closed. The user's own tab and another session's tab are refused, however
 * they are reached.
 */
describe('closing a tab the session opened', () => {
  beforeEach(resetRequests);

  afterEach(() => {
    while (cleanups.length > 0) cleanups.pop()?.();
  });

  const sessionA: RequestContext = { directory: '/repo-a', sessionId: 'ses_a' };

  /** A panel closer that records what it was asked to remove. */
  const closer = () => {
    const closed: Array<{ directory: string; tabId: string }> = [];
    const cleanup = registerBrowserCloser((directory, tabId) => {
      closed.push({ directory, tabId });
      return true;
    });
    return { closed, cleanup };
  };

  test('closes the session\'s own tab, not the one the user sees', async () => {
    const ran: string[] = [];
    cleanups.push(tab('tab-a', ran, { directory: '/repo-a', ownerSessionId: 'ses_a' }));
    cleanups.push(tab('mine', ran, { directory: '/repo-a' }));
    setShownBrowserTab('/repo-a', 'mine');
    const { closed, cleanup } = closer();
    cleanups.push(cleanup);

    emit('browser.close', {}, sessionA);
    await wait(50);

    expect(closed).toEqual([{ directory: '/repo-a', tabId: 'tab-a' }]);
    expect(posted[0]).toEqual({ requestId: 'req-1', ok: true, data: { closed: true, tabId: 'tab-a' } });
  });

  test('closes a named tab the session opened', async () => {
    const ran: string[] = [];
    cleanups.push(tab('tab-a', ran, { directory: '/repo-a', ownerSessionId: 'ses_a' }));
    cleanups.push(tab('tab-a2', ran, { directory: '/repo-a', ownerSessionId: 'ses_a' }));
    const { closed, cleanup } = closer();
    cleanups.push(cleanup);

    emit('browser.close', { tabId: 'tab-a' }, sessionA);
    await wait(50);

    expect(closed).toEqual([{ directory: '/repo-a', tabId: 'tab-a' }]);
    expect(posted[0]?.data).toEqual({ closed: true, tabId: 'tab-a' });
  });

  test("never closes the user's tab, even when it is the one on screen", async () => {
    const ran: string[] = [];
    cleanups.push(tab('mine', ran, { directory: '/repo-a' }));
    setShownBrowserTab('/repo-a', 'mine');
    const { closed, cleanup } = closer();
    cleanups.push(cleanup);

    emit('browser.close', {}, sessionA);
    // Past the head start a client holding the session's own tab gets.
    await wait(600);

    expect(closed).toEqual([]);
    expect(posted[0]?.ok).toBe(false);
    expect(posted[0]?.error).toContain('never close a tab the user opened');
  });

  test('refuses to close a tab another session opened, named by tabId', async () => {
    const ran: string[] = [];
    cleanups.push(tab('tab-b', ran, { directory: '/repo-a', ownerSessionId: 'ses_b' }));
    const { closed, cleanup } = closer();
    cleanups.push(cleanup);

    emit('browser.close', { tabId: 'tab-b' }, sessionA);
    await wait(50);

    expect(closed).toEqual([]);
    expect(posted[0]?.ok).toBe(false);
    expect(posted[0]?.error).toContain('was not opened by this session');
  });

  test('says there is no browser to close a tab in when none is registered', async () => {
    const ran: string[] = [];
    cleanups.push(tab('tab-a', ran, { directory: '/repo-a', ownerSessionId: 'ses_a' }));

    emit('browser.close', { tabId: 'tab-a' }, sessionA);
    await wait(50);

    expect(posted[0]?.ok).toBe(false);
    expect(posted[0]?.error).toContain('no browser here to close a tab in');
  });

  test("refuses a caller with no session, even naming the user's tab", async () => {
    const ran: string[] = [];
    cleanups.push(tab('mine', ran, { directory: REPO }));
    setShownBrowserTab(REPO, 'mine');
    const { closed, cleanup } = closer();
    cleanups.push(cleanup);

    // A user tab has ownerSessionId null; a caller with no session must not
    // match it and close it.
    emit('browser.close', { tabId: 'mine' }, UNKNOWN_CONTEXT);
    await wait(600);

    expect(closed).toEqual([]);
    expect(posted[0]?.ok).toBe(false);
    expect(posted[0]?.error).toContain('did not come from a session');
  });

  test('answers "no such tab" when the named tab is gone and a closer is registered', async () => {
    const { closed, cleanup } = closer();
    cleanups.push(cleanup);

    emit('browser.close', { tabId: 'gone' }, sessionA);
    await wait(600);

    expect(closed).toEqual([]);
    expect(posted[0]?.ok).toBe(false);
    expect(posted[0]?.error).toContain('no browser tab with id gone');
  });
});

const loadAgentControl = async () => {
  try {
    return await import('./agentControl');
  } catch {
    return null;
  }
};

describe('agent control integration', () => {
  beforeEach(resetRequests);

  afterEach(async () => {
    while (cleanups.length > 0) cleanups.pop()?.();
    const control = await loadAgentControl();
    control?.resetAgentTabControlForTests?.();
  });

  const caller: RequestContext = { directory: REPO, sessionId: 'session-agent' };

  test('an identical tab ID in another project has its own controller and human lock', async () => {
    const control = await loadAgentControl();
    if (!control) throw new Error('Missing browser control');
    const id = 'shared-tab';
    const a: string[] = [];
    const b: string[] = [];
    cleanups.push(tab(id, a, { directory: REPO }));
    cleanups.push(tab(id, b, { directory: '/other' }));
    const aKey = control.browserTabControlKey(REPO, id);
    const bKey = control.browserTabControlKey('/other', id);
    control.takeOverAgentTab(aKey);
    control.returnAgentTab(bKey);
    emit('browser.snapshot', { tabId: id }, caller);
    await wait(50);
    expect(posted[0]?.ok).toBe(false);
    emit('browser.snapshot', { tabId: id }, { directory: '/other', sessionId: 'other-agent' });
    await wait(50);
    expect(posted[1]?.ok).toBe(true);
    expect(a).toEqual([]);
    expect(b).toEqual(['shared-tab:browser.snapshot']);
    expect(control.getAgentTabControl(aKey)?.mode).toBe('human');
  });

  test('refuses an action on a human-controlled tab before calling its controller', async () => {
    const control = await loadAgentControl();
    expect(control).not.toBeNull();
    if (!control) return;
    const ran: string[] = [];
    cleanups.push(tab('tab-human', ran));
    control.takeOverAgentTab(control.browserTabControlKey(REPO, 'tab-human'));

    emit('browser.click', { tabId: 'tab-human', selector: '#submit' }, caller);
    await wait(50);

    expect(ran).toEqual([]);
    expect(posted[0]?.ok).toBe(false);
    expect(posted[0]?.error).toContain('user has taken control');
  });

  test('takeover aborts a running action and answers with the takeover reason', async () => {
    const control = await loadAgentControl();
    expect(control).not.toBeNull();
    if (!control) return;
    let receivedSignal: AbortSignal | undefined;
    let markStarted = () => {};
    const started = new Promise<void>((resolve) => { markStarted = resolve; });
    cleanups.push(registerBrowserController({
      tabId: 'tab-takeover-running',
      directory: REPO,
      ownerSessionId: 'session-agent',
      describe: () => ({ title: '', url: '' }),
      run: async (_action, _parameters, signal?: AbortSignal) => {
        receivedSignal = signal;
        markStarted();
        return new Promise((_resolve, reject) => {
          signal?.addEventListener('abort', () => reject(signal.reason), { once: true });
        });
      },
    }));

    emit('browser.click', { tabId: 'tab-takeover-running', selector: '#submit' }, caller);
    await started;
    control.takeOverAgentTab(control.browserTabControlKey(REPO, 'tab-takeover-running'));
    await wait(20);

    expect(receivedSignal?.aborted).toBe(true);
    expect(posted[0]?.ok).toBe(false);
    expect(posted[0]?.error).toContain('user has taken control');
  });

  test('passes an AbortSignal to the controller and answers cancellation as a failure', async () => {
    const control = await loadAgentControl();
    expect(control).not.toBeNull();
    if (!control) return;
    let receivedSignal: AbortSignal | undefined;
    cleanups.push(registerBrowserController({
      tabId: 'tab-cancel',
      directory: REPO,
      ownerSessionId: 'session-agent',
      describe: () => ({ title: '', url: '' }),
      run: async (_action, _parameters, signal?: AbortSignal) => {
        receivedSignal = signal;
        return new Promise((_resolve, reject) => {
          signal?.addEventListener('abort', () => reject(signal.reason), { once: true });
        });
      },
    }));

    emit('browser.click', { tabId: 'tab-cancel', selector: '#submit' }, caller);
    await wait(20);
    expect(receivedSignal).toBeInstanceOf(AbortSignal);
    listener?.({ type: 'browser-control-cancel', requestId: 'req-1' });
    await wait(20);

    expect(receivedSignal?.aborted).toBe(true);
    expect(posted[0]?.ok).toBe(false);
  });

  test('waits for the user to take over and hand back a valid control request', async () => {
    const control = await loadAgentControl();
    expect(control).not.toBeNull();
    if (!control) return;
    cleanups.push(tab('tab-help', [], { ownerSessionId: 'session-agent' }));

    emit('browser.requestControl', { reason: 'Enter the verification code', timeoutSeconds: 30 }, caller);
    await wait(20);
    const key = control.browserTabControlKey(REPO, 'tab-help');
    expect(control.getAgentTabControl(key)).toEqual({
      mode: 'help',
      sessionId: 'session-agent',
      reason: 'Enter the verification code',
    });
    expect(posted).toEqual([]);

    control.takeOverAgentTab(key);
    control.returnAgentTab(key);
    await wait(20);

    expect(posted[0]).toEqual({ requestId: 'req-1', ok: true, data: { handedBack: true } });
  });

  test('rejects a missing or blank control-request reason without entering help', async () => {
    const control = await loadAgentControl();
    expect(control).not.toBeNull();
    if (!control) return;
    cleanups.push(tab('tab-help-invalid', [], { ownerSessionId: 'session-agent' }));

    emit('browser.requestControl', { reason: '   ', timeoutSeconds: 30 }, caller);
    await wait(20);

    expect(control.getAgentTabControl(control.browserTabControlKey(REPO, 'tab-help-invalid'))).toBeNull();
    expect(posted[0]?.ok).toBe(false);
  });

  test('marks a tab as agent-controlled after a successful action', async () => {
    const control = await loadAgentControl();
    expect(control).not.toBeNull();
    if (!control) return;
    cleanups.push(tab('tab-agent', [], { ownerSessionId: 'session-agent' }));

    emit('browser.click', { tabId: 'tab-agent', selector: '#submit' }, caller);
    await wait(20);

    expect(posted[0]?.ok).toBe(true);
    expect(control.getAgentTabControl(control.browserTabControlKey(REPO, 'tab-agent'))).toEqual({ mode: 'agent', sessionId: 'session-agent', reason: null });
  });
});
