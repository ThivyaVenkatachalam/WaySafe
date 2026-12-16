import test from 'node:test';
import assert from 'node:assert/strict';
import {searchPlaces} from '../src/api/waysafeApi.js';

const json = (body, status = 200) => new Response(JSON.stringify(body), {status, headers: {'Content-Type': 'application/json'}});

test('encodes place searches and converts GeoJSON coordinates', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => json({
    type: 'FeatureCollection', features: [
      {geometry: {type: 'Point', coordinates: [80.23, 12.99]}, properties: {name: 'Library', city: 'Chennai', country: 'India'}}
    ]
  }));
  const controller = new AbortController();
  assert.deepEqual(await searchPlaces('Library & Main', controller.signal), [{name: 'Library, Chennai, India', lat: 12.99, lng: 80.23}]);
  const [url, options] = fetch.mock.calls[0].arguments;
  assert.equal(new URL(url).searchParams.get('q'), 'Library & Main');
  assert.equal(options.signal, controller.signal);
});

test('distinguishes no matches from failed or malformed responses', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => json({type: 'FeatureCollection', features: []}));
  assert.deepEqual(await searchPlaces('Chennai'), []);
  fetch.mock.mockImplementation(async () => json({}, 503));
  await assert.rejects(searchPlaces('Chennai'), /place_search_failed/);
  fetch.mock.mockImplementation(async () => json({type: 'FeatureCollection', features: [
    {geometry: {type: 'Point', coordinates: [200, 12]}, properties: {name: 'Invalid'}}
  ]}));
  await assert.rejects(searchPlaces('Chennai'), /place_search_failed/);
});
