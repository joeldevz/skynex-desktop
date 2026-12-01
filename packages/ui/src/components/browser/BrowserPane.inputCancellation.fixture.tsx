import { expect, spyOn, test } from 'bun:test';
import React, { act } from 'react';
import { Window } from 'happy-dom';
import { ThemeSystemContext, type ThemeContextValue } from '@/contexts/theme-system-context';
import { beginAgentAction, browserTabControlKey, endAgentTurn, returnAgentTab, takeOverAgentTab } from '@/lib/browser/agentControl';
import * as controlClient from '@/lib/browser/controlClient';
import { buildClickScript, buildElementClipScript, buildElementPointScript, buildFocusScript, buildTypeScript } from '@/lib/browser/pageActions';
import { getDefaultTheme } from '@/lib/theme/themes';

const theme = getDefaultTheme(false);
const unexpectedThemeChange = (): never => { throw new Error('Unexpected theme change'); };
const themeContext: ThemeContextValue = {
  currentTheme: theme, availableThemes: [theme], customThemeIds: [], customThemesLoading: false,
  isSystemPreference: false, themeMode: 'light', lightThemeId: theme.metadata.id, darkThemeId: getDefaultTheme(true).metadata.id,
  setTheme: unexpectedThemeChange, setSystemPreference: unexpectedThemeChange, setThemeMode: unexpectedThemeChange,
  setLightThemePreference: unexpectedThemeChange, setDarkThemePreference: unexpectedThemeChange,
  reloadCustomThemes: unexpectedThemeChange, importTheme: unexpectedThemeChange, deleteImportedTheme: unexpectedThemeChange,
};

const tabId = 'focus-test-tab';
const controlKey = browserTabControlKey('/fixture', tabId);
const sessionId = 'focus-test-session';
const selector = '#target';
const selectorFocus = buildFocusScript({ selector });
const text = { selector, value: 'sample', submit: true };
const actions = [
  ['browser.click', { selector }, buildClickScript({ selector })],
  ['browser.type', text, buildTypeScript(text)],
  ['browser.press', { selector, key: 'Tab' }, null],
] as const;

type Controller = Parameters<typeof controlClient.registerBrowserController>[0];
type Fixture = { controller: Controller; webview: HTMLElement; composer: HTMLTextAreaElement };

