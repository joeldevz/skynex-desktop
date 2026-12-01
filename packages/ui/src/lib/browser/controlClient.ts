/**
 * Client half of agent browser control.
 *
 * The server broadcasts a browser request to every connected client, because it
 * cannot know which one is showing the browser panel. More than one may be able
 * to serve it, so a client asks the server for the request before doing
 * anything, and acts only if it is granted. Deciding by whose result arrives
 * first would be too late — by then every client has already clicked.
 *
 * `browser.open` is the exception: it is handled even with no view attached,
 * since opening a tab is precisely what creates one. The view it creates then
 * takes over the rest of that same request, so asking for a layout while
 * opening does not cost the agent a second call.
 *
 * Every browser tab registers its view under the tab's id, with the project it
 * belongs to and the session whose agent opened it (none for the user's own
 * tabs). An action with a `tabId` goes to that tab. Without one it goes to the
 * calling session's tab: the one the user is looking at if it is the
 * session's, else the one the session last opened or worked in. A session
 * with no tab of its own gets the tab the user is looking at, if that tab is
 * the user's and in the session's project; another session's tab is never
 * picked for it. Acting in a background tab does not switch the user to it.
 * Snapshots list the tabs with their ids and who opened them, so the agent can
 * name one.
 *
 * A request from an unknown session (an older server, or a caller with no
 * session) keeps the earlier rule: the tab the user last looked at.
 *
 * A tab restored from a previous run has no view until something needs it, so
 * it registers as asleep instead. It is listed like any other tab, and an
 * action that lands on it wakes it and waits for its view before running.
 *
 * `browser.close` is handled here rather than by a view: closing is panel
 * state, and no page can remove its own tab. The panel registers a closer, and
 * only a tab the calling session opened is passed to it; the user's tab and
 * another session's tab are refused, never closed.
 */
import { z } from 'zod';
import { agentTabControlError, beginAgentAction, browserTabControlKey, requestAgentTabHelp } from './agentControl';
import { runtimeFetch } from '@/lib/runtime-fetch';
import { subscribeOpenchamberEvents, type BrowserControlRequestContext } from '@/lib/openchamberEvents';
import { normalizeContextPanelDirectoryKey, useUIStore } from '@/stores/useUIStore';
import { MAIN_BROWSER_PROFILE_ID } from '@/components/browser/browserProfile';
import { getRuntimeKey, subscribeRuntimeEndpointWillChange } from '@/lib/runtime-switch';
import { canDriveBrowserPage } from './hostCapability';
import { spaceIdOfDirectory } from '@/lib/spaces/space-route';

type BrowserControlRequest = {
  readonly requestId: string;
  readonly runtimeKey: string;
  readonly signal: AbortSignal;
  readonly action: string;
  readonly parameters: Record<string, unknown>;
  readonly context: BrowserControlRequestContext;
};

/** Public profile metadata. Browser data, including cookies, stays in Electron. */
type BrowserProfileSummary = { readonly id: string; readonly name: string };

/** Only Main or canonical lowercase UUID v4 ids can select an explicit profile. */
const browserProfileIdSchema = z.union([
  z.literal('Main'),
  z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/),
]);

const browserProfileSummarySchema = z.object({ id: browserProfileIdSchema, name: z.string().min(1) });

/** A text request parameter; anything that is not a string reads as empty. */
const textParameter = z.string().catch('');

/** `timeoutSeconds` of `browser.requestControl`. */
const requestControlTimeoutSchema = z.number().int().min(10).max(110);

/** Where a tab belongs; fixed for the tab's lifetime. */
type BrowserTabOwnership = {
  /** The project the tab is in, keyed as the context panel keys it. */
  readonly directory: string;
  /** The session whose agent opened the tab; null for a tab the user opened. */
  readonly ownerSessionId: string | null;
};

/** Implemented by the mounted browser pane. */
type BrowserController = BrowserTabOwnership & {
  /** The browser tab this view belongs to; the id agents pass as `tabId`. */
  readonly tabId: string;
  /** What the tab shows now, for the tab list in snapshots. */
  readonly describe: () => { title: string; url: string };
  /** Runs one action and resolves with its JSON-serializable result. */
  readonly run: (action: string, parameters: Record<string, unknown>, signal?: AbortSignal) => Promise<unknown>;
};

