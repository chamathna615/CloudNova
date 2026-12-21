const express = require('express');
const User = require('../models/User');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

const MAX_FAVORITES = 12;
const KEY_RE = /^[a-z0-9-]{1,80}$/;

const list = async (userId) => {
  const u = await User.findById(userId).select('favorites').lean();
  return (u && u.favorites) || [];
};

function clean(b) {
  if (!b || typeof b.key !== 'string' || !KEY_RE.test(b.key)) return null;
  const name = typeof b.name === 'string' ? b.name.trim().slice(0, 60) : '';
  const { lat, lon } = b;
  if (!name || typeof lat !== 'number' || typeof lon !== 'number') return null;
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  return { key: b.key, name, lat, lon };
}

// GET /api/favorites -> the signed-in user's saved cities
router.get('/favorites', requireAuth, async (req, res) => {
  res.json({ items: await list(req.userId) });
});

// POST /api/favorites { key, name, lat, lon } (adding an existing key is a no-op)
router.post('/favorites', requireAuth, async (req, res) => {
  const fav = clean(req.body);
  if (!fav) return res.status(400).json({ error: 'Invalid city' });

  // Atomic: only push when the key is new and the list is not full.
  await User.updateOne(
    { _id: req.userId, 'favorites.key': { $ne: fav.key }, [`favorites.${MAX_FAVORITES - 1}`]: { $exists: false } },
    { $push: { favorites: fav } }
  );
  const items = await list(req.userId);
  if (!items.some((i) => i.key === fav.key)) {
    return res.status(409).json({ error: `You can save up to ${MAX_FAVORITES} cities` });
  }
  res.json({ items });
});

// DELETE /api/favorites/:key
router.delete('/favorites/:key', requireAuth, async (req, res) => {
  if (!KEY_RE.test(req.params.key)) return res.status(400).json({ error: 'Bad key' });
  await User.updateOne({ _id: req.userId }, { $pull: { favorites: { key: req.params.key } } });
  res.json({ items: await list(req.userId) });
});

module.exports = router;
module.exports.clean = clean; // exported for tests
