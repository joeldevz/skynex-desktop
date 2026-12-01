import assert from 'node:assert/strict';
import test from 'node:test';
import { createBrowserPanelMediaPermissionCoordinator as createCoordinator } from './browser-panel-media.mjs';

const request = (overrides = {}) => ({
  permission: 'media',
  profileId: 'profile-1',
  requestingUrl: 'https://camera.example/capture',
  requestedMediaTypes: ['video'],
  documentId: 'document-1',
  isLocalRenderer: true,
  isMainFrame: true,
  isRegularIntegratedPage: true,
  isAgentControlled: false,
  isIsolatedSpace: false,
  ...overrides,
});

const liveState = (overrides = {}) => ({
  cameraEnabled: true,
  microphoneEnabled: true,
  isForeground: true,
  documentId: 'document-1',
  ...overrides,
});

const deferred = () => {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
};

const decisionKey = ({ profileId, origin, device }) => JSON.stringify([profileId, origin, device]);

const createDecisionStore = (initial = []) => {
  const decisions = new Map(initial.map(([key, decision]) => [decisionKey(key), decision]));
  const reads = [];
  const writes = [];
  return {
    reads,
    writes,
    readDecision: async (key) => {
      reads.push(key);
      return decisions.get(decisionKey(key)) ?? null;
    },
    writeDecision: async (entry) => {
      writes.push(entry);
      decisions.set(decisionKey(entry), entry.decision);
    },
  };
};

test('keeps camera and microphone disabled by default without opening a prompt', async () => {
  let prompts = 0;
  const coordinator = createCoordinator({
    readLiveState: () => liveState({ cameraEnabled: false, microphoneEnabled: false }),
    promptForPermission: async () => { prompts += 1; return true; },
  });

  assert.equal(await coordinator.requestPermission(request({ requestedMediaTypes: ['audio', 'video'] })), false);
  assert.equal(prompts, 0);
});

test('prompts with only the requested devices after independent opt-in checks pass', async () => {
  const prompts = [];
  const coordinator = createCoordinator({
    readLiveState: () => liveState({ cameraEnabled: true, microphoneEnabled: false }),
    promptForPermission: async (details) => { prompts.push(details); return true; },
  });

  assert.equal(await coordinator.requestPermission(request({ requestedMediaTypes: ['video'] })), true);
  assert.deepEqual(prompts, [{ origin: 'https://camera.example', devices: ['video'] }]);

  assert.equal(await coordinator.requestPermission(request({ requestedMediaTypes: ['audio'] })), false);
  assert.equal(prompts.length, 1);
});

test('allows or denies an exact audio and video request from the one-time native decision', async () => {
  const decisions = [true, false];
  const prompted = [];
  const coordinator = createCoordinator({
    readLiveState: () => liveState(),
    promptForPermission: async (details) => {
      prompted.push(details);
      return decisions.shift();
    },
  });

  assert.equal(await coordinator.requestPermission(request({ requestedMediaTypes: ['audio', 'video'] })), true);
  assert.equal(await coordinator.requestPermission(request({ requestedMediaTypes: ['audio', 'video'] })), false);
  assert.deepEqual(prompted, [
    { origin: 'https://camera.example', devices: ['audio', 'video'] },
    { origin: 'https://camera.example', devices: ['audio', 'video'] },
  ]);
});

test('fails closed for unrelated permissions, unsupported devices, and untrusted contexts', async () => {
  let prompts = 0;
  const coordinator = createCoordinator({
    readLiveState: (context) => liveState({ isForeground: context.isForeground !== false }),
    promptForPermission: async () => { prompts += 1; return true; },
  });

  for (const context of [
    request({ permission: 'display-capture' }),
    request({ requestedMediaTypes: ['unknown'] }),
    request({ isForeground: false }),
    request({ isLocalRenderer: false }),
    request({ isMainFrame: false }),
    request({ isRegularIntegratedPage: false }),
    request({ isAgentControlled: true }),
    request({ isIsolatedSpace: true }),
    request({ requestingUrl: 'file:///tmp/camera.html' }),
  ]) {
    assert.equal(await coordinator.requestPermission(context), false);
  }
  assert.equal(prompts, 0);
});

