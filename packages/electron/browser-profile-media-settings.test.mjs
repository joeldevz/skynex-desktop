import assert from 'node:assert/strict';
import test from 'node:test';
import { readBrowserProfileMediaSettings, updateBrowserProfileMediaSettings } from './browser-profile-media-settings.mjs';

const MAIN_PROFILE_ID = 'main';
const PROFILE_ID = '8c0d0b40-ff3f-4d45-9f84-121b15d34222';
const OTHER_PROFILE_ID = '993a6179-af05-435b-943d-82509acae6ba';

test('defaults camera and microphone independently to false and ignores legacy global flags', () => {
  const settingsRoot = {
    desktopBrowserCameraEnabled: true,
    desktopBrowserMicrophoneEnabled: true,
  };

  assert.deepEqual(readBrowserProfileMediaSettings(settingsRoot, MAIN_PROFILE_ID), {
    camera: false,
    microphone: false,
  });
  assert.deepEqual(readBrowserProfileMediaSettings(settingsRoot, PROFILE_ID), {
    camera: false,
    microphone: false,
  });
});

test('persists per-profile media choices without changing sibling profiles or other settings', () => {
  const settingsRoot = {
    unrelatedPreference: 'keep-me',
    browserProfileMediaSettings: {
      [OTHER_PROFILE_ID]: { camera: false, microphone: true },
    },
  };

  const updatedRoot = updateBrowserProfileMediaSettings(settingsRoot, PROFILE_ID, {
    camera: true,
    microphone: false,
  });

  assert.deepEqual(readBrowserProfileMediaSettings(updatedRoot, PROFILE_ID), {
    camera: true,
    microphone: false,
  });
  assert.deepEqual(readBrowserProfileMediaSettings(updatedRoot, OTHER_PROFILE_ID), {
    camera: false,
    microphone: true,
  });
  assert.equal(updatedRoot.unrelatedPreference, 'keep-me');
  assert.deepEqual(updatedRoot.browserProfileMediaSettings[OTHER_PROFILE_ID], {
    camera: false,
    microphone: true,
  });
  assert.equal(settingsRoot.browserProfileMediaSettings[PROFILE_ID], undefined);
});

test('rejects invalid profile IDs and incomplete or non-boolean media settings', () => {
  const settingsRoot = {};

  for (const profileId of ['', 'not-a-profile', PROFILE_ID.toUpperCase(), '8c0d0b40-ff3f-1d45-9f84-121b15d34222']) {
    assert.throws(() => readBrowserProfileMediaSettings(settingsRoot, profileId), /profile|invalid/i);
    assert.throws(
      () => updateBrowserProfileMediaSettings(settingsRoot, profileId, { camera: true, microphone: false }),
      /profile|invalid/i,
    );
  }

  for (const mediaSettings of [
    null,
    {},
    { camera: true },
    { camera: true, microphone: 'false' },
  ]) {
    assert.throws(
      () => updateBrowserProfileMediaSettings(settingsRoot, MAIN_PROFILE_ID, mediaSettings),
      /media|setting|boolean|invalid/i,
    );
  }
});
