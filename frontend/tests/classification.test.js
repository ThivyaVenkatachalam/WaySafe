import test from 'node:test';
import assert from 'node:assert/strict';
import {classify} from '../src/api/waysafeApi.js';

test('passes cancellation to the photo-classification request', async t => {
  const previousStorage = globalThis.localStorage;
  globalThis.localStorage = {getItem: () => null};
  t.after(() => {
    if (previousStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = previousStorage;
  });
  const fetch = t.mock.method(globalThis, 'fetch', async () =>
    new Response(JSON.stringify({suggestion: null, confirmation_required: true}), {status: 200}));
  const controller = new AbortController();
  await classify(new FormData(), controller.signal);
  assert.equal(fetch.mock.calls[0].arguments[1].signal, controller.signal);
});
