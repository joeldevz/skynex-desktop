import { beforeEach, expect, spyOn, test } from 'bun:test';
import { z } from 'zod';
import * as desktop from '@/lib/desktop';
import * as runtime from '@/lib/runtime-switch';
import { selectBrowserProfileTabs, useUIStore } from './useUIStore';

const PROFILE_ID = 'edb7c38d-a415-4c6e-8ec9-41195bbf5f44';

beforeEach(() => { useUIStore.setState({
  contextPanelByDirectory: {},
  browserProfiles: [{ id: 'main', name: 'Main' }],
  activeBrowserProfileId: 'main',
  browserActiveTabByDirectory: {},
}); });

test('browser tab profile survives subsequent panel mutations', () => {
  const store = useUIStore.getState();
  store.openContextPanelTab('/repo', { mode: 'browser', dedupeKey: 'profile-test' });
  const panel = useUIStore.getState().contextPanelByDirectory['/repo'];
  useUIStore.setState({
    browserProfiles: [{ id: 'main', name: 'Main' }, { id: PROFILE_ID, name: 'Research' }],
    contextPanelByDirectory: {
      '/repo': { ...panel, tabs: panel.tabs.map((tab) => tab.mode === 'browser' ? { ...tab, profileId: PROFILE_ID } : tab) },
    },
  });
  store.openContextFile('/repo', '/repo/file.ts');
  expect(useUIStore.getState().contextPanelByDirectory['/repo'].tabs.find((tab) => tab.mode === 'browser')?.profileId).toBe(PROFILE_ID);
});

test('legacy browser tabs are selected as Main and profile selection has an independent tab pointer', () => {
  const store = useUIStore.getState();
  store.openContextBrowser('/repo', 'https://example.com');
  const mainTab = useUIStore.getState().contextPanelByDirectory['/repo'].tabs[0];
  expect(mainTab.profileId).toBe('main');

  useUIStore.setState({
    browserProfiles: [{ id: 'main', name: 'Main' }, { id: PROFILE_ID, name: 'Research' }],
    activeBrowserProfileId: PROFILE_ID,
    contextPanelByDirectory: {
      '/repo': {
        ...useUIStore.getState().contextPanelByDirectory['/repo'],
        tabs: [mainTab, { ...mainTab, id: `browser:${PROFILE_ID}:https://example.org`, profileId: PROFILE_ID, targetPath: 'https://example.org' }],
      },
    },
    browserActiveTabByDirectory: { '/repo': { [PROFILE_ID]: `browser:${PROFILE_ID}:https://example.org` } },
  });

  expect(selectBrowserProfileTabs(useUIStore.getState(), '/repo', PROFILE_ID)).toMatchObject({
    profile: { id: PROFILE_ID, name: 'Research' },
    tabs: [{ profileId: PROFILE_ID, targetPath: 'https://example.org' }],
    activeTabId: `browser:${PROFILE_ID}:https://example.org`,
  });
  expect(selectBrowserProfileTabs(useUIStore.getState(), '/repo', 'main').tabs).toEqual([mainTab]);
});

test('agent background opens retain Main behavior without changing selected profile', () => {
  useUIStore.setState({
    browserProfiles: [{ id: 'main', name: 'Main' }, { id: PROFILE_ID, name: 'Research' }],
    activeBrowserProfileId: PROFILE_ID,
  });

  const tabId = useUIStore.getState().openAgentBrowserTab('/repo', 'https://example.com', 'session-1');
  const tab = useUIStore.getState().contextPanelByDirectory['/repo'].tabs.find((entry) => entry.id === tabId);
  expect(tab).toMatchObject({ profileId: 'main', ownerSessionId: 'session-1' });
  expect(useUIStore.getState().openAgentBrowserTab('/repo', 'https://example.org', 'session-1', PROFILE_ID)).toBeNull();
  expect(useUIStore.getState().activeBrowserProfileId).toBe(PROFILE_ID);
});