/** A browser tab whose page has not been loaded, registered by the panel. */
type SleepingBrowserTab = BrowserTabOwnership & {
  readonly tabId: string;
  /** What the tab showed when it was last loaded, from its saved state. */
  readonly describe: () => { title: string; url: string };
  /** Loads the tab; its view then registers itself as a controller. */
  readonly wake: () => void;
};

type RegisteredTab = BrowserController | SleepingBrowserTab;

/**
 * Opens a URL in a new background tab for the calling session, in that
 * session's project, and returns the tab's id, or null when this client has
 * nowhere to open one.
 */
type BrowserOpener = (url: string, context: BrowserControlRequestContext, profileId?: string) => string | null;

/** Native profile operations exposed by the integrated desktop browser. */
type BrowserProfileController = {
  readonly list: () => Promise<readonly BrowserProfileSummary[]>;
  readonly create: (name: string) => Promise<BrowserProfileSummary>;
};

/**
 * Closes a browser tab in the panel. Registered by the panel, because closing
 * is panel state: no page view can remove its own tab. Returns whether a tab
 * was actually closed.
 */
type BrowserCloser = (directory: string, tabId: string) => boolean;

/** The session an action came from, with its project keyed like the panel's. */
type Caller = {
  readonly sessionId: string | null;
  readonly directory: string | null;
  readonly runtimeKey: string;
};

const callerOf = ({ context, runtimeKey }: BrowserControlRequest): Caller => ({
  sessionId: context.sessionId,
  directory: context.directory ? normalizeContextPanelDirectoryKey(context.directory) : null,
  runtimeKey,
});

/**
 * How long a freshly opened tab is given to mount its view. A pane appears
 * within a frame or two; this is slack for a busy renderer, not a wait anyone
 * should ever notice.
 */
const VIEW_ATTACH_TIMEOUT_MS = 2_000;
const VIEW_ATTACH_POLL_MS = 50;

/**
 * A client that does not have the tab an action names waits this long before
 * claiming it to answer "no such tab", so the client that has it wins the claim.
 */
const UNKNOWN_TAB_CLAIM_DELAY_MS = 400;

/** Mounted views by tab id, in registration order. */
const controllers = new Map<string, BrowserController>();
/** Tabs with no view yet, by tab id. A mounted view takes precedence. */
const sleepingTabs = new Map<string, SleepingBrowserTab>();
/** The project on screen, keyed as the context panel keys it. */
let shownDirectory: string | null = null;
/** The browser tab the user last had in front of them; counts only while its project is on screen. */
let shownTabId: string | null = null;
/**
 * The tab each session last opened or worked in, so its next action without a
 * `tabId` returns there. Module memory only: after a reload a session falls
 * back to its newest registered tab.
 */
const lastTabBySession = new Map<string, string>();
let opener: BrowserOpener | null = null;
let closer: BrowserCloser | null = null;
let profileController: BrowserProfileController | null = null;
let unsubscribe: (() => void) | null = null;

/**
 * Delivers a result to the server.
 *
 * A dropped result is indistinguishable from an unreachable browser on the
 * agent's side, so a failure here is reported rather than swallowed — that
 * silence is what once turned a missing body parser into an unexplained
 * twenty-second timeout.
 */
/**
 * Asks for the exclusive right to perform a request.
 *
 * A refusal is the normal outcome for a client that lost the race, and so is a
 * failure to ask at all: acting without a grant is what this exists to prevent.
 */
const requestIsCurrent = ({ runtimeKey, signal }: BrowserControlRequest): boolean => (
  !signal.aborted && getRuntimeKey() === runtimeKey
);

const claimRequest = async (request: BrowserControlRequest): Promise<boolean> => {
  if (!requestIsCurrent(request)) return false;
  try {
    const response = await runtimeFetch('/api/browser-control/claim', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ requestId: request.requestId }),
    });
    if (!response.ok) return false;
    const body = await response.json() as { granted?: boolean };
    return body?.granted === true && requestIsCurrent(request);
  } catch {
    return false;
  }
};

