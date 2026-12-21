const express = require('express');
const mongoose = require('mongoose');
const Prediction = require('../models/Prediction');
const { optionalAuth, requireAuth } = require('../middleware/auth');
const { runPrediction } = require('../services/prolog');

const router = express.Router();

const inRange = (v, min, max) => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;

function validate(b) {
  const location = typeof b.location === 'string' ? b.location.trim().slice(0, 60) : '';
  const unit = b.unit === 'f' ? 'f' : b.unit === 'c' ? 'c' : null;
  if (!unit) return { error: "unit must be 'c' or 'f'" };
  if (!inRange(b.temperature, -100, 200)) return { error: 'Invalid temperature' };
  if (!inRange(b.humidity, 0, 100)) return { error: 'Humidity must be 0-100' };
  if (!inRange(b.pressure, 800, 1100)) return { error: 'Pressure must be 800-1100 hPa' };
  if (!inRange(b.windSpeed, 0, 500)) return { error: 'Invalid wind speed' };
  if (!inRange(b.uvIndex, 0, 15)) return { error: 'UV index must be 0-15' };
  return {
    location,
    input: {
      temperature: b.temperature, unit, humidity: b.humidity,
      pressure: b.pressure, windSpeed: b.windSpeed, uvIndex: b.uvIndex
    }
  };
}

// Anyone can run a prediction; it is saved to MongoDB only if signed in.
router.post('/predict', optionalAuth, async (req, res) => {
  const v = validate(req.body || {});
  if (v.error) return res.status(400).json({ error: v.error });

  try {
    const result = await runPrediction(v.input);
    let saved = null;
    if (req.userId && req.body.save !== false) {
      saved = await Prediction.create({ user: req.userId, location: v.location, input: v.input, result });
    }
    res.json({ result, saved: saved ? saved.id : null });
  } catch (err) {
    console.error('Prolog error:', err.message);
    res.status(500).json({ error: 'Prediction engine failed' });
  }
});

router.get('/predictions', requireAuth, async (req, res) => {
  const items = await Prediction.find({ user: req.userId }).sort({ createdAt: -1 }).limit(20).lean();
  res.json({ items });
});

router.delete('/predictions/:id', requireAuth, async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ error: 'Bad id' });
  await Prediction.deleteOne({ _id: req.params.id, user: req.userId });
  res.json({ ok: true });
});

module.exports = router;
