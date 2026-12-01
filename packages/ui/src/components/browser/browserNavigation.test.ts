import { describe, expect, mock, test } from 'bun:test';

const loadNavigationHelper = async () => {
  try {
    return await import('./browserNavigation');
  } catch (error) {
    if (String(error).includes("Cannot find module './browserNavigation'")) return null;
    throw error;
  }
};

describe('resolved browser navigation cancellation', () => {
  test('does not resolve or apply a target when already cancelled', async () => {
    const navigation = await loadNavigationHelper();
    expect(navigation).not.toBeNull();
    if (!navigation) return;

    const controller = new AbortController();
    controller.abort();
    let resolutions = 0;
    const apply = mock<(target: string) => void>();

    await navigation.applyResolvedBrowserNavigation(
      async () => { resolutions += 1; return 'https://example.com'; },
      apply,
      controller.signal,
    );

    expect(resolutions).toBe(0);
    expect(apply).not.toHaveBeenCalled();
  });

  test('does not apply a target when cancellation happens during resolution', async () => {
    const navigation = await loadNavigationHelper();
    expect(navigation).not.toBeNull();
    if (!navigation) return;

    const controller = new AbortController();
    let finishResolution: ((target: string) => void) | undefined;
    const resolveTarget = () => new Promise<string>((resolve) => { finishResolution = resolve; });
    const apply = mock<(target: string) => void>();
    const applying = navigation.applyResolvedBrowserNavigation(resolveTarget, apply, controller.signal);

    controller.abort();
    finishResolution?.('https://example.com');
    await applying;

    expect(apply).not.toHaveBeenCalled();
  });

  test('applies resolved targets for live and human navigation without a signal', async () => {
    const navigation = await loadNavigationHelper();
    expect(navigation).not.toBeNull();
    if (!navigation) return;

    const apply = mock<(target: string) => void>();
    await navigation.applyResolvedBrowserNavigation(async () => 'https://agent.example/', apply);
    await navigation.applyResolvedBrowserNavigation(async () => 'https://human.example/', apply);

    expect(apply.mock.calls).toEqual([
      ['https://agent.example/'],
      ['https://human.example/'],
    ]);
  });
});