const postResult = async (requestId: string, outcome: { ok: boolean; data?: unknown; error?: string }): Promise<void> => {
  try {
    const response = await runtimeFetch('/api/browser-control/result', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ requestId, ...outcome }),
    });
    if (!response.ok) {
      console.warn(
        `[browser-control] the server rejected the result for ${requestId} (HTTP ${response.status}); `
        + 'the agent will see this action time out',
      );
    }
  } catch (error) {
    console.warn(`[browser-control] could not deliver the result for ${requestId}:`, error);
  }
};

/**
 * Waits for a browser view to register itself, or gives up.
 *
 * Polls rather than subscribes because registration is a plain assignment made
 * by whichever pane mounts; a callback would have to be maintained by every
 * caller of `registerBrowserController` for one waiter.
 */
const waitForTab = async (
  tabId: string,
  timeoutMs = VIEW_ATTACH_TIMEOUT_MS,
): Promise<BrowserController | null> => {
  const deadline = Date.now() + timeoutMs;
  while (!controllers.has(tabId) && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, VIEW_ATTACH_POLL_MS));
  }
  return controllers.get(tabId) ?? null;
};

const tabOf = (tabId: string): RegisteredTab | null => controllers.get(tabId) ?? sleepingTabs.get(tabId) ?? null;
const controlKeyOf = (tab: RegisteredTab): string => browserTabControlKey(tab.directory, tab.tabId);

const tabProfileError = (caller: Caller, tab: RegisteredTab): string | null => {
  if (caller.runtimeKey === 'local' || !canDriveBrowserPage()) return null;
  const saved = useUIStore.getState().contextPanelByDirectory[tab.directory]?.tabs.find(
    (entry) => entry.mode === 'browser' && entry.id === tab.tabId,
  );
  if (!saved) return 'The selected browser tab is no longer available.';
  return (saved.profileId ?? MAIN_BROWSER_PROFILE_ID) === MAIN_BROWSER_PROFILE_ID
    ? null
    : 'Named browser profiles require the local desktop runtime.';
};

/** Mounted views first, then sleeping tabs, each in registration order. */
const registeredTabs = (): RegisteredTab[] => [
  ...controllers.values(),
  ...[...sleepingTabs.values()].filter((tab) => !controllers.has(controlKeyOf(tab))),
];

const namedTabKey = (id: string, caller: Caller): string | null => {
  const directory = caller.directory ?? shownDirectory;
  if (!directory) return null;
  const key = browserTabControlKey(directory, id);
  return tabOf(key) ? key : null;
};

/**
 * The tab an action that names none runs in, or null when the caller has
 * none it may use.
 */
const defaultTabFor = (caller: Caller): string | null => {
  const shownCandidate = shownTabId ? tabOf(shownTabId) : null;
  const shown = shownCandidate?.directory === shownDirectory ? shownCandidate : null;
  if (!caller.sessionId) {
    // Unknown caller: the tab the user is looking at, else the most recently
    // registered tab of the project on screen, views before sleeping tabs.
    if (shown) return controlKeyOf(shown);
    const onScreen = registeredTabs().filter((tab) => tab.directory === shownDirectory);
    const views = onScreen.filter((tab) => controllers.has(controlKeyOf(tab)));
    const candidates = views.length > 0 ? views : onScreen;
    return candidates.length > 0 ? controlKeyOf(candidates[candidates.length - 1]) : null;
  }

  if (shown?.ownerSessionId === caller.sessionId) return controlKeyOf(shown);
  const last = lastTabBySession.get(caller.sessionId);
  if (last && tabOf(last)?.ownerSessionId === caller.sessionId) return last;
  const owned = registeredTabs().filter((tab) => tab.ownerSessionId === caller.sessionId);
  if (owned.length > 0) return controlKeyOf(owned[owned.length - 1]);

  // No tab of its own: the user's tab on screen, when it is in this session's
  // project. "Look at what I have open" works; another session's page and
  // another project's page are left alone.
  if (shown && shown.ownerSessionId === null && (!caller.directory || shown.directory === caller.directory)) {
    return controlKeyOf(shown);
  }
  return null;
};

/**
 * The tab an action without tabId may use, but only when this session opened
 * it. Closing must not fall back to the user's tab the way reading and driving
 * do: the user's page is not the agent's to remove. Called only for a caller
 * that has a session, which the close path checks first.
 */
const ownedTabFor = (caller: Caller): string | null => {
  const resolved = defaultTabFor(caller);
  if (!resolved) return null;
  return tabOf(resolved)?.ownerSessionId === caller.sessionId ? resolved : null;
};

