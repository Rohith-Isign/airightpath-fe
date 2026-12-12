import test from 'node:test';
import assert from 'node:assert/strict';
import { createSingleFlight, createRefreshRunner } from '../src/utils/refresh-request.utils.ts';

test('concurrent loads share a request, while later refreshes load fresh data', async () => {
  const load = createSingleFlight();
  let calls = 0;
  let resolve;
  const first = load('candidate-a', () => { calls++; return new Promise(done => { resolve = done; }); });
  const second = load('candidate-a', () => { calls++; return Promise.resolve('duplicate'); });
  assert.equal(first, second);
  await Promise.resolve();
  assert.equal(calls, 1);
  resolve('original');
  assert.equal(await second, 'original');
  assert.equal(await load('candidate-a', async () => { calls++; return 'fresh'; }), 'fresh');
  assert.equal(calls, 2);
});

test('different candidates never share a request', async () => {
  const load = createSingleFlight();
  const a = load('a', async () => ['interview-a']);
  const b = load('b', async () => ['interview-b']);
  assert.notEqual(a, b);
  assert.deepEqual(await a, ['interview-a']);
  assert.deepEqual(await b, ['interview-b']);
});

test('failed and synchronously throwing loads can be retried', async () => {
  const load = createSingleFlight();
  await assert.rejects(load('a', async () => { throw new Error('offline'); }), /offline/);
  await assert.rejects(load('a', () => { throw new Error('setup'); }), /setup/);
  assert.equal(await load('a', async () => 'recovered'), 'recovered');
});

test('focus and visibility events share work even when the first refresh finishes quickly', async () => {
  let now = 0;
  let calls = 0;
  const refresh = createRefreshRunner(async () => { calls++; }, () => now);
  await refresh();
  now = 50;
  await refresh();
  assert.equal(calls, 1);
  now = 300;
  await refresh();
  assert.equal(calls, 2);
});

test('timer events cannot overlap a slow refresh', async () => {
  let now = 0;
  let calls = 0;
  let resolve;
  const refresh = createRefreshRunner(() => { calls++; return new Promise(done => { resolve = done; }); }, () => now);
  const first = refresh();
  await Promise.resolve();
  now = 60_000;
  assert.equal(refresh(), first);
  assert.equal(calls, 1);
  resolve();
  await first;
});

test('a background refresh failure does not block later attempts', async () => {
  let now = 0;
  let calls = 0;
  const refresh = createRefreshRunner(async () => { calls++; throw new Error('offline'); }, () => now);
  await refresh();
  now = 1_000;
  await refresh();
  assert.equal(calls, 2);
});
