import test from 'node:test';
import assert from 'node:assert/strict';
import { ApiError, connectionError } from '../src/services/errors.ts';
import { createCacheSlot, createCollectionCache, loadCachedResource, publicEvent } from '../src/services/resource-cache.ts';

function disk() {
  const files = new Map();
  return {
    async read(key) { return files.get(key) ?? null; },
    async write(key, value) { files.set(key, value); },
  };
}

const current = () => true;
const ignore = () => {};
const disconnected = async () => { throw connectionError(false); };
const unexpectedRequest = () => assert.fail('a known offline read should not call the server');
const first = { id: 'one', title: '첫 행사', publicationStatus: 'published', visibility: 'public' };

test('an online list survives restart and serves both the feed and detail offline', async () => {
  const storage = disk();
  const online = createCollectionCache(storage, 'events', publicEvent);
  const privateDetails = { ...first, memberDetails: '성도 참여 안내' };
  const membersOnly = { ...first, id: 'two', visibility: 'members' };
  await online.list.save([privateDetails, membersOnly, { ...first, id: 'three', publicationStatus: 'hidden' }]);
  const restarted = createCollectionCache(storage, 'events', publicEvent);
  assert.deepEqual(await loadCachedResource(unexpectedRequest, restarted.list, true, current, ignore),
    { data: [first], showingSaved: true });
  assert.deepEqual(await loadCachedResource(disconnected, restarted.detail('one'), false, current, ignore),
    { data: first, showingSaved: true });
  assert.equal(await restarted.detail('two').read(), undefined);
});

test('a direct detail visit does not masquerade as a full feed, and both reads see withdrawals', async () => {
  const events = createCollectionCache(disk(), 'events', publicEvent);
  const detail = events.detail('one');
  await detail.save(first);
  assert.equal(await events.list.read(), undefined);
  await events.list.save([first]);
  await detail.save({ ...first, visibility: 'members' });
  assert.deepEqual(await events.list.read(), []);
  await detail.save(first);
  await events.list.save([]);
  assert.equal(await detail.read(), undefined);
});

test('an empty saved result is usable while a first offline visit reports the network failure', async () => {
  const slot = createCacheSlot(disk(), 'news');
  await assert.rejects(loadCachedResource(unexpectedRequest, slot, true, current, ignore), { code: 'NETWORK_ERROR' });
  await slot.save([]);
  assert.deepEqual(await loadCachedResource(disconnected, slot, false, current, ignore), { data: [], showingSaved: true });
});

test('saved content is available during refresh, and the latest successful result replaces it', async () => {
  const slot = createCacheSlot(disk(), 'retreat');
  await slot.save('old');
  const live = Promise.withResolvers();
  const preview = Promise.withResolvers();
  const refresh = loadCachedResource(() => live.promise, slot, false, current, preview.resolve);
  assert.equal(await preview.promise, 'old');
  live.resolve('new');
  assert.deepEqual(await refresh, { data: 'new', showingSaved: false });
  assert.equal(await slot.read(), 'new');
});

test('only connection failures can use fallback, and a denied or deleted resource is evicted', async () => {
  const detail = createCollectionCache(disk(), 'events', publicEvent).detail('one');
  for (const status of [401, 403, 404, 410, 500]) {
    await detail.save(first);
    const error = new ApiError('REQUEST_FAILED', 'server response', status);
    await assert.rejects(loadCachedResource(async () => { throw error; }, detail, false, current, ignore), error);
    assert.deepEqual(await detail.read(), status === 500 ? first : undefined);
  }
});

test('a superseded refresh cannot overwrite newer data or evict it with a late failure', async () => {
  const slot = createCacheSlot(disk(), 'news');
  await slot.save('newer');
  await loadCachedResource(async () => 'older', slot, false, () => false, ignore);
  const failure = new ApiError('NOT_FOUND', 'withdrawn', 404);
  await assert.rejects(loadCachedResource(async () => { throw failure; }, slot, false, () => false, ignore), failure);
  assert.equal(await slot.read(), 'newer');
});

test('a corrupt file and a write failure still allow live results and in-memory offline reads', async () => {
  const slot = createCacheSlot({ read: async () => '{', write: async () => { throw Error('full'); } }, 'news');
  assert.deepEqual(await loadCachedResource(async () => ['latest'], slot, false, current, ignore), { data: ['latest'], showingSaved: false });
  assert.deepEqual(await loadCachedResource(disconnected, slot, false, current, ignore), { data: ['latest'], showingSaved: true });
});