const rememberTab = (caller: Caller, tabId: string): void => {
  if (caller.sessionId && tabOf(tabId)?.ownerSessionId === caller.sessionId) {
    lastTabBySession.set(caller.sessionId, tabId);
  }
};

type TabOwner = 'you' | 'user' | 'another session';

type ListedTab = { id: string; title: string; url: string; owner: TabOwner; active: boolean };

/**
 * The tabs a caller may name: its own, and the other tabs of its project,
 * where the user may well ask about one. Tabs of other projects, the user's
 * or another session's, are left out. `active` marks the tab an action
 * without `tabId` would use.
 */
const listTabs = (caller: Caller): ListedTab[] => {
  const directory = caller.directory ?? shownDirectory;
  if (!directory) return [];
  const active = defaultTabFor(caller);
  return registeredTabs()
    .filter((tab) => tab.directory === directory && !tabProfileError(caller, tab))
    .map((tab) => {
      let described = { title: '', url: '' };
      try {
        described = tab.describe();
      } catch {
        // A view that cannot say what it shows is still a tab the agent may name.
      }
      const owner: TabOwner = tab.ownerSessionId === null
        ? 'user'
        : tab.ownerSessionId === caller.sessionId ? 'you' : 'another session';
      return { id: tab.tabId, title: described.title, url: described.url, owner, active: controlKeyOf(tab) === active };
    });
};

const unloadableTabError = (tabId: string): string => (
  `The browser tab ${tabId} could not be loaded. Try again, or open the page in a new tab with browser.open.`
);

const unknownTabError = (tabId: string): string => (
  `There is no browser tab with id ${tabId}. Call browser.snapshot to list the open tabs, or omit tabId to use this session's own tab.`
);

/** Lists what the caller could name instead, since it cannot take a snapshot to find out. */
const noTabForSessionError = (caller: Caller): string => {
  const tabs = listTabs(caller);
  const listing = tabs.length > 0
    ? ` Open tabs:\n${tabs.map((tab) => `- ${tab.id}: ${tab.title || tab.url || 'blank'} (opened by ${tab.owner})`).join('\n')}`
    : '';
  return 'This session has no browser tab of its own, and the user is not looking at a tab of theirs in this session\'s project. '
    + 'Nothing was changed. Open the page with browser.open, or pass tabId to work in a tab the user points you to.'
    + listing;
};

/** Says why nothing was closed when the session has no tab of its own here. */
const noOwnedTabError = (): string => (
  'This session has no browser tab of its own to close. '
  + 'Agent actions never close a tab the user opened. '
  + 'Open a page with browser.open first, or name a tab this session opened with tabId.'
);

/** Says why a named tab was not closed: it was not this session's to close. */
const notOwnedTabError = (tabId: string): string => (
  `The browser tab ${tabId} was not opened by this session, so it was not closed. `
  + 'Agent actions never close a tab the user or another session opened. '
  + 'Name a tab from browser.snapshot whose owner is you.'
);

/** Says why a caller with no session closed nothing. */
const noSessionCloseError = (): string => (
  'This browser.close did not come from a session, so there is no tab it opened to close. Nothing was closed.'
);

/**
 * Every successful open says whether this client can also drive the page, the
 * same per-client fact the event stream declared to the server; otherwise the
 * agent only learns a page is display-only when its next action fails.
 */
const answer = async (request: BrowserControlRequest, outcome: { ok: boolean; data?: unknown; error?: string }): Promise<void> => {
  if (getRuntimeKey() !== request.runtimeKey) return;
  await postResult(request.requestId, request.action === 'browser.open' && outcome.ok
    ? { ...outcome, data: Object.assign({}, outcome.data, { drivable: canDriveBrowserPage() }) }
    : outcome);
};

/**
 * Closes a tab this session opened. Closing is panel state, not a page action:
 * a view cannot remove its own tab, so the panel registers a closer. The
 * ownership gate is load-bearing here: a tab the user or another session
 * opened is never closed, even when an action without tabId would otherwise
 * have used it. A caller with no session owns no tab and is refused outright,
 * so a null session can never match an unowned (the user's) tab.
 */
