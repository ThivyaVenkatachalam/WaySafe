import test from 'node:test';
import assert from 'node:assert/strict';
import {nearbyHospitals} from '../src/api/waysafeApi.js';

const json = (body, status = 200) => new Response(JSON.stringify(body), {status, headers: {'Content-Type': 'application/json'}});

test('finds and orders nearby node, way and relation hospitals', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => json({elements: [
    {type: 'way', id: 1, center: {lat: 12.02, lon: 80}, tags: {name: 'Farther'}},
    {type: 'node', id: 1, lat: 12.001, lon: 80, tags: {name: 'Closest'}},
    {type: 'relation', id: 2, center: {lat: 12.01, lon: 80}},
    {type: 'node', id: 3, lat: 13, lon: 80}
  ]}));
  const results = await nearbyHospitals(12, 80);
  assert.deepEqual(results.map(x => x.id), ['node-1', 'relation-2', 'way-1']);
  assert.equal(results[0].name, 'Closest');
  assert.ok(results[0].distance > 100 && results[0].distance < 120);
  assert.match(decodeURIComponent(fetch.mock.calls[0].arguments[0]), /nwr\(around:5000,12,80\)/);
});

test('returns no results for an empty response and limits the closest results to eight', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => json({elements: []}));
  assert.deepEqual(await nearbyHospitals(12, 80), []);
  fetch.mock.mockImplementation(async () => json({elements: Array.from({length: 10}, (_, i) =>
    ({type: 'node', id: i, lat: 12 + (10 - i) / 1000, lon: 80}))}));
  assert.deepEqual((await nearbyHospitals(12, 80)).map(x => x.id), ['node-9', 'node-8', 'node-7', 'node-6', 'node-5', 'node-4', 'node-3', 'node-2']);
});

test('surfaces failed, incomplete and malformed responses rather than reporting no hospitals', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => json({}, 503));
  await assert.rejects(nearbyHospitals(12, 80), /hospital_lookup_error/);
  fetch.mock.mockImplementation(async () => json({remark: 'runtime error: timed out', elements: []}));
  await assert.rejects(nearbyHospitals(12, 80), /hospital_lookup_error/);
  fetch.mock.mockImplementation(async () => json({elements: [{type: 'way', id: 1}]}));
  await assert.rejects(nearbyHospitals(12, 80), /hospital_lookup_error/);
  await assert.rejects(nearbyHospitals(NaN, 80), /location_unavailable/);
});
