import { isNamedBrowserProfileId } from '@/components/browser/browserProfile';
import { invokeDesktop } from '@/lib/desktop';
import { useUIStore } from '@/stores/useUIStore';

export async function deleteDesktopBrowserProfile(profileId: string): Promise<void> {
  const state = useUIStore.getState();
  if (!isNamedBrowserProfileId(profileId) || !state.browserProfiles.some(({ id }) => id === profileId)) {
    throw new Error('Invalid browser profile');
  }
  const result = await invokeDesktop<{ deleted: boolean }>('desktop_browser_delete_profile', { profileId });
  if (result?.deleted !== true) throw new Error('Browser profile deletion failed');
  await state.removeBrowserProfile(profileId);
}
