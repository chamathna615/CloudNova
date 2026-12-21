const express = require('express');
const { getCityWeather, getCityWeatherByCoords } = require('../services/weather');

const router = express.Router();

const num = (v) => (typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN);
const round2 = (n) => Math.round(n * 100) / 100;

// GET /api/weather?q=Colombo
// GET /api/weather?lat=6.93&lon=79.85[&name=Colombo, LK]   (geolocation / saved favorites)
router.get('/weather', async (req, res) => {
  try {
    let city;
    if (req.query.lat !== undefined || req.query.lon !== undefined) {
      const lat = num(req.query.lat);
      const lon = num(req.query.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
        return res.status(400).json({ error: 'Invalid coordinates' });
      }
      const name = typeof req.query.name === 'string' ? req.query.name.trim().slice(0, 60) : '';
      city = await getCityWeatherByCoords(round2(lat), round2(lon), name);
    } else {
      const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
      if (!q || q.length > 80) return res.status(400).json({ error: 'Enter a city name' });
      city = await getCityWeather(q);
      if (!city) return res.status(404).json({ error: 'City not found' });
    }
    res.json({ key: city.key, city });
  } catch (err) {
    console.error('Weather error:', err.message);
    res.status(502).json({ error: 'Weather service unavailable' });
  }
});

module.exports = router;
