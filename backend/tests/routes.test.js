// Input validation of the API routes (these cases are rejected before any network or database call).
const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const weatherRoute = require('../routes/weather');
const { clean } = require('../routes/favorites');

test('favorites: clean() accepts a valid city', () => {
  assert.deepEqual(
    clean({ key: 'colombo-lk', name: ' Colombo, LK ', lat: 6.93, lon: 79.85, extra: 'ignored' }),
    { key: 'colombo-lk', name: 'Colombo, LK', lat: 6.93, lon: 79.85 }
  );
});

test('favorites: clean() rejects bad input', () => {
  const ok = { key: 'colombo-lk', name: 'Colombo', lat: 6.93, lon: 79.85 };
  assert.equal(clean(null), null);
  assert.equal(clean({ ...ok, key: 'Colombo' }), null);       // uppercase
  assert.equal(clean({ ...ok, key: 'a b' }), null);           // space
  assert.equal(clean({ ...ok, name: '   ' }), null);          // empty name
  assert.equal(clean({ ...ok, lat: 91 }), null);              // out of range
  assert.equal(clean({ ...ok, lon: -181 }), null);
  assert.equal(clean({ ...ok, lat: null }), null);            // not a number
  assert.equal(clean({ ...ok, lon: '79.85' }), null);         // string, not number
});

test('favorites: clean() shortens very long names', () => {
  const out = clean({ key: 'x', name: 'n'.repeat(200), lat: 0, lon: 0 });
  assert.equal(out.name.length, 60);
});

test('GET /api/weather validates its query', async (t) => {
  const app = express();
  app.use('/api', weatherRoute);
  const server = app.listen(0);
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}/api/weather`;

  const status = async (qs) => (await fetch(base + qs)).status;
  assert.equal(await status(''), 400);                          // nothing given
  assert.equal(await status('?q='), 400);                       // empty city
  assert.equal(await status('?q=' + 'a'.repeat(81)), 400);      // too long
  assert.equal(await status('?lat=abc&lon=1'), 400);            // not a number
  assert.equal(await status('?lat=91&lon=0'), 400);             // latitude out of range
  assert.equal(await status('?lat=0&lon=181'), 400);            // longitude out of range
  assert.equal(await status('?lat=5'), 400);                    // longitude missing
});
