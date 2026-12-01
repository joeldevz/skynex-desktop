import assert from 'node:assert/strict';
import test from 'node:test';

import { browserProfileIdFromPartition, browserProfilePartition } from './browser-profile-partition.mjs';

const PROFILE_ID = '8c0d0b40-ff3f-4d45-9f84-121b15d34222';

test('formats and recognizes the exact persistent browser profile partition', () => {
  const partition = `persist:openchamber-browser-profile:${PROFILE_ID}`;
  assert.equal(browserProfilePartition(PROFILE_ID), partition);
  assert.equal(browserProfileIdFromPartition(partition), PROFILE_ID);
});

test('rejects malformed, non-canonical and non-v4 profile partition names', () => {
  for (const partition of [
    'persist:openchamber-browser-profile:8c0d0b40-ff3f-4d45-9f84-121b15d3422A',
    'persist:openchamber-browser-profile:8c0d0b40-ff3f-1d45-9f84-121b15d34222',
    'persist:openchamber-browser-profile:8c0d0b40-ff3f-4d45-7f84-121b15d34222',
    'persist:openchamber-browser-profile:8c0d0b40-ff3f-4d45-9f84-121b15d34222-extra',
    'persist:openchamber-browser-profile: 8c0d0b40-ff3f-4d45-9f84-121b15d34222',
    'persist:openchamber-browser-profile-other:8c0d0b40-ff3f-4d45-9f84-121b15d34222',
  ]) {
    assert.equal(browserProfileIdFromPartition(partition), null);
  }
  assert.throws(() => browserProfilePartition(PROFILE_ID.toUpperCase()), /Invalid browser profile ID/);
});
