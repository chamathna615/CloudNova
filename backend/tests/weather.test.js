// Run with: npm test   (from the backend folder)
const test = require('node:test');
const assert = require('node:assert/strict');
const { _internals: w } = require('../services/weather');

test('aqiLabel maps US AQI ranges', () => {
  assert.equal(w.aqiLabel(0), 'Good');
  assert.equal(w.aqiLabel(50), 'Good');
  assert.equal(w.aqiLabel(51), 'Moderate');
  assert.equal(w.aqiLabel(101), 'Unhealthy for Sensitive');
  assert.equal(w.aqiLabel(151), 'Unhealthy');
  assert.equal(w.aqiLabel(201), 'Very Unhealthy');
  assert.equal(w.aqiLabel(301), 'Hazardous');
});

test('uvLabel maps UV index ranges', () => {
  assert.equal(w.uvLabel(2), 'Low');
  assert.equal(w.uvLabel(3), 'Moderate');
  assert.equal(w.uvLabel(6), 'High');
  assert.equal(w.uvLabel(8), 'Very High');
  assert.equal(w.uvLabel(11), 'Extreme');
});

test('compass turns degrees into directions', () => {
  assert.equal(w.compass(0), 'N');
  assert.equal(w.compass(90), 'E');
  assert.equal(w.compass(225), 'SW');
  assert.equal(w.compass(350), 'N'); // wraps around
  assert.equal(w.compass(undefined), 'N');
});

test('describe picks condition and icon, with a night variant', () => {
  assert.deepEqual(w.describe(0, 1), { condition: 'Clear Sky', icon: 'wb_sunny' });
  assert.deepEqual(w.describe(0, 0), { condition: 'Clear Sky', icon: 'nights_stay' });
  assert.deepEqual(w.describe(3, 0), { condition: 'Overcast', icon: 'cloud' });
  assert.deepEqual(w.describe(61, 1), { condition: 'Rain', icon: 'rainy' });
  assert.deepEqual(w.describe(999, 1), { condition: 'Unknown', icon: 'cloud' });
});

test('hour12 formats ISO times', () => {
  assert.equal(w.hour12('2026-12-21T15:30', true), '3:30 PM');
  assert.equal(w.hour12('2026-12-21T00:00'), '12 AM');
  assert.equal(w.hour12('2026-12-21T12:00'), '12 PM');
});

test('outdoorTag summarises the Prolog analysis', () => {
  assert.equal(w.outdoorTag(null), 'Live Conditions');
  assert.equal(w.outdoorTag({ rain: 'rain' }), 'Rain Expected');
  assert.equal(w.outdoorTag({ rain: 'possible_rain' }), 'Showers Possible');
  assert.equal(w.outdoorTag({ rain: 'no_rain', wind: 'windy' }), 'Windy Conditions');
  assert.equal(w.outdoorTag({ rain: 'no_rain', wind: 'calm', uv: 'uv_high' }), 'High UV Alert');
  assert.equal(w.outdoorTag({ rain: 'no_rain', wind: 'calm', uv: 'uv_low' }), 'Good Outdoor Conditions');
});
