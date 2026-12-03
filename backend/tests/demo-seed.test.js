import test from 'node:test';
import assert from 'node:assert/strict';
import { localStore, resetLocalStoreForTests, seedDemoNotices } from '../src/services/localStore.js';

test('local demo notices seed once with valid lifecycle states', async () => {
  resetLocalStoreForTests();
  const first = await seedDemoNotices();
  const notices = await localStore.list();
  const current = new Date();
  assert.deepEqual(first, { seeded: true, count: 10 });
  assert.equal(notices.length, 10);
  assert.equal(notices.filter(n => n.status === 'PUBLISHED' && new Date(n.publishAt) < current && new Date(n.expiresAt) > current).length, 7);
  assert.equal(notices.filter(n => n.status === 'SCHEDULED' && new Date(n.publishAt) > current).length, 2);
  assert.equal(notices.filter(n => n.status === 'EXPIRED' && new Date(n.expiresAt) < current).length, 1);
  assert.ok(notices.every(n => n.isDemo));
});

test('demo seeding does not duplicate or overwrite existing local notices', async () => {
  const before = await localStore.list();
  const second = await seedDemoNotices();
  assert.deepEqual(second, { seeded: false, count: 0 });
  assert.equal((await localStore.list()).length, before.length);
  resetLocalStoreForTests();
  await localStore.put({ noticeId: 'user-created', title: 'Existing notice' });
  assert.deepEqual(await seedDemoNotices(), { seeded: false, count: 0 });
  assert.deepEqual((await localStore.list()).map(n => n.noticeId), ['user-created']);
  resetLocalStoreForTests();
});
