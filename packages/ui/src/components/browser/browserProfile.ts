import { spaceIdOfDirectory } from '@/lib/spaces/space-route';

export const MAIN_BROWSER_PROFILE_ID = 'main';
const TOOL_MAIN_BROWSER_PROFILE_ID = 'Main';

export const browserProfileIdForTools = (id: string): string => (
  id === MAIN_BROWSER_PROFILE_ID ? TOOL_MAIN_BROWSER_PROFILE_ID : id
);

export const browserProfileIdFromTools = (id: string): string => (
  id === TOOL_MAIN_BROWSER_PROFILE_ID ? MAIN_BROWSER_PROFILE_ID : id
);

export const isNamedBrowserProfileId = (id: string): boolean => (
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id)
);

export type BrowserSiteTab = { directory: string; localProfileBound?: boolean };

export const browserTabFollowsDraftSpace = (tab: BrowserSiteTab, shownDirectory: string): boolean => (
  tab.directory === shownDirectory && tab.localProfileBound !== true && !spaceIdOfDirectory(tab.directory)
);

export const browserSiteDirectoryOf = (tab: BrowserSiteTab, shownDirectory: string, draftSpaceDirectory: string | null): string => (
  browserTabFollowsDraftSpace(tab, shownDirectory)
    ? draftSpaceDirectory ?? tab.directory
    : tab.directory
);

export const browserPartitionOf = (directory: string, profileId?: string): string => {
  const spaceId = spaceIdOfDirectory(directory);
  if (spaceId) return `openchamber-space-preview:${spaceId}`;
  if (!profileId || profileId === MAIN_BROWSER_PROFILE_ID) return 'persist:openchamber-browser';
  if (!isNamedBrowserProfileId(profileId)) throw new Error('Invalid browser profile ID');
  return `persist:openchamber-browser-profile:${profileId}`;
};
