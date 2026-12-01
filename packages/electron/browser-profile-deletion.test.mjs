import assert from 'node:assert/strict';
import test from 'node:test';

import { browserProfilePartition } from './browser-profile-partition.mjs';
import { deleteBrowserProfile } from './browser-profile-deletion.mjs';

const PROFILE_ID = '8c0d0b40-ff3f-4d45-9f84-121b15d34222';
const OTHER_PROFILE_ID = '993a6179-af05-435b-943d-82509acae6ba';
const INVALID_PROFILE_ID = 'not-a-profile';

test('deletes one named profile after shutting down only its guests and flushes its session', async () => {
  const targetPartition = browserProfilePartition(PROFILE_ID);
  const otherPartition = browserProfilePartition(OTHER_PROFILE_ID);
  const calls = [];
  const guests = [
    { partition: targetPartition, webContents: { destroy: () => calls.push('destroy:target') } },
    { partition: 'persist:openchamber-browser', webContents: { destroy: () => calls.push('destroy:main') } },
    { partition: otherPartition, webContents: { destroy: () => calls.push('destroy:other') } },
    { partition: 'persist:openchamber-space:space-1', webContents: { destroy: () => calls.push('destroy:space') } },
  ];
  const targetSession = {
    clearStorageData: async () => calls.push('clear:storage'),
    clearCache: async () => calls.push('clear:cache'),
    flushStorageData: () => calls.push('flush:storage'),
  };
  const sessionFromPartition = (partition) => {
    calls.push(`session:${partition}`);
    return targetSession;
  };
  const getBrowserGuests = () => guests;

  await deleteBrowserProfile({ profileId: PROFILE_ID, sessionFromPartition, getBrowserGuests });

  assert.deepEqual(calls, [
    'destroy:target',
    `session:${targetPartition}`,
    'clear:storage',
    'clear:cache',
    'flush:storage',
  ]);
});

test('rejects Main and invalid profile IDs before resolving sessions or guests', async () => {
  const calls = [];
  const dependencies = {
    sessionFromPartition: () => calls.push('session'),
    getBrowserGuests: () => calls.push('guests'),
  };

  for (const profileId of ['main', INVALID_PROFILE_ID]) {
    await assert.rejects(
      Promise.resolve().then(() => deleteBrowserProfile({ profileId, ...dependencies })),
      /profile|Main|invalid/i,
    );
  }
  assert.deepEqual(calls, []);
});

test('rejects when clearing or flushing profile data fails', async () => {
  const partition = browserProfilePartition(PROFILE_ID);

  for (const failingOperation of ['clearStorageData', 'flushStorageData']) {
    const expectedError = new Error(`${failingOperation} failed`);
    const session = {
      clearStorageData: failingOperation === 'clearStorageData'
        ? async () => { throw expectedError; }
        : async () => {},
      clearCache: async () => {},
      flushStorageData: failingOperation === 'flushStorageData'
        ? () => { throw expectedError; }
        : () => {},
    };

    await assert.rejects(
      deleteBrowserProfile({
        profileId: PROFILE_ID,
        sessionFromPartition: (requestedPartition) => {
          assert.equal(requestedPartition, partition);
          return session;
        },
        getBrowserGuests: () => [{ partition, webContents: { destroy() {} } }],
      }),
      (error) => error === expectedError,
    );
  }
});