const handleCloseRequest = async (
  request: BrowserControlRequest,
  caller: Caller,
  explicitTabId: string | null,
): Promise<void> => {
  if (!caller.sessionId) {
    if (!await claimRequest(request)) return;
    await answer(request, { ok: false, error: noSessionCloseError() });
    return;
  }

  const resolveTab = () => explicitTabId === null ? ownedTabFor(caller) : namedTabKey(explicitTabId, caller);
  let tabId = resolveTab();

  if (tabId === null && explicitTabId === null) {
    // No tab of this session's here. Another client may hold it, so that one
    // claims first; otherwise the agent hears why at once instead of waiting
    // out the timeout.
    await new Promise((resolve) => setTimeout(resolve, UNKNOWN_TAB_CLAIM_DELAY_MS));
    if (!await claimRequest(request)) return;
    await answer(request, { ok: false, error: noOwnedTabError() });
    return;
  }

  if (!tabId || !tabOf(tabId)) {
    // Another client may have this tab: let it claim first, and answer
    // "no such tab" only if nobody did. A client with the panel mounted still
    // answers when the tab is gone, rather than waiting out the timeout.
    if (controllers.size === 0 && sleepingTabs.size === 0 && !closer) return;
    await new Promise((resolve) => setTimeout(resolve, UNKNOWN_TAB_CLAIM_DELAY_MS));
    tabId = resolveTab();
    if (!tabId || !tabOf(tabId)) {
      if (!await claimRequest(request)) return;
      await answer(request, { ok: false, error: unknownTabError(explicitTabId ?? '') });
      return;
    }
  }

  if (!await claimRequest(request) || !requestIsCurrent(request)) return;
  const tab = tabOf(tabId);
  if (!tab || tab.ownerSessionId !== caller.sessionId) {
    // This client holds the tab and it is not the caller's to close.
    await answer(request, { ok: false, error: notOwnedTabError(tab?.tabId ?? explicitTabId ?? '') });
    return;
  }

  const controlError = tabProfileError(caller, tab) ?? agentTabControlError(tabId);
  if (controlError) {
    await answer(request, { ok: false, error: controlError });
    return;
  }
  const closed = closer ? closer(tab.directory, tab.tabId) : false;
  if (!closed) {
    await answer(request, {
      ok: false,
      error: closer
        ? `The browser tab ${tab.tabId} could not be closed.`
        : 'There is no browser here to close a tab in.',
    });
    return;
  }
  if (caller.sessionId && lastTabBySession.get(caller.sessionId) === tabId) {
    lastTabBySession.delete(caller.sessionId);
  }
  await answer(request, { ok: true, data: { closed: true, tabId: tab.tabId } });
};

const requestControllers = new Map<string, AbortController>();

