import { expect, test } from 'bun:test';
import React, { act } from 'react';
import { Window } from 'happy-dom';

test('cancel keeps the profile; confirm targets only the profile named by the dialog', async () => {
  const dom = new Window();
  const globals = {
    window: dom, document: dom.document, navigator: dom.navigator,
    HTMLElement: dom.HTMLElement, Element: dom.Element, Node: dom.Node, Event: dom.Event,
    CustomEvent: dom.CustomEvent, MutationObserver: dom.MutationObserver, IS_REACT_ACT_ENVIRONMENT: true,
    requestAnimationFrame: dom.requestAnimationFrame.bind(dom),
    cancelAnimationFrame: dom.cancelAnimationFrame.bind(dom),
  };
  const previous = Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const);
  for (const [key, value] of Object.entries(globals)) {
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  }
  try {
    const { createRoot } = await import('react-dom/client');
    const { I18nProvider } = await import('@/lib/i18n');
    const { BrowserProfileDeleteDialog } = await import('./BrowserProfileDeleteDialog');
    const { BrowserProfilePicker } = await import('./BrowserProfilePicker');
    const { MAIN_BROWSER_PROFILE_ID } = await import('./browserProfile');
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);
    try {
      const profile = { id: 'd8fb4a7c-0d5e-4d89-8552-1d46b04cb157', name: 'Research' };
      const deleted: string[] = [];
      const onDelete = async (id: string) => { deleted.push(id); };
      const onClose = () => render(null);
      const render = (target: typeof profile | null) => root.render(
        <I18nProvider><BrowserProfileDeleteDialog profile={target} onClose={onClose} onDelete={onDelete} /></I18nProvider>,
      );
      const show = () => render(profile);
      const click = async (label: string) => {
        const button = Array.from(document.querySelectorAll('button')).find((entry) => entry.textContent?.trim() === label);
        if (!button) throw new Error(`Dialog button not found: ${label}`);
        await act(async () => button.click());
      };

      await act(async () => show());
      expect(document.querySelector('[role="dialog"]')?.textContent).toContain(profile.name);
      await click('Cancel');
      expect(deleted).toEqual([]);
      await act(async () => show());
      await click('Delete');
      expect(deleted).toEqual([profile.id]);

      const profiles = [{ id: MAIN_BROWSER_PROFILE_ID, name: 'Main' }, profile];
      const showSettingsPicker = (activeId: string) => root.render(
        <I18nProvider>
          <BrowserProfilePicker layout="settings" profiles={profiles} activeId={activeId}
            onSelect={() => {}} onCreate={() => false} onDelete={onDelete} />
        </I18nProvider>,
      );
      const deleteAction = () => Array.from(container.querySelectorAll('button')).find(
        (button) => button.textContent?.trim() === 'Delete browser profile',
      );

      await act(async () => showSettingsPicker(MAIN_BROWSER_PROFILE_ID));
      expect(deleteAction()?.disabled).toBe(true);
      await act(async () => showSettingsPicker(profile.id));
      expect(deleteAction()?.disabled).toBe(false);
      await click('Delete browser profile');
      expect(document.querySelector('[role="dialog"]')?.textContent).toContain(profile.name);
      expect(deleted).toEqual([profile.id]);
      await click('Cancel');
      expect(deleted).toEqual([profile.id]);
      await click('Delete browser profile');
      await click('Delete');
      expect(deleted).toEqual([profile.id, profile.id]);
    } finally {
      await act(async () => root.unmount());
    }
  } finally {
    await dom.happyDOM.close();
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});