test('denies a second simultaneous request while a native prompt is pending', async () => {
  const pendingPrompt = deferred();
  let prompts = 0;
  const coordinator = createCoordinator({
    readLiveState: () => liveState(),
    promptForPermission: () => { prompts += 1; return pendingPrompt.promise; },
  });

  const first = coordinator.requestPermission(request());
  assert.equal(await coordinator.requestPermission(request({ requestedMediaTypes: ['audio'] })), false);
  pendingPrompt.resolve(true);
  assert.equal(await first, true);
  assert.equal(prompts, 1);
});

test('denies approval when the document changes or a required setting is disabled while awaiting consent', async () => {
  for (const changedState of [
    liveState({ documentId: 'document-2' }),
    liveState({ cameraEnabled: false }),
  ]) {
    const pendingPrompt = deferred();
    let reads = 0;
    const coordinator = createCoordinator({
      readLiveState: () => reads++ === 0 ? liveState() : changedState,
      promptForPermission: () => pendingPrompt.promise,
    });

    const result = coordinator.requestPermission(request());
    pendingPrompt.resolve(true);
    assert.equal(await result, false);
  }
});

test('remembers an eligible approval by profile, canonical origin, and requested device', async () => {
  const store = createDecisionStore();
  let prompts = 0;
  const coordinator = createCoordinator({
    readLiveState: () => liveState(),
    promptForPermission: async () => { prompts += 1; return true; },
    readDecision: store.readDecision,
    writeDecision: store.writeDecision,
  });
  const cameraRequest = request({ requestingUrl: 'https://camera.example:443/capture?mode=1' });

  assert.equal(await coordinator.requestPermission(cameraRequest), true);
  assert.equal(await coordinator.requestPermission(cameraRequest), true);
  assert.equal(prompts, 1);
  assert.deepEqual(store.writes, [{
    profileId: 'profile-1',
    origin: 'https://camera.example',
    device: 'video',
    decision: 'allow',
  }]);
  assert.deepEqual(store.reads, [
    { profileId: 'profile-1', origin: 'https://camera.example', device: 'video' },
    { profileId: 'profile-1', origin: 'https://camera.example', device: 'video' },
  ]);
});

test('remembers a human denial so the same profile, origin, and device does not prompt again', async () => {
  const store = createDecisionStore();
  let prompts = 0;
  const coordinator = createCoordinator({
    readLiveState: () => liveState(),
    promptForPermission: async () => { prompts += 1; return false; },
    readDecision: store.readDecision,
    writeDecision: store.writeDecision,
  });

  assert.equal(await coordinator.requestPermission(request()), false);
  assert.equal(await coordinator.requestPermission(request()), false);
  assert.equal(prompts, 1);
  assert.deepEqual(store.writes, [{
    profileId: 'profile-1',
    origin: 'https://camera.example',
    device: 'video',
    decision: 'deny',
  }]);
});

test('keeps remembered decisions independent across profile, origin, and device', async () => {
  const cameraKey = { profileId: 'profile-1', origin: 'https://camera.example', device: 'video' };
  const store = createDecisionStore([[cameraKey, 'allow']]);
  const prompts = [];
  const coordinator = createCoordinator({
    readLiveState: () => liveState(),
    promptForPermission: async (details) => { prompts.push(details); return true; },
    readDecision: store.readDecision,
    writeDecision: store.writeDecision,
  });

  assert.equal(await coordinator.requestPermission(request()), true);
  assert.equal(await coordinator.requestPermission(request({ profileId: 'profile-2' })), true);
  assert.equal(await coordinator.requestPermission(request({ requestingUrl: 'https://other.example/capture' })), true);
  assert.equal(await coordinator.requestPermission(request({ requestedMediaTypes: ['audio'] })), true);
  assert.deepEqual(prompts, [
    { origin: 'https://camera.example', devices: ['video'] },
    { origin: 'https://other.example', devices: ['video'] },
    { origin: 'https://camera.example', devices: ['audio'] },
  ]);
  assert.deepEqual(store.writes, [
    { profileId: 'profile-2', origin: 'https://camera.example', device: 'video', decision: 'allow' },
    { profileId: 'profile-1', origin: 'https://other.example', device: 'video', decision: 'allow' },
    { profileId: 'profile-1', origin: 'https://camera.example', device: 'audio', decision: 'allow' },
  ]);
});

