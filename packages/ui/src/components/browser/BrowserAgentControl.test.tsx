import { expect, test } from 'bun:test';
import React, { act } from 'react';
import { Window } from 'happy-dom';

test('bar and chat dock hand browser control between the person and agent', async () => {
  const dom = new Window();
  const globals = { window: dom, document: dom.document, navigator: dom.navigator, HTMLElement: dom.HTMLElement, Element: dom.Element, Node: dom.Node, Event: dom.Event, CustomEvent: dom.CustomEvent, MutationObserver: dom.MutationObserver, IS_REACT_ACT_ENVIRONMENT: true, requestAnimationFrame: dom.requestAnimationFrame.bind(dom), cancelAnimationFrame: dom.cancelAnimationFrame.bind(dom) };
  const previous = Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const);
  for (const [key, value] of Object.entries(globals)) Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  try {
    const { createRoot } = await import('react-dom/client');
    const { I18nProvider } = await import('@/lib/i18n');
    const { beginAgentAction, getAgentTabControl, requestAgentTabHelp, resetAgentTabControlForTests, stopAgentTab, stopBrowserAgentTurn } = await import('@/lib/browser/agentControl');
    const { BrowserAgentDock, BrowserAgentOverlay } = await import('./BrowserAgentControl');
    const container = document.createElement('div'); document.body.append(container);
    const root = createRoot(container);
    const click = async (label: string, index = 0) => {
      const buttons = Array.from(container.querySelectorAll('button')).filter((button) => button.textContent?.trim() === label);
      const button = buttons[index];
      if (!button) throw new Error(`Missing button ${label}`);
      await act(async () => button.click());
    };
    const stopButton = () => container.querySelector<HTMLButtonElement>('button[aria-label="Stop"]');
    const reason = 'Sign in to the store account with the verification code that was just sent to the phone ending in 42';
    try {
      await act(async () => { beginAgentAction('tab', 'session'); root.render(<I18nProvider><BrowserAgentOverlay tabId="tab" title="A very long example page title" visible={false} point={null} /><BrowserAgentDock sessionId="session" hidden={false} /></I18nProvider>); });
      expect(container.querySelector('[role="status"]')?.textContent).toContain('Skynex is in control');
      expect(container.querySelector('[title="A very long example page title"]')).not.toBeNull();
      expect(container.textContent).not.toContain('Browsing the web');
      expect(stopButton()?.textContent?.trim()).toBe('');
      expect(stopButton()?.getAttribute('title')).toBe('Stop');
      let help: Promise<unknown> | undefined;
      await act(async () => { help = requestAgentTabHelp('tab', 'session', reason, { timeoutMs: 10000 }); });
      expect(container.querySelector('[role="status"]')?.textContent).toContain(reason);
      expect(container.querySelector('[role="dialog"]')?.textContent).toContain(reason);
      expect(container.querySelector('[role="dialog"]')?.getAttribute('aria-label')).toBe('Waiting for you');
      expect(stopButton()).not.toBeNull();
      await click('Take over', 1);
      expect(getAgentTabControl('tab')?.mode).toBe('human');
      expect(container.textContent).toContain('You took control of the browser');
      expect(stopButton()).not.toBeNull();
      expect(container.textContent).not.toContain('Take over');
      expect(container.querySelector('[role="status"]')?.textContent).toContain('You have control');
      await click('Return to Skynex', 1);
      expect(await help).toEqual({ handedBack: true });
      expect(getAgentTabControl('tab')?.mode).toBe('agent');
      await click('Take over');
      expect(getAgentTabControl('tab')?.mode).toBe('human');
      await click('Return to Skynex');
      expect(getAgentTabControl('tab')?.mode).toBe('agent');
      const aborted: string[] = [];
      await act(async () => { stopBrowserAgentTurn('session', async (id) => { aborted.push(id); }); });
      expect(aborted).toEqual(['session']);
      expect(getAgentTabControl('tab')).toBeNull();
      expect(container.querySelectorAll('button')).toHaveLength(0);
      expect(container.textContent).toBe('');
      await act(async () => { beginAgentAction('tab', 'session'); });
      await click('Take over');
      expect(getAgentTabControl('tab')?.mode).toBe('human');
      expect(stopButton()).not.toBeNull();
      await act(async () => { stopAgentTab('tab', async (id) => { aborted.push(id); }); });
      expect(aborted).toEqual(['session', 'session']);
      expect(getAgentTabControl('tab')).toBeNull();
      expect(container.querySelectorAll('button')).toHaveLength(0);
    } finally { await act(async () => root.unmount()); resetAgentTabControlForTests(); }
  } finally {
    await dom.happyDOM.close();
    for (const [key, descriptor] of previous) if (descriptor) Object.defineProperty(globalThis, key, descriptor); else Reflect.deleteProperty(globalThis, key);
  }
});