test('local desktop opens the requested named profile in the background and ordinary Space opens stay in Main', () => {
  const shell = spyOn(desktop, 'isElectronShell').mockReturnValue(true);
  const key = spyOn(runtime, 'getRuntimeKey').mockReturnValue('local');
  try {
    useUIStore.setState({ browserProfiles: [{ id: 'main', name: 'Main' }, { id: PROFILE_ID, name: 'Research' }] });
    const { openAgentBrowserTab } = useUIStore.getState();
    const localTab = openAgentBrowserTab('/repo', 'https://local.invalid/', 'session-local', PROFILE_ID);
    useUIStore.setState({ activeBrowserProfileId: PROFILE_ID });
    const spaceDirectory = '/spaces/a1b2c3d4e5f6/repo';
    const spaceTab = openAgentBrowserTab(spaceDirectory, 'https://space.invalid/', 'session-space');
    const state = useUIStore.getState();
    expect(state.contextPanelByDirectory['/repo']).toMatchObject({
      isOpen: false, tabs: [{ id: localTab, profileId: PROFILE_ID, ownerSessionId: 'session-local' }],
    });
    expect(state.contextPanelByDirectory[spaceDirectory]).toMatchObject({
      isOpen: false, tabs: [{ id: spaceTab, profileId: 'main', ownerSessionId: 'session-space' }],
    });
    expect(state.activeBrowserProfileId).toBe(PROFILE_ID);
  } finally {
    key.mockRestore();
    shell.mockRestore();
  }
});

test.each(['implicit', 'explicit'] as const)('remote desktop keeps %s opens out of local named profiles', (selection) => {
  const shell = spyOn(desktop, 'isElectronShell').mockReturnValue(true);
  const key = spyOn(runtime, 'getRuntimeKey').mockReturnValue('host:fixture');
  try {
    useUIStore.setState({
      browserProfiles: [{ id: 'main', name: 'Main' }, { id: PROFILE_ID, name: 'Research' }],
      activeBrowserProfileId: PROFILE_ID,
    });
    const { openAgentBrowserTab } = useUIStore.getState();
    const tabId = openAgentBrowserTab('/repo', 'https://remote.invalid/', 'session-remote', selection === 'explicit' ? PROFILE_ID : undefined);
    const state = useUIStore.getState();
    if (selection === 'explicit') {
      expect({ tabId, panel: state.contextPanelByDirectory['/repo'] }).toEqual({ tabId: null, panel: undefined });
    } else {
      expect(state.contextPanelByDirectory['/repo']).toMatchObject({
        isOpen: false, tabs: [{ id: tabId, profileId: 'main', ownerSessionId: 'session-remote' }],
      });
    }
    expect(state.activeBrowserProfileId).toBe(PROFILE_ID);
  } finally {
    key.mockRestore();
    shell.mockRestore();
  }
});

test('hydration discards incomplete explicit bindings but restores unbound legacy tabs in Main', () => {
  const { merge } = useUIStore.persist.getOptions();
  if (!merge) throw new Error('Missing UI store hydration merge');
  const restored = merge({ contextPanelByDirectory: { '/repo': { tabs: [
    { mode: 'browser', targetPath: 'https://bound.invalid/', localProfileBound: true },
    { mode: 'browser', targetPath: 'https://legacy.invalid/' },
  ] } } }, useUIStore.getState());
  expect(restored.contextPanelByDirectory['/repo'].tabs.map(({ targetPath, profileId, localProfileBound }) => ({ targetPath, profileId, localProfileBound })))
    .toEqual([{ targetPath: 'https://legacy.invalid/', profileId: 'main', localProfileBound: undefined }]);
});

test('version 28 browser state migrates to a persisted Main profile catalog', async () => {
  useUIStore.getState().openContextBrowser('/repo', 'https://example.com');
  const options = useUIStore.persist.getOptions();
  if (!options.partialize || !options.migrate) throw new Error('Missing UI store persistence hooks');
  const projection = z.looseObject({
    contextPanelByDirectory: z.looseObject({
      '/repo': z.looseObject({ tabs: z.tuple([z.looseObject({})]) }),
    }),
  }).parse(options.partialize(useUIStore.getState()));
  const { browserProfiles: _profiles, activeBrowserProfileId: _activeProfile, browserActiveTabByDirectory: _activeTabs, ...persisted } = projection;
  const panel = persisted.contextPanelByDirectory['/repo'];
  const legacyState = {
    ...persisted,
    contextPanelByDirectory: {
      ...persisted.contextPanelByDirectory,
      '/repo': { ...panel, tabs: [{ ...panel.tabs[0], profileId: undefined }] },
    },
  };

  const migrated = z.looseObject({}).parse(await options.migrate(legacyState, 28));
  expect(migrated.browserProfiles).toEqual([{ id: 'main', name: 'Main' }]);
  expect(migrated.activeBrowserProfileId).toBe('main');
  expect(migrated.browserActiveTabByDirectory).toMatchObject({ '/repo': { main: 'browser:https://example.com' } });
  expect(migrated.contextPanelByDirectory).toMatchObject({ '/repo': { tabs: [{ mode: 'browser', profileId: 'main' }] } });
});
