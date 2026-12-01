import { expect, test } from 'bun:test';
import React, { act } from 'react';
import { Window } from 'happy-dom';

type Started = { target: Element; keyframes: Keyframe[]; options: KeyframeAnimationOptions; cancelled: boolean };

test('edge lobes run as compositor animations only while active, unpaused and motion is allowed', async () => {
  const dom = new Window();
  const globals = { window: dom, document: dom.document, navigator: dom.navigator, HTMLElement: dom.HTMLElement, Element: dom.Element, Node: dom.Node, Event: dom.Event, IS_REACT_ACT_ENVIRONMENT: true };
  const previous = Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const);
  for (const [key, value] of Object.entries(globals)) Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  const media = dom.matchMedia('(prefers-reduced-motion: reduce)');
  let reduced = false;
  Object.defineProperty(media, 'matches', { get: () => reduced });
  dom.matchMedia = () => media;
  const started: Started[] = [];
  const nativeAnimate = Object.getOwnPropertyDescriptor(dom.Element.prototype, 'animate');
  Object.defineProperty(dom.Element.prototype, 'animate', {
    configurable: true,
    value(this: Element, keyframes: Keyframe[], options: KeyframeAnimationOptions) {
      const record: Started = { target: this, keyframes, options, cancelled: false };
      started.push(record);
      return { cancel: () => { record.cancelled = true; } };
    },
  });
  const running = () => started.filter((animation) => !animation.cancelled);
  try {
    const { createRoot } = await import('react-dom/client');
    const { ClockPausedContext } = await import('@/hooks/clockPausedContext');
    const { BrowserAgentWaves } = await import('./BrowserAgentWaves');
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);
    const render = async (active: boolean, paused: boolean, warning = false) => {
      await act(async () => root.render(<ClockPausedContext.Provider value={paused}><BrowserAgentWaves active={active} warning={warning} /></ClockPausedContext.Provider>));
    };
    const strips = () => [...container.querySelectorAll('.browser-agent-wave-strip')];
    try {
      await render(true, false);
      expect(strips()).toHaveLength(4);
      expect(running()).toHaveLength(4);
      expect(running().map((animation) => animation.target)).toEqual(strips());
      for (const animation of started) {
        expect(animation.keyframes.flatMap((frame) => Object.keys(frame))).toEqual(['transform', 'transform']);
        expect(animation.options.iterations).toBe(Infinity);
        expect(animation.options.direction).toBe('alternate');
      }
      expect(new Set(started.map((animation) => animation.options.duration)).size).toBe(4);
      expect(strips().every((strip) => strip.getAttribute('style') === null)).toBe(true);

      await render(true, false, true);
      expect(container.firstElementChild?.className).toContain('browser-agent-waves-warning');
      expect(started).toHaveLength(4);
      expect(running()).toHaveLength(4);

      await render(false, false);
      expect(running()).toHaveLength(0);
      expect(started).toHaveLength(4);

      await render(true, true, true);
      expect(container.firstElementChild?.className).toContain('browser-agent-waves-warning');
      expect(running()).toHaveLength(0);
      expect(started).toHaveLength(4);

      await render(true, false);
      expect(running()).toHaveLength(4);
      expect(started).toHaveLength(8);

      reduced = true;
      await act(async () => media.dispatchEvent(new dom.Event('change')));
      expect(running()).toHaveLength(0);
      expect(started).toHaveLength(8);

      reduced = false;
      await act(async () => media.dispatchEvent(new dom.Event('change')));
      expect(running()).toHaveLength(4);
      expect(started).toHaveLength(12);
    } finally { await act(async () => root.unmount()); }
    expect(running()).toHaveLength(0);
  } finally {
    if (nativeAnimate) Object.defineProperty(dom.Element.prototype, 'animate', nativeAnimate); else Reflect.deleteProperty(dom.Element.prototype, 'animate');
    await dom.happyDOM.close();
    for (const [key, descriptor] of previous) if (descriptor) Object.defineProperty(globalThis, key, descriptor); else Reflect.deleteProperty(globalThis, key);
  }
});