const handleRequest = async (request: BrowserControlRequest): Promise<void> => {
  if (request.action === 'browser.profiles.delete') {
    // An older server may still send this action; never dispatch it to a page.
    if (!await claimRequest(request)) return;
    await answer(request, { ok: false, error: 'Browser profiles can only be deleted from the desktop interface.' });
    return;
  }
  if (request.action === 'browser.profiles.list' || request.action === 'browser.profiles.create') {
    await handleProfileRequest(request);
    return;
  }
  const isOpen = request.action === 'browser.open';
  const isClose = request.action === 'browser.close';
  const caller = callerOf(request);
  const { tabId: rawTabId, ...parameters } = request.parameters;
  const tabId = rawTabId === undefined ? null : String(rawTabId);
  const profileId = request.parameters.profileId;
  const explicitProfileId = profileId === undefined
    ? undefined
    : browserProfileIdSchema.safeParse(profileId).data ?? null;

  if (isOpen && (explicitProfileId === null || (explicitProfileId !== undefined && rawTabId !== undefined))) {
    if (!await claimRequest(request)) return;
    await answer(request, {
      ok: false,
      error: explicitProfileId === null
        ? 'profileId must be Main or a canonical lowercase UUID v4 from browser.profiles.list'
        : 'profileId cannot be combined with tabId; explicit profile opens create a background tab',
    });
    return;
  }

  if (isClose) {
    await handleCloseRequest(request, caller, tabId);
    return;
  }

  if (tabId !== null) {
    let key = namedTabKey(tabId, caller);
    if (!key) {
      // Another client may have this tab: let it claim first, and answer
      // "no such tab" only if nobody did, instead of leaving the agent to time out.
      if (controllers.size === 0 && sleepingTabs.size === 0 && !opener) return;
      await new Promise((resolve) => setTimeout(resolve, UNKNOWN_TAB_CLAIM_DELAY_MS));
      key = namedTabKey(tabId, caller);
      if (key) {
        await runOnTab(request, caller, key, parameters);
        return;
      }
      if (!await claimRequest(request)) return;
      await answer(request, { ok: false, error: unknownTabError(tabId) });
      return;
    }
    await runOnTab(request, caller, key, parameters);
    return;
  }

  const targetTabId = defaultTabFor(caller);
  if (!targetTabId && !(isOpen && opener)) {
    // A known session with no tab it may use here. Another client may hold its
    // tab, so that one claims first; otherwise the agent hears why at once
    // instead of waiting out the timeout.
    if (!caller.sessionId) return;
    await new Promise((resolve) => setTimeout(resolve, UNKNOWN_TAB_CLAIM_DELAY_MS));
    if (!await claimRequest(request)) return;
    await answer(request, { ok: false, error: noTabForSessionError(caller) });
    return;
  }
  // Falling back to the user's tab: a client holding the session's own tab
  // must get the request, so it claims first.
  const usesOpener = isOpen && opener !== null;
  if (!usesOpener && caller.sessionId && tabOf(targetTabId!)?.ownerSessionId !== caller.sessionId) {
    await new Promise((resolve) => setTimeout(resolve, UNKNOWN_TAB_CLAIM_DELAY_MS));
  }

  // Nothing below this line may touch a page without the server's grant.
  if (!await claimRequest(request) || !requestIsCurrent(request)) return;

  try {
    // Opening a page without naming a tab makes a new background tab, so the
    // agent never replaces the page the user is on; the id comes back with
    // the answer and the agent keeps working in that tab.
    const url = textParameter.parse(request.parameters.url);
    if (isOpen && !url) {
      await answer(request, { ok: false, error: 'url is required' });
      return;
    }
    const openedTabId = isOpen && opener ? opener(url, request.context, explicitProfileId ?? undefined) : null;
    if (isOpen && profileId !== undefined && !openedTabId) {
      await answer(request, { ok: false, error: 'The requested browser profile could not be opened. Nothing was opened in another profile.' });
      return;
    }
    if (isOpen && !openedTabId && !targetTabId) {
      await answer(request, { ok: false, error: 'There is no browser here to open the page in.' });
      return;
    }
    if (openedTabId) {
      const openedKey = browserTabControlKey(caller.directory ?? shownDirectory ?? '', openedTabId);
      const opened = beginAgentAction(openedKey, caller.sessionId);
      if (opened.ok) opened.finish();
      // The tab's view registers a moment later, so it is remembered here
      // rather than through its registration.
      if (caller.sessionId) lastTabBySession.set(caller.sessionId, openedKey);

      const requestedViewport = textParameter.parse(request.parameters.viewport);
      if (!requestedViewport || requestedViewport === 'fill') {
        await answer(request, { ok: true, data: { url, opened: true, tabId: openedTabId } });
        return;
      }

      // The tab was just created, so its view is a few frames away. Waiting for
      // it lets the layout the agent asked for be applied to the page it is
      // opening, rather than to the next call it has to make.
      const attached = await waitForTab(openedKey);
      if (!attached) {
        // Still no view. Reporting a plain success here would leave the agent
        // believing a size it asked for was applied to a page nobody is showing.
        await answer(request, {
          ok: true,
          data: {
            url,
            opened: true,
            tabId: openedTabId,
            viewportApplied: false,
            note: 'The panel had no browser view yet, so the viewport was not applied. Call browser.resize now that one exists.',
          },
        });
        return;
      }

      const resizedResult = await runAction(attached, caller, 'browser.resize', { viewport: requestedViewport }, request.signal);
      if (!resizedResult.ok) throw new Error(resizedResult.error);
      const resized = resizedResult.data;
      const viewport = resized && typeof resized === 'object'
        ? (resized as { viewport?: unknown }).viewport ?? null
        : null;
      await answer(request, {
        ok: true,
        data: { url, opened: true, tabId: openedTabId, viewportApplied: true, viewport },
      });
      return;
    }

    await answer(request, await runOnResolvedTab(targetTabId!, caller, request.action, parameters, request.signal));
  } catch (error) {
    await answer(request, {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    });
  }
};

