import { beforeEach, expect, mock, test } from 'bun:test';

const desktop = await import('@/lib/desktop');
mock.module('@/lib/desktop', () => ({
  ...desktop,
  isVSCodeRuntime: () => false,
  isWebRuntime: () => false,
  isElectronShell: () => true,
  isDesktopLocalOriginActive: () => true,
}));

const { useUIStore } = await import('./useUIStore');

const PROFILE_ID = 'edb7c38d-a415-4c6e-8ec9-41195bbf5f44';
const OTHER_PROFILE_ID = 'b77f1f94-fbc7-45e6-9689-4a0b85f99af2';
const OTHER_PROFILE_TAB = 'browser:other-profile';
const TARGET_PROFILE_TAB = 'browser:deleted-profile';

const makeBrowserTab = (id: string, profileId: string) => ({
  id,
  mode: 'browser' as const,
  profileId,
  targetPath: `https://${id}.example`,
  title: id,
});

beforeEach(() => {
  useUIStore.setState({
    browserProfiles: [
      { id: 'main', name: 'Main' },
      { id: PROFILE_ID, name: 'Research' },
      { id: OTHER_PROFILE_ID, name: 'Docs' },
    ],
    activeBrowserProfileId: PROFILE_ID,
    browserActiveTabByDirectory: {
      '/repo-a': { main: 'browser:main', [PROFILE_ID]: TARGET_PROFILE_TAB, [OTHER_PROFILE_ID]: OTHER_PROFILE_TAB },
      '/repo-b': { [PROFILE_ID]: 'browser:deleted-in-b', [OTHER_PROFILE_ID]: 'browser:docs-in-b' },
    },
    contextPanelByDirectory: {
      '/repo-a': {
        tabs: [
          makeBrowserTab('browser:main', 'main'),
          makeBrowserTab(TARGET_PROFILE_TAB, PROFILE_ID),
          makeBrowserTab(OTHER_PROFILE_TAB, OTHER_PROFILE_ID),
          { id: 'file:keep', mode: 'file', targetPath: '/repo-a/file.ts', title: 'file.ts' },
        ],
        activeTabId: OTHER_PROFILE_TAB,
        isOpen: true,
      },
      '/repo-b': {
        tabs: [
          makeBrowserTab('browser:deleted-in-b', PROFILE_ID),
          makeBrowserTab('browser:docs-in-b', OTHER_PROFILE_ID),
          { id: 'terminal:keep', mode: 'terminal', title: 'Terminal' },
        ],
        activeTabId: 'browser:docs-in-b',
        isOpen: true,
      },
    } as never,
  });
});

test('removeBrowserProfile is available for an Electron profile catalog', () => {
  expect(useUIStore.getState().removeBrowserProfile).toEqual(expect.any(Function));
});

test('removes the acknowledged profile across directories and preserves other selections', async () => {
  const state = useUIStore.getState();
  await state.removeBrowserProfile(PROFILE_ID);

  const updated = useUIStore.getState();
  expect(updated.browserProfiles).toEqual([
    { id: 'main', name: 'Main' },
    { id: OTHER_PROFILE_ID, name: 'Docs' },
  ]);
  expect(updated.activeBrowserProfileId).toBe('main');
  expect(updated.browserActiveTabByDirectory).toEqual({
    '/repo-a': { main: 'browser:main', [OTHER_PROFILE_ID]: OTHER_PROFILE_TAB },
    '/repo-b': { [OTHER_PROFILE_ID]: 'browser:docs-in-b' },
  });
  expect(updated.contextPanelByDirectory['/repo-a']).toMatchObject({
    tabs: [
      { id: 'browser:main', profileId: 'main' },
      { id: OTHER_PROFILE_TAB, profileId: OTHER_PROFILE_ID },
      { id: 'file:keep', mode: 'file' },
    ],
    activeTabId: OTHER_PROFILE_TAB,
  });
  expect(updated.contextPanelByDirectory['/repo-b']).toMatchObject({
    tabs: [
      { id: 'browser:docs-in-b', profileId: OTHER_PROFILE_ID },
      { id: 'terminal:keep', mode: 'terminal' },
    ],
    activeTabId: 'browser:docs-in-b',
  });
});

test('rejects Main, malformed, and unknown profile IDs without changing state', async () => {
  const removeBrowserProfile = useUIStore.getState().removeBrowserProfile;
  const before = useUIStore.getState();

  for (const profileId of ['main', 'invalid', '78a0ad8f-a562-4239-b53c-77c867fae210']) {
    await expect(Promise.resolve().then(() => removeBrowserProfile(profileId))).rejects.toThrow();
  }

  const after = useUIStore.getState();
  expect(after.browserProfiles).toEqual(before.browserProfiles);
  expect(after.activeBrowserProfileId).toBe(before.activeBrowserProfileId);
  expect(after.browserActiveTabByDirectory).toEqual(before.browserActiveTabByDirectory);
  expect(after.contextPanelByDirectory).toEqual(before.contextPanelByDirectory);
});