test('does not let a saved approval bypass a disabled device switch', async () => {
  const store = createDecisionStore([[{ profileId: 'profile-1', origin: 'https://camera.example', device: 'video' }, 'allow']]);
  let prompts = 0;
  const coordinator = createCoordinator({
    readLiveState: () => liveState({ cameraEnabled: false }),
    promptForPermission: async () => { prompts += 1; return true; },
    readDecision: store.readDecision,
    writeDecision: store.writeDecision,
  });

  assert.equal(await coordinator.requestPermission(request()), false);
  assert.equal(prompts, 0);
  assert.deepEqual(store.writes, []);
});

test('does not use a remembered approval for an agent-controlled or otherwise untrusted request', async () => {
  const store = createDecisionStore([[{ profileId: 'profile-1', origin: 'https://camera.example', device: 'video' }, 'allow']]);
  let prompts = 0;
  const coordinator = createCoordinator({
    readLiveState: () => liveState(),
    promptForPermission: async () => { prompts += 1; return true; },
    readDecision: store.readDecision,
    writeDecision: store.writeDecision,
  });

  assert.equal(await coordinator.requestPermission(request({ isAgentControlled: true })), false);
  assert.equal(await coordinator.requestPermission(request({ isRegularIntegratedPage: false })), false);
  assert.equal(prompts, 0);
  assert.deepEqual(store.reads, []);
});

test('revalidates live document, device switches, and request eligibility before persisting a pending decision', async () => {
  const changedRequest = request();
  const pendingPrompt = deferred();
  const store = createDecisionStore();
  const coordinator = createCoordinator({
    readLiveState: () => liveState(),
    promptForPermission: () => pendingPrompt.promise,
    readDecision: store.readDecision,
    writeDecision: store.writeDecision,
  });

  const result = coordinator.requestPermission(changedRequest);
  changedRequest.isAgentControlled = true;
  pendingPrompt.resolve(true);

  assert.equal(await result, false);
  assert.deepEqual(store.writes, []);
});

test('revalidates the live document before allowing or saving either a pending approval or denial', async () => {
  for (const promptResult of [true, false]) {
    const pendingPrompt = deferred();
    const store = createDecisionStore();
    let reads = 0;
    const coordinator = createCoordinator({
      readLiveState: () => reads++ === 0 ? liveState() : liveState({ documentId: 'document-2' }),
      promptForPermission: () => pendingPrompt.promise,
      readDecision: store.readDecision,
      writeDecision: store.writeDecision,
    });

    const result = coordinator.requestPermission(request());
    pendingPrompt.resolve(promptResult);

    assert.equal(await result, false);
    assert.equal(reads, 2);
    assert.deepEqual(store.writes, []);
  }
});

test('revalidates device eligibility before allowing or saving either a pending approval or denial', async () => {
  for (const promptResult of [true, false]) {
    const pendingPrompt = deferred();
    const store = createDecisionStore();
    let reads = 0;
    const coordinator = createCoordinator({
      readLiveState: () => reads++ === 0 ? liveState() : liveState({ cameraEnabled: false }),
      promptForPermission: () => pendingPrompt.promise,
      readDecision: store.readDecision,
      writeDecision: store.writeDecision,
    });

    const result = coordinator.requestPermission(request());
    pendingPrompt.resolve(promptResult);

    assert.equal(await result, false);
    assert.equal(reads, 2);
    assert.deepEqual(store.writes, []);
  }
});

test('a mixed request remembers only the exact requested devices', async () => {
  const store = createDecisionStore();
  const prompts = [];
  const coordinator = createCoordinator({
    readLiveState: () => liveState(),
    promptForPermission: async (details) => { prompts.push(details); return true; },
    readDecision: store.readDecision,
    writeDecision: store.writeDecision,
  });

  assert.equal(await coordinator.requestPermission(request({ requestedMediaTypes: ['audio', 'video'] })), true);
  assert.deepEqual(prompts, [{ origin: 'https://camera.example', devices: ['audio', 'video'] }]);
  assert.deepEqual(store.writes, [
    { profileId: 'profile-1', origin: 'https://camera.example', device: 'audio', decision: 'allow' },
    { profileId: 'profile-1', origin: 'https://camera.example', device: 'video', decision: 'allow' },
  ]);
});