const withPane = async (run: (fixture: Fixture) => Promise<void>) => {
  const dom = new Window({ url: 'http://localhost/' });
  Object.assign(dom, { __OPENCHAMBER_ELECTRON__: { runtime: 'electron' } });
  const globals = {
    window: dom, document: dom.document, navigator: dom.navigator, HTMLElement: dom.HTMLElement,
    Element: dom.Element, Node: dom.Node, Event: dom.Event, CustomEvent: dom.CustomEvent,
    MutationObserver: dom.MutationObserver, getComputedStyle: dom.getComputedStyle.bind(dom),
    requestAnimationFrame: dom.requestAnimationFrame.bind(dom), cancelAnimationFrame: dom.cancelAnimationFrame.bind(dom),
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  const previous = Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const);
  for (const [key, value] of Object.entries(globals)) {
    Object.defineProperty(globalThis, key, { value, writable: true, configurable: true });
  }

  const registration = spyOn(controlClient, 'registerBrowserController').mockImplementation(() => () => {});
  try {
    const { createRoot } = await import('react-dom/client');
    const { I18nProvider } = await import('@/lib/i18n');
    const { BrowserPane } = await import('./BrowserPane');
    const composer = document.createElement('textarea');
    const container = document.createElement('div');
    document.body.append(composer, container);
    composer.focus();
    const root = createRoot(container);
    try {
      await act(async () => root.render(
        <I18nProvider><ThemeSystemContext.Provider value={themeContext}>
          <BrowserPane initialUrl="https://fixture.invalid/" directory="/fixture" siteDirectory="/fixture"
            tabID={tabId} ownerSessionId={sessionId} visible={false} />
        </ThemeSystemContext.Provider></I18nProvider>,
      ));
      const webview = container.querySelector<HTMLElement>('webview');
      const controller = registration.mock.calls.at(-1)?.[0];
      if (!webview || !controller) throw new Error('The desktop browser pane did not register a view');
      Object.assign(webview, {
        tabIndex: 0, isLoading: () => false, getWebContentsId: () => 1,
        getURL: () => 'https://fixture.invalid/', getTitle: () => '',
      });
      webview.dispatchEvent(new Event('dom-ready'));
      await act(async () => run({ controller, webview, composer }));
    } finally {
      await act(async () => root.unmount());
    }
  } finally {
    registration.mockRestore();
    endAgentTurn(sessionId);
    returnAgentTab(controlKey);
    await dom.happyDOM.close();
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
};

for (const [action, parameters, inputScript] of actions) {
  const modes = ['takeover', 'stop', 'live'] as const;
  for (const mode of (inputScript ? [...modes, 'stop-on-real-focus' as const] : modes)) {
    test(`${action}: ${mode} while preparing focus sends ${mode === 'live' ? 'one input' : 'no input'}`, async () => {
      await withPane(async ({ controller, webview, composer }) => {
        const sends: string[] = [];
        let preparations = 0;
        let realFocusCount = 0;
        webview.addEventListener('focus', () => {
          realFocusCount++;
          if (mode === 'stop-on-real-focus') endAgentTurn(sessionId);
        });
        const prepareFocus = async () => {
          preparations++;
          await Promise.resolve();
          if (mode === 'takeover') takeOverAgentTab(controlKey);
          if (mode === 'stop') endAgentTurn(sessionId);
        };
        Object.assign(window, {
          __OPENCHAMBER_DESKTOP__: {
            invoke: async (command: string, args: { kind?: string; key?: string }) => {
              if (command === 'desktop_browser_keep_page_focused') {
                await prepareFocus();
                return { focused: mode === 'takeover' };
              }
              if (command === 'desktop_browser_dispatch_input') {
                sends.push(`${args.kind}:${args.key}`);
                return;
              }
              throw new Error(`Unexpected desktop command: ${command}`);
            },
          },
        });
        Object.assign(webview, {
          executeJavaScript: async (script: string) => {
            if (script === selectorFocus) await prepareFocus();
            else if (script === inputScript) sends.push(action);
            else throw new Error('Unexpected guest script');
            return { ok: true };
          },
        });

        const active = beginAgentAction(controlKey, sessionId);
        if (!active.ok) throw new Error(active.error);
        let failure: unknown;
        try {
          await controller.run(action, parameters, active.signal);
        } catch (error) {
          failure = error;
        } finally {
          active.finish();
        }
        expect(preparations).toBe(1);
        expect(active.signal.aborted).toBe(mode !== 'live');
        expect(sends).toEqual(mode === 'live' ? [action === 'browser.press' ? 'key:Tab' : action] : []);
        expect(failure).toBe(active.signal.reason);
        if (inputScript && (mode === 'takeover' || mode === 'stop')) expect(realFocusCount).toBe(0);
        expect(document.activeElement === composer).toBe(true);
      });
    });
  }
}

const point = { x: 24, y: 36 };
const clip = { x: 24, y: 36, width: 40, height: 20 };
const capture = { mime: 'image/png', base64: 'Zml4dHVyZQ==', width: clip.width, height: clip.height };

test.each(['takeover', 'live'] as const)('full page capture: %s while measuring the page', async (mode) => {
  await withPane(async ({ controller }) => {
    const calls: string[] = [];
    Object.assign(window, {
      __OPENCHAMBER_DESKTOP__: {
        invoke: async (command: string) => {
          calls.push(command);
          if (command === 'desktop_browser_measure_page') {
            if (mode === 'takeover') takeOverAgentTab(controlKey);
            return { clip, truncated: true };
          }
          if (command === 'desktop_browser_capture_page') return capture;
          throw new Error(`Unexpected desktop command: ${command}`);
        },
      },
    });
    const active = beginAgentAction(controlKey, sessionId);
    if (!active.ok) throw new Error(active.error);
    try {
      const [outcome] = await Promise.allSettled([controller.run('browser.capture', { fullPage: true }, active.signal)]);
      expect(calls).toEqual(mode === 'takeover'
        ? ['desktop_browser_measure_page']
        : ['desktop_browser_measure_page', 'desktop_browser_capture_page']);
      expect(outcome).toMatchObject(mode === 'takeover'
        ? { status: 'rejected', reason: active.signal.reason }
        : { status: 'fulfilled', value: { ...capture, truncated: true } });
    } finally {
      active.finish();
    }
  });
});

const selectorCommands = [
  {
    action: 'browser.hover', script: buildElementPointScript({ selector }), prepared: point,
    command: 'desktop_browser_dispatch_input', args: { webContentsId: 1, kind: 'mouseMove', ...point },
    reply: undefined, result: { hovered: selector, ...point },
  },
  {
    action: 'browser.capture', script: buildElementClipScript({ selector }), prepared: { clip },
    command: 'desktop_browser_capture_page', args: { webContentsId: 1, clip },
    reply: capture, result: { ...capture, url: 'https://fixture.invalid/', title: '' },
  },
];

for (const fixture of selectorCommands) {
  test.each(['stop', 'live'] as const)(`${fixture.action}: %s during selector preparation`, async (mode) => {
    await withPane(async ({ controller, webview, composer }) => {
      const trace: string[] = [];
      const sends: Array<(typeof selectorCommands)[number]['args']> = [];
      Object.assign(window, {
        __OPENCHAMBER_DESKTOP__: {
          invoke: async (command: string, args: (typeof sends)[number]) => {
            if (command !== fixture.command) throw new Error(`Unexpected desktop command: ${command}`);
            trace.push('dispatch');
            sends.push(args);
            return fixture.reply;
          },
        },
      });
      Object.assign(webview, {
        executeJavaScript: async (script: string) => {
          if (script !== fixture.script) throw new Error('Unexpected guest script');
          trace.push('prepare');
          await Promise.resolve();
          if (mode === 'stop') {
            endAgentTurn(sessionId);
            trace.push('abort');
          }
          trace.push('selector ready');
          return { ok: true, ...fixture.prepared };
        },
      });

      const active = beginAgentAction(controlKey, sessionId);
      if (!active.ok) throw new Error(active.error);
      let webviewFocusEvents = 0;
      const recordFocus = (event: Event) => {
        if (event.target === webview) webviewFocusEvents++;
      };
      document.addEventListener('focus', recordFocus, true);
      try {
        const [outcome] = await Promise.allSettled([controller.run(fixture.action, { selector }, active.signal)]);
        expect(active.signal.aborted).toBe(mode === 'stop');
        expect(webviewFocusEvents).toBe(0);
        expect(document.activeElement).toBe(composer);
        expect(trace).toEqual(mode === 'stop' ? ['prepare', 'abort', 'selector ready'] : ['prepare', 'selector ready', 'dispatch']);
        expect(sends).toEqual(mode === 'stop' ? [] : [fixture.args]);
        expect(outcome).toMatchObject(mode === 'stop'
          ? { status: 'rejected', reason: active.signal.reason }
          : { status: 'fulfilled', value: fixture.result });
      } finally {
        document.removeEventListener('focus', recordFocus, true);
        active.finish();
      }
    });
  });
}
