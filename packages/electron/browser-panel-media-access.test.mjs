import assert from 'node:assert/strict';
import test from 'node:test';
import { createBrowserPanelMediaAccess } from './browser-panel-media-access.mjs';

const ORIGIN = 'https://camera.example';
const PROFILE_ID = '8c0d0b40-ff3f-4d45-9f84-121b15d34222';

const makeContext = (overrides = {}) => ({
  profileId: 'main',
  documentId: 'document-1',
  origin: ORIGIN,
  isLocalRenderer: true,
  isMainFrame: true,
  isRegularIntegratedPage: true,
  isAgentControlled: false,
  isIsolatedSpace: false,
  isForeground: true,
  ...overrides,
});

const makeSettings = (overrides = {}) => ({
  browserProfileMediaSettings: {
    main: { camera: true, microphone: true },
    [PROFILE_ID]: { camera: true, microphone: true },
  },
  browserProfileMediaDecisions: [],
  ...overrides,
});

const makeDetails = (overrides = {}) => ({
  requestingUrl: `${ORIGIN}/capture`,
  mediaTypes: ['video'],
  isMainFrame: true,
  ...overrides,
});

const decisionKey = ({ profileId, origin, device }) => JSON.stringify([profileId, origin, device]);

const createFixture = ({
  context = makeContext(),
  settings = makeSettings(),
  prompt = async () => true,
  writeDecision,
} = {}) => {
  const contents = {};
  let liveContext = context;
  let settingsRoot = settings;
  const prompts = [];
  const writes = [];
  const promptStarted = deferred();
  const access = createBrowserPanelMediaAccess({
    readContext: (target) => target === contents ? liveContext : null,
    readSettings: () => settingsRoot,
    writeDecision: async (query, stillEligible) => {
      if (writeDecision) return writeDecision(query, stillEligible, writes);
      if (stillEligible() !== true) {
        throw new Error('Permission request is no longer eligible');
      }
      writes.push(query);
      const current = settingsRoot.browserProfileMediaDecisions;
      settingsRoot = {
        ...settingsRoot,
        browserProfileMediaDecisions: [...current, query],
      };
    },
    promptForPermission: async (request, target) => {
      prompts.push({ request, target });
      promptStarted.resolve();
      return prompt(request, target, prompts);
    },
  });

  return {
    access,
    contents,
    prompts,
    writes,
    promptStarted: promptStarted.promise,
    get context() { return liveContext; },
    set context(next) { liveContext = next; },
    get settings() { return settingsRoot; },
    set settings(next) { settingsRoot = next; },
    request: (permission = 'media', details = makeDetails()) => (
      access.requestPermission(contents, permission, details)
    ),
  };
};

const deferred = () => {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
};

test('prompts once and reuses an eligible saved camera allow while the profile opt-in and foreground remain enabled', async () => {
  const fixture = createFixture();

  assert.equal(await fixture.request(), true);
  assert.equal(await fixture.request(), true);
  assert.deepEqual(fixture.prompts, [{
    request: { origin: ORIGIN, devices: ['video'] },
    target: fixture.contents,
  }]);
  assert.deepEqual(fixture.writes, [{
    profileId: 'main', origin: ORIGIN, device: 'video', decision: 'allow',
  }]);

  fixture.settings = {
    ...fixture.settings,
    browserProfileMediaSettings: {
      ...fixture.settings.browserProfileMediaSettings,
      main: { camera: false, microphone: true },
    },
  };
  assert.equal(await fixture.request(), false);
  assert.equal(fixture.prompts.length, 1);
});

test('persists a denial and keeps decisions independent by profile, origin, and device', async () => {
  let promptCount = 0;
  const fixture = createFixture({ prompt: async () => ++promptCount !== 1 });

  assert.equal(await fixture.request(), false);
  assert.equal(await fixture.request(), false);
  fixture.context = makeContext({ origin: 'https://other.example' });
  assert.equal(await fixture.request('media', makeDetails({
    requestingUrl: 'https://other.example/capture',
  })), true);
  fixture.context = makeContext();
  assert.equal(await fixture.request('media', makeDetails({ mediaTypes: ['audio'] })), true);
  fixture.context = makeContext({ profileId: PROFILE_ID });
  assert.equal(await fixture.request(), true);

  assert.deepEqual(fixture.prompts.map(({ request }) => request), [
    { origin: ORIGIN, devices: ['video'] },
    { origin: 'https://other.example', devices: ['video'] },
    { origin: ORIGIN, devices: ['audio'] },
    { origin: ORIGIN, devices: ['video'] },
  ]);
  assert.deepEqual(fixture.writes, [
    { profileId: 'main', origin: ORIGIN, device: 'video', decision: 'deny' },
    { profileId: 'main', origin: 'https://other.example', device: 'video', decision: 'allow' },
    { profileId: 'main', origin: ORIGIN, device: 'audio', decision: 'allow' },
    { profileId: PROFILE_ID, origin: ORIGIN, device: 'video', decision: 'allow' },
  ]);
  assert.equal(fixture.settings.browserProfileMediaDecisions.length, 4);
  assert.notEqual(decisionKey(fixture.writes[0]), decisionKey(fixture.writes[1]));
});

