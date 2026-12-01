import { describe, expect, test } from 'bun:test';
import { browserPartitionOf, browserProfileIdForTools, browserProfileIdFromTools, browserSiteDirectoryOf, isNamedBrowserProfileId } from './browserProfile';

describe('browser profile partitions', () => {
  const id = 'edb7c38d-a415-4c6e-8ec9-41195bbf5f44';

  test('profile IDs listed by the tools route back to their original partitions', () => {
    expect(browserProfileIdForTools('main')).toBe('Main');
    expect(browserPartitionOf('/repo', browserProfileIdFromTools('Main'))).toBe('persist:openchamber-browser');
    expect(browserProfileIdFromTools(browserProfileIdForTools(id))).toBe(id);
  });

  test('keeps the existing partition for Main and isolates named profiles', () => {
    expect(browserPartitionOf('/repo')).toBe('persist:openchamber-browser');
    expect(browserPartitionOf('/repo', 'main')).toBe('persist:openchamber-browser');
    expect(browserPartitionOf('/repo', id)).toBe(`persist:openchamber-browser-profile:${id}`);
  });

  test('accepts canonical v4 IDs only', () => {
    expect(isNamedBrowserProfileId(id)).toBe(true);
    expect(isNamedBrowserProfileId(id.toUpperCase())).toBe(false);
    expect(isNamedBrowserProfileId('edb7c38d-a415-1c6e-8ec9-41195bbf5f44')).toBe(false);
    expect(() => browserPartitionOf('/repo', 'invalid')).toThrow('Invalid browser profile ID');
  });

  test('preserves isolated-space partitions', () => {
    expect(browserPartitionOf('/spaces/a1b2c3d4e5f6/repo', id)).toBe('openchamber-space-preview:a1b2c3d4e5f6');
  });
});

describe('site partitions with a ready Space draft', () => {
  const project = '/fixture/project';
  const draft = '/spaces/a1b2c3d4e5f6/repo';
  const space = '/spaces/b1c2d3e4f5a6/repo';
  const named = 'edb7c38d-a415-4c6e-8ec9-41195bbf5f44';
  const mainPartition = 'persist:openchamber-browser';
  const namedPartition = `persist:openchamber-browser-profile:${named}`;

  test.each([
    ['named profile', named, namedPartition],
    ['Main', 'main', mainPartition],
  ])('keeps an explicitly bound %s tab local', (_name, browserProfileId, partition) => {
    const savedTab = { directory: project, browserProfileId, localProfileBound: true };
    const directory = browserSiteDirectoryOf(savedTab, project, draft);
    expect({ directory, partition: browserPartitionOf(directory, savedTab.browserProfileId) })
      .toEqual({ directory: project, partition });
  });

  test.each([
    ['implicit Main', undefined],
    ['legacy profile metadata', named],
  ])('lets an unbound tab with %s follow the draft', (_name, browserProfileId) => {
    const savedTab = { directory: project, browserProfileId };
    const directory = browserSiteDirectoryOf(savedTab, project, draft);
    expect({ directory, partition: browserPartitionOf(directory, savedTab.browserProfileId) })
      .toEqual({ directory: draft, partition: 'openchamber-space-preview:a1b2c3d4e5f6' });
  });

  test('keeps a Space-owned tab in its own Space when a different draft is ready', () => {
    const savedTab = { directory: space, browserProfileId: 'main' };
    const directory = browserSiteDirectoryOf(savedTab, project, draft);
    expect({ directory, partition: browserPartitionOf(directory, savedTab.browserProfileId) })
      .toEqual({ directory: space, partition: 'openchamber-space-preview:b1c2d3e4f5a6' });
  });

  test('keeps a background local tab in its own directory and partition', () => {
    const savedTab = { directory: '/fixture/background', browserProfileId: named };
    const directory = browserSiteDirectoryOf(savedTab, project, draft);
    expect({ directory, partition: browserPartitionOf(directory, savedTab.browserProfileId) })
      .toEqual({ directory: savedTab.directory, partition: namedPartition });
  });
});
