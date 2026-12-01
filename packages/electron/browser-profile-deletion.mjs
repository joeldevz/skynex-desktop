import { browserProfilePartition } from './browser-profile-partition.mjs';

export async function deleteBrowserProfile({ profileId, sessionFromPartition, getBrowserGuests }) {
  const partition = browserProfilePartition(profileId);
  for (const guest of getBrowserGuests()) {
    if (guest.partition === partition) guest.webContents.destroy();
  }
  const browserSession = sessionFromPartition(partition);
  await browserSession.clearStorageData();
  await browserSession.clearCache();
  await browserSession.flushStorageData();
}