test('does not treat a malformed remembered record as an allow', async () => {
  const fixture = createFixture({
    settings: makeSettings({
      browserProfileMediaDecisions: [{
        profileId: 'main', origin: ORIGIN, device: 'video', decision: 'grant',
      }],
    }),
    prompt: async () => false,
  });

  assert.equal(await fixture.request(), false);
  assert.equal(fixture.prompts.length, 1);
  assert.deepEqual(fixture.writes, [{
    profileId: 'main', origin: ORIGIN, device: 'video', decision: 'deny',
  }]);
});

test('denies requests without live native context, for a non-main-frame detail, or when the URL origin disagrees', async () => {
  const fixture = createFixture();
  const context = fixture.context;

  fixture.context = null;
  assert.equal(await fixture.request(), false);
  fixture.context = context;
  assert.equal(await fixture.request('media', makeDetails({ isMainFrame: false })), false);
  assert.equal(await fixture.request('media', makeDetails({
    requestingUrl: 'https://other.example/capture',
  })), false);
  fixture.context = makeContext({ origin: 'null' });
  assert.equal(await fixture.request('media', makeDetails({
    requestingUrl: 'file:///tmp/camera.html',
  })), false);
  fixture.context = context;
  fixture.context = makeContext({ isLocalRenderer: false });
  assert.equal(await fixture.request(), false);
  fixture.context = makeContext({ isRegularIntegratedPage: false });
  assert.equal(await fixture.request(), false);
  fixture.context = context;
  assert.equal(await fixture.request('geolocation'), false);
  assert.equal(fixture.prompts.length, 0);
  assert.equal(fixture.writes.length, 0);
});

test('denies agent-controlled, isolated-space, and background contexts before prompting', async () => {
  const fixture = createFixture();

  for (const changes of [
    { isAgentControlled: true },
    { isIsolatedSpace: true },
    { isForeground: false },
  ]) {
    fixture.context = makeContext(changes);
    assert.equal(await fixture.request(), false);
  }

  assert.equal(fixture.prompts.length, 0);
  assert.equal(fixture.writes.length, 0);
});

test('does not grant or persist consent when live context changes while the prompt is open', async () => {
  for (const changes of [
    { isAgentControlled: true },
    { isLocalRenderer: false },
    { isRegularIntegratedPage: false },
    { documentId: 'document-2' },
    { profileId: PROFILE_ID },
    { isIsolatedSpace: true },
    { isForeground: false },
  ]) {
    const pending = deferred();
    const fixture = createFixture({ prompt: () => pending.promise });
    const result = fixture.request();

    await fixture.promptStarted;
    fixture.context = makeContext(changes);
    pending.resolve(true);

    assert.equal(await result, false, JSON.stringify(changes));
    assert.deepEqual(fixture.writes, [], JSON.stringify(changes));
  }
});

test('does not grant or persist consent when the profile opt-in is disabled while the prompt is open', async () => {
  const pending = deferred();
  const fixture = createFixture({ prompt: () => pending.promise });
  const result = fixture.request();

  await fixture.promptStarted;
  fixture.settings = {
    ...fixture.settings,
    browserProfileMediaSettings: {
      ...fixture.settings.browserProfileMediaSettings,
      main: { camera: false, microphone: true },
    },
  };
  pending.resolve(true);

  assert.equal(await result, false);
  assert.deepEqual(fixture.writes, []);
});

test('rejects a queued settings write when its synchronous live eligibility guard turns false', async () => {
  const queued = deferred();
  const writeStarted = deferred();
  const fixture = createFixture({
    writeDecision: async (query, stillEligible, writes) => {
      writeStarted.resolve();
      await queued.promise;
      const eligibleAtCommit = stillEligible();
      if (!eligibleAtCommit) throw new Error('Permission request is no longer eligible');
      writes.push(query);
    },
  });
  const result = fixture.request();

  await writeStarted.promise;
  fixture.context = makeContext({ documentId: 'document-2' });
  queued.resolve();

  assert.equal(await result, false);
  assert.deepEqual(fixture.writes, []);
  assert.equal(fixture.settings.browserProfileMediaDecisions.length, 0);
});

test('denies a second request while the first native prompt is still pending', async () => {
  const pending = deferred();
  const fixture = createFixture({ prompt: () => pending.promise });
  const first = fixture.request();

  assert.equal(await fixture.request('media', makeDetails({ mediaTypes: ['audio'] })), false);
  pending.resolve(true);
  assert.equal(await first, true);
  assert.equal(fixture.prompts.length, 1);
});