test('the control bar drags by its background, stays inside the pane and leaves its buttons clickable', async () => {
  const dom = new Window();
  const globals = { window: dom, document: dom.document, navigator: dom.navigator, HTMLElement: dom.HTMLElement, Element: dom.Element, Node: dom.Node, Event: dom.Event, CustomEvent: dom.CustomEvent, MouseEvent: dom.MouseEvent, MutationObserver: dom.MutationObserver, IS_REACT_ACT_ENVIRONMENT: true };
  const previous = Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const);
  for (const [key, value] of Object.entries(globals)) Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  try {
    const { createRoot } = await import('react-dom/client');
    const { I18nProvider } = await import('@/lib/i18n');
    const { beginAgentAction, getAgentTabControl, resetAgentTabControlForTests } = await import('@/lib/browser/agentControl');
    const { BrowserAgentOverlay } = await import('./BrowserAgentControl');
    const container = document.createElement('div'); document.body.append(container);
    const root = createRoot(container);
    const rect = (left: number, top: number, width: number, height: number): DOMRect => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) });
    const pointer = async (target: Element, type: string, clientX: number, clientY: number) => {
      const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX, clientY, button: 0 });
      Object.defineProperty(event, 'pointerId', { value: 1 });
      await act(async () => { target.dispatchEvent(event); });
    };
    try {
      await act(async () => { beginAgentAction('tab', 'session'); root.render(<I18nProvider><BrowserAgentOverlay tabId="tab" title="Example" visible={false} point={null} /></I18nProvider>); });
      const bar = container.querySelector<HTMLElement>('[data-slot="browser-agent-control"]');
      if (!bar) throw new Error('Missing control bar');
      container.getBoundingClientRect = () => rect(0, 0, 600, 400);
      bar.getBoundingClientRect = () => {
        const [x = 0, y = 0] = (bar.style.transform.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
        return rect(200 + x, 340 + y, 200, 46);
      };

      await pointer(bar, 'pointerdown', 300, 360);
      await pointer(bar, 'pointermove', 200, 160);
      await pointer(bar, 'pointerup', 200, 160);
      expect(bar.style.transform).toBe('translate(-100px, -200px)');

      await pointer(bar, 'pointerdown', 300, 360);
      await pointer(bar, 'pointermove', -900, -900);
      await pointer(bar, 'pointerup', -900, -900);
      expect(bar.style.transform).toBe('translate(-192px, -332px)');

      const takeOver = Array.from(bar.querySelectorAll('button')).find((button) => button.textContent?.trim() === 'Take over');
      if (!takeOver) throw new Error('Missing Take over');
      await pointer(takeOver, 'pointerdown', 300, 360);
      await pointer(takeOver, 'pointermove', 500, 380);
      expect(bar.style.transform).toBe('translate(-192px, -332px)');
      await act(async () => takeOver.click());
      expect(getAgentTabControl('tab')?.mode).toBe('human');
    } finally { await act(async () => root.unmount()); resetAgentTabControlForTests(); }
  } finally {
    await dom.happyDOM.close();
    for (const [key, descriptor] of previous) if (descriptor) Object.defineProperty(globalThis, key, descriptor); else Reflect.deleteProperty(globalThis, key);
  }
});

test('turn watcher ends only a session whose active turn settles', async () => {
  const dom = new Window();
  const globals = { window: dom, document: dom.document, navigator: dom.navigator, HTMLElement: dom.HTMLElement, Element: dom.Element, Node: dom.Node, Event: dom.Event, CustomEvent: dom.CustomEvent, MutationObserver: dom.MutationObserver, IS_REACT_ACT_ENVIRONMENT: true };
  const previous = Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const);
  for (const [key, value] of Object.entries(globals)) Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  try {
    const { createRoot } = await import('react-dom/client');
    const { beginAgentAction, getAgentTabControl, resetAgentTabControlForTests, takeOverAgentTab, returnAgentTab } = await import('@/lib/browser/agentControl');
    const { useGlobalSessionStatusStore } = await import('@/sync/global-session-status');
    const { BrowserAgentTurnWatcher } = await import('./BrowserAgentControl');
    const container = document.createElement('div'); document.body.append(container);
    const root = createRoot(container);
    try {
      await act(async () => { useGlobalSessionStatusStore.setState({ activeSessionIds: new Set(['one', 'two']) }); beginAgentAction('a', 'one'); beginAgentAction('b', 'two'); root.render(<BrowserAgentTurnWatcher />); });
      await act(async () => { useGlobalSessionStatusStore.setState({ activeSessionIds: new Set(['two']) }); });
      expect(getAgentTabControl('a')).toBeNull();
      expect(getAgentTabControl('b')?.mode).toBe('agent');
      await act(async () => { takeOverAgentTab('b'); });
      await act(async () => { useGlobalSessionStatusStore.setState({ activeSessionIds: new Set() }); });
      expect(getAgentTabControl('b')?.mode).toBe('human');
      await act(async () => { returnAgentTab('b'); });
      expect(getAgentTabControl('b')).toBeNull();
    } finally { await act(async () => root.unmount()); resetAgentTabControlForTests(); useGlobalSessionStatusStore.setState({ activeSessionIds: new Set() }); }
  } finally {
    await dom.happyDOM.close();
    for (const [key, descriptor] of previous) if (descriptor) Object.defineProperty(globalThis, key, descriptor); else Reflect.deleteProperty(globalThis, key);
  }
});
