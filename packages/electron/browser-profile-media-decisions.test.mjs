import assert from 'node:assert/strict';
import test from 'node:test';
import {
  readBrowserProfileMediaDecision,
  updateBrowserProfileMediaDecision,
} from './browser-profile-media-decisions.mjs';

const MAIN_PROFILE_ID = 'main';
const PROFILE_ID = '8c0d0b40-ff3f-4d45-9f84-121b15d34222';
const OTHER_PROFILE_ID = '993a6179-af05-435b-943d-82509acae6ba';
const ORIGIN = 'https://media.example';

test('reads no decision for missing or malformed persisted records', () => {
  assert.equal(readBrowserProfileMediaDecision({}, {
    profileId: MAIN_PROFILE_ID,
    origin: ORIGIN,
    device: 'video',
  }), null);

  for (const browserProfileMediaDecisions of [
    null,
    {},
    'allow',
    [{ profileId: MAIN_PROFILE_ID, origin: ORIGIN, device: 'video', decision: 'grant' }],
    [{ profileId: MAIN_PROFILE_ID, origin: ORIGIN, device: 'video', decision: true }],
  ]) {
    assert.equal(readBrowserProfileMediaDecision({ browserProfileMediaDecisions }, {
      profileId: MAIN_PROFILE_ID,
      origin: ORIGIN,
      device: 'video',
    }), null);
  }
});

test('round-trips explicit allow and deny decisions through JSON', () => {
  let settingsRoot = {};
  settingsRoot = updateBrowserProfileMediaDecision(settingsRoot, {
    profileId: MAIN_PROFILE_ID,
    origin: ORIGIN,
    device: 'video',
    decision: 'allow',
  });
  settingsRoot = updateBrowserProfileMediaDecision(settingsRoot, {
    profileId: PROFILE_ID,
    origin: 'http://audio.example:8080',
    device: 'audio',
    decision: 'deny',
  });
  const restoredRoot = JSON.parse(JSON.stringify(settingsRoot));

  assert.equal(readBrowserProfileMediaDecision(restoredRoot, {
    profileId: MAIN_PROFILE_ID,
    origin: ORIGIN,
    device: 'video',
  }), 'allow');
  assert.equal(readBrowserProfileMediaDecision(restoredRoot, {
    profileId: PROFILE_ID,
    origin: 'http://audio.example:8080',
    device: 'audio',
  }), 'deny');
});

test('isolates decisions by profile, canonical origin, and audio or video', () => {
  let settingsRoot = {};
  for (const [profileId, origin, device] of [
    [MAIN_PROFILE_ID, ORIGIN, 'video'],
    [OTHER_PROFILE_ID, ORIGIN, 'video'],
    [MAIN_PROFILE_ID, 'https://other.example', 'video'],
    [MAIN_PROFILE_ID, ORIGIN, 'audio'],
  ]) {
    settingsRoot = updateBrowserProfileMediaDecision(settingsRoot, {
      profileId,
      origin,
      device,
      decision: 'allow',
    });
  }

  assert.equal(readBrowserProfileMediaDecision(settingsRoot, {
    profileId: PROFILE_ID,
    origin: ORIGIN,
    device: 'video',
  }), null);
  for (const [profileId, origin, device] of [
    [MAIN_PROFILE_ID, ORIGIN, 'video'],
    [OTHER_PROFILE_ID, ORIGIN, 'video'],
    [MAIN_PROFILE_ID, 'https://other.example', 'video'],
    [MAIN_PROFILE_ID, ORIGIN, 'audio'],
  ]) {
    assert.equal(readBrowserProfileMediaDecision(settingsRoot, { profileId, origin, device }), 'allow');
  }
});

test('overwrites only an exact record and preserves unrelated settings and records', () => {
  const settingsRoot = {
    unrelatedPreference: 'keep-me',
    nestedSettings: { enabled: true },
    browserProfileMediaDecisions: [
      { profileId: MAIN_PROFILE_ID, origin: ORIGIN, device: 'video', decision: 'allow' },
      { profileId: MAIN_PROFILE_ID, origin: ORIGIN, device: 'audio', decision: 'allow' },
      { profileId: OTHER_PROFILE_ID, origin: ORIGIN, device: 'video', decision: 'deny' },
    ],
  };

  const updatedRoot = updateBrowserProfileMediaDecision(settingsRoot, {
    profileId: MAIN_PROFILE_ID,
    origin: ORIGIN,
    device: 'video',
    decision: 'deny',
  });

  assert.equal(updatedRoot.browserProfileMediaDecisions.filter((record) => (
    record.profileId === MAIN_PROFILE_ID && record.origin === ORIGIN && record.device === 'video'
  )).length, 1);
  assert.equal(readBrowserProfileMediaDecision(updatedRoot, {
    profileId: MAIN_PROFILE_ID,
    origin: ORIGIN,
    device: 'video',
  }), 'deny');
  assert.equal(readBrowserProfileMediaDecision(updatedRoot, {
    profileId: MAIN_PROFILE_ID,
    origin: ORIGIN,
    device: 'audio',
  }), 'allow');
  assert.equal(readBrowserProfileMediaDecision(updatedRoot, {
    profileId: OTHER_PROFILE_ID,
    origin: ORIGIN,
    device: 'video',
  }), 'deny');
  assert.equal(updatedRoot.unrelatedPreference, 'keep-me');
  assert.deepEqual(updatedRoot.nestedSettings, { enabled: true });
  assert.equal(settingsRoot.browserProfileMediaDecisions[0].decision, 'allow');
});

test('rejects invalid profile IDs, non-canonical origins, devices, and decisions on write', () => {
  for (const profileId of [
    '',
    'not-a-profile',
    PROFILE_ID.toUpperCase(),
    '8c0d0b40-ff3f-1d45-9f84-121b15d34222',
  ]) {
    assert.throws(() => updateBrowserProfileMediaDecision({}, {
      profileId,
      origin: ORIGIN,
      device: 'video',
      decision: 'allow',
    }), /profile|invalid/i);
  }

  for (const origin of [
    'file:///tmp/page.html',
    'ftp://media.example',
    'https://media.example/path',
    'https://media.example/?query=1',
    'https://media.example#fragment',
    'https://user:password@media.example',
    'HTTPS://media.example',
  ]) {
    assert.throws(() => updateBrowserProfileMediaDecision({}, {
      profileId: MAIN_PROFILE_ID,
      origin,
      device: 'video',
      decision: 'allow',
    }), /origin|invalid/i);
  }

  for (const [device, decision] of [
    ['location', 'allow'],
    ['camera', 'allow'],
    ['microphone', 'allow'],
    ['video', 'grant'],
    ['video', true],
    ['audio', null],
  ]) {
    assert.throws(() => updateBrowserProfileMediaDecision({}, {
      profileId: MAIN_PROFILE_ID,
      origin: ORIGIN,
      device,
      decision,
    }), /device|decision|invalid/i);
  }
});