const handleProfileRequest = async (request: BrowserControlRequest): Promise<void> => {
  if (!profileController) {
    if (!await claimRequest(request)) return;
    await answer(request, { ok: false, error: 'Integrated browser profile management is unavailable in this client.' });
    return;
  }
  if (!await claimRequest(request) || !requestIsCurrent(request)) return;
  try {
    if (spaceIdOfDirectory(request.context.directory)) throw new Error('Browser profiles are unavailable in isolated spaces.');
    if (request.action === 'browser.profiles.list') {
      const profiles = await profileController.list();
      if (!z.array(browserProfileSummarySchema).safeParse(profiles).success) {
        throw new Error('The integrated browser returned an invalid profile list.');
      }
      await answer(request, {
        ok: true,
        data: { profiles: profiles.map(({ id, name }) => ({ id, name })) },
      });
      return;
    }
    const name = textParameter.parse(request.parameters.name).trim();
    if (!name || name.length > 80) throw new Error('name must be 1 to 80 characters');
    const profile = await profileController.create(name);
    if (!browserProfileSummarySchema.safeParse(profile).success || profile.id === 'Main') {
      throw new Error('The integrated browser returned an invalid new profile.');
    }
    await answer(request, { ok: true, data: { profile: { id: profile.id, name: profile.name } } });
  } catch (error) {
    await answer(request, { ok: false, error: error instanceof Error ? error.message : String(error) });
  }
};

/** An action that named its tab: claimed and run there, whatever the user is looking at. */
const runOnTab = async (
  request: BrowserControlRequest,
  caller: Caller,
  tabId: string,
  parameters: BrowserControlRequest['parameters'],
): Promise<void> => {
  if (!await claimRequest(request) || !requestIsCurrent(request)) return;
  await answer(request, await runOnResolvedTab(tabId, caller, request.action, parameters, request.signal, true));
};

const runOnResolvedTab = async (
  tabId: string,
  caller: Caller,
  action: string,
  parameters: BrowserControlRequest['parameters'],
  requestSignal: AbortSignal,
  remember = false,
): Promise<{ ok: boolean; data?: unknown; error?: string }> => {
  const tab = tabOf(tabId);
  if (!tab) return { ok: false, error: unloadableTabError(tabId) };
  const controlError = tabProfileError(caller, tab) ?? agentTabControlError(tabId);
  if (controlError) return { ok: false, error: controlError };
  if (remember) rememberTab(caller, tabId);
  if ('run' in tab) return runAction(tab, caller, action, parameters, requestSignal);
  const active = beginAgentAction(tabId, caller.sessionId);
  if (!active.ok) return { ok: false, error: active.error };
  const signal = AbortSignal.any([active.signal, requestSignal]);
  try {
    signal.throwIfAborted();
    tab.wake();
    const view = await waitForTab(tabId);
    signal.throwIfAborted();
    if (!view) return { ok: false, error: unloadableTabError(tab.tabId) };
    active.finish();
    return await runAction(view, caller, action, parameters, requestSignal);
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  } finally {
    active.finish();
  }
};

const runAction = async (
  controller: BrowserController,
  caller: Caller,
  action: string,
  parameters: BrowserControlRequest['parameters'],
  requestSignal: AbortSignal,
): Promise<{ ok: boolean; data?: unknown; error?: string }> => {
  if (requestSignal.aborted || getRuntimeKey() !== caller.runtimeKey) return { ok: false, error: 'Browser action was cancelled' };
  const key = controlKeyOf(controller);
  const controlError = tabProfileError(caller, controller) ?? agentTabControlError(key);
  if (controlError) return { ok: false, error: controlError };
  if (action === 'browser.requestControl') {
    const reason = textParameter.parse(parameters.reason).trim();
    if (!reason || reason.length > 160) return { ok: false, error: 'reason is required and must be at most 160 characters' };
    const timeout = requestControlTimeoutSchema.safeParse(parameters.timeoutSeconds === undefined ? 100 : parameters.timeoutSeconds);
    if (!timeout.success) return { ok: false, error: 'timeoutSeconds must be an integer from 10 to 110' };
    return { ok: true, data: await requestAgentTabHelp(key, caller.sessionId, reason, { timeoutMs: timeout.data * 1000, signal: requestSignal }) };
  }
  const active = beginAgentAction(key, caller.sessionId);
  if (!active.ok) return { ok: false, error: active.error };
  const signal = AbortSignal.any([active.signal, requestSignal]);
  try {
    signal.throwIfAborted();
    const data = await controller.run(action, parameters, signal);
    signal.throwIfAborted();
    if (action === 'browser.snapshot' && Object(data) === data) {
      return { ok: true, data: { ...Object(data), tabs: listTabs(caller) } };
    }
    return { ok: true, data };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  } finally {
    active.finish();
  }
};

