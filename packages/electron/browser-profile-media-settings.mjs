import { z } from 'zod';
import { browserProfilePartition } from './browser-profile-partition.mjs';

const mediaPermissionSetting = z.boolean();

const validateProfileId = (profileId) => {
  if (profileId !== 'main') browserProfilePartition(profileId);
};

export const readBrowserProfileMediaSettings = (settingsRoot, profileId) => {
  validateProfileId(profileId);
  const settings = settingsRoot?.browserProfileMediaSettings?.[profileId];
  return { camera: settings?.camera === true, microphone: settings?.microphone === true };
};

export const updateBrowserProfileMediaSettings = (settingsRoot, profileId, mediaSettings) => {
  validateProfileId(profileId);
  if (!mediaSettings) throw new Error('Invalid browser profile media settings');
  const camera = mediaPermissionSetting.safeParse(mediaSettings.camera);
  if (!camera.success) throw new Error('Invalid browser profile media settings');
  const microphone = mediaPermissionSetting.safeParse(mediaSettings.microphone);
  if (!microphone.success) {
    throw new Error('Invalid browser profile media settings');
  }
  return {
    ...settingsRoot,
    browserProfileMediaSettings: {
      ...settingsRoot?.browserProfileMediaSettings,
      [profileId]: { camera: camera.data, microphone: microphone.data },
    },
  };
};
