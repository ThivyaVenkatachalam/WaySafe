import test from 'node:test';
import assert from 'node:assert/strict';
import {liveRoutes} from '../src/api/waysafeApi.js';

const start = {lat: 12.99, lng: 80.23}, end = {lat: 13, lng: 80.24};
const json = (body, status = 200) => new Response(JSON.stringify(body), {status, headers: {'Content-Type': 'application/json'}});

test('uses the walking or bicycle engine and converts valid geometry', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => json({
    code: 'Ok', routes: [{geometry: {coordinates: [[80.23, 12.99], [80.24, 13]]}}]
  }));
  assert.deepEqual(await liveRoutes(start, end, 'ped'), [[[12.99, 80.23], [13, 80.24]]]);
  await liveRoutes(start, end, 'rider');
  assert.match(fetch.mock.calls[0].arguments[0], /routed-foot/);
  assert.match(fetch.mock.calls[1].arguments[0], /routed-bike/);
});

test('distinguishes no route from routing-service failures', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => json({code: 'NoRoute'}, 400));
  await assert.rejects(liveRoutes(start, end, 'ped'), /routing_no_routes/);
  fetch.mock.mockImplementation(async () => json({code: 'Ok', routes: []}));
  await assert.rejects(liveRoutes(start, end, 'ped'), /routing_no_routes/);
  fetch.mock.mockImplementation(async () => json({code: 'ServerError'}, 503));
  await assert.rejects(liveRoutes(start, end, 'ped'), /routing_unavailable/);
});

test('rejects malformed or out-of-range route geometry', async t => {
  t.mock.method(globalThis, 'fetch', async () => json({
    code: 'Ok', routes: [{geometry: {coordinates: [[80, 12], [181, 13]]}}]
  }));
  await assert.rejects(liveRoutes(start, end, 'ped'), /routing_unavailable/);
});

test('does not present a zero-length snapped route as an alternative', async t => {
  t.mock.method(globalThis, 'fetch', async () => json({
    code: 'Ok', routes: [{geometry: {coordinates: [[80.23, 12.99], [80.23, 12.99]]}}]
  }));
  await assert.rejects(liveRoutes(start, end, 'ped'), /routing_no_routes/);
});