const ensureSubscribed = (): void => {
  if (unsubscribe) return;
  unsubscribe = subscribeOpenchamberEvents((event) => {
    if (event.type === 'browser-control-cancel') {
      requestControllers.get(event.requestId)?.abort(new Error('Browser action was cancelled'));
      return;
    }
    if (event.type !== 'browser-control-request') return;
    const controller = new AbortController();
    const runtimeKey = getRuntimeKey();
    const unsubscribeRuntime = subscribeRuntimeEndpointWillChange((detail) => {
      if (detail.runtimeKey !== runtimeKey) controller.abort(new Error('Browser action was cancelled'));
    });
    requestControllers.set(event.requestId, controller);
    void handleRequest({
      requestId: event.requestId,
      runtimeKey,
      signal: controller.signal,
      action: event.action,
      parameters: event.parameters,
      context: event.context,
    }).finally(() => {
      unsubscribeRuntime();
      if (requestControllers.get(event.requestId) === controller) requestControllers.delete(event.requestId);
    });
  });
};

const releaseIfIdle = (): void => {
  if (controllers.size > 0 || sleepingTabs.size > 0 || opener || closer || profileController || !unsubscribe) return;
  unsubscribe();
  unsubscribe = null;
};

/**
 * Registers a tab's mounted browser view under its tab id. Unregistering only
 * removes the entry when it still points at the caller, so a stale unmount
 * cannot detach the same tab's newer view.
 */
export const registerBrowserController = (controller: BrowserController): (() => void) => {
  const key = controlKeyOf(controller);
  controllers.set(key, controller);
  ensureSubscribed();
  return () => {
    if (controllers.get(key) === controller) controllers.delete(key);
    releaseIfIdle();
  };
};

/**
 * Registers a tab that has no view yet. Unregistering follows the same rule as
 * `registerBrowserController`.
 */
export const registerSleepingBrowserTab = (tab: SleepingBrowserTab): (() => void) => {
  const key = controlKeyOf(tab);
  sleepingTabs.set(key, tab);
  ensureSubscribed();
  return () => {
    if (sleepingTabs.get(key) === tab) sleepingTabs.delete(key);
    releaseIfIdle();
  };
};

/**
 * The project on screen, and the browser tab the user is looking at there.
 * A null tab keeps the last one, so switching to a file tab and back does
 * not lose it; a tab left behind in another project no longer counts.
 */
export const setShownBrowserTab = (directory: string, tabId: string | null): void => {
  shownDirectory = directory;
  if (tabId) shownTabId = browserTabControlKey(directory, tabId);
};

/** Registers the app-level fallback that can open a browser tab on demand. */
export const registerBrowserOpener = (open: BrowserOpener): (() => void) => {
  opener = open;
  ensureSubscribed();
  return () => {
    if (opener === open) opener = null;
    releaseIfIdle();
  };
};

/** Registers profile list/create operations backed by Electron's local browser session. */
export const registerBrowserProfileController = (controller: BrowserProfileController): (() => void) => {
  profileController = controller;
  ensureSubscribed();
  return () => {
    if (profileController === controller) profileController = null;
    releaseIfIdle();
  };
};

/**
 * Registers the panel's ability to close a browser tab. Only a tab the calling
 * session opened is ever passed here, so the panel just performs the close.
 */
export const registerBrowserCloser = (close: BrowserCloser): (() => void) => {
  closer = close;
  ensureSubscribed();
  return () => {
    if (closer === close) closer = null;
    releaseIfIdle();
  };
};
