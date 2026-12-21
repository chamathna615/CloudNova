const express = require('express');
const jwt = require('jsonwebtoken');
const { OAuth2Client } = require('google-auth-library');
const User = require('../models/User');
const { optionalAuth } = require('../middleware/auth');

const router = express.Router();
const googleClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

const publicUser = (u) => ({ id: u.id, name: u.name, email: u.email, picture: u.picture });

// Frontend sends the Google ID token ("credential"); we verify it server-side.
router.post('/google', async (req, res) => {
  const { credential } = req.body || {};
  if (typeof credential !== 'string') return res.status(400).json({ error: 'Missing credential' });

  try {
    const ticket = await googleClient.verifyIdToken({
      idToken: credential,
      audience: process.env.GOOGLE_CLIENT_ID
    });
    const p = ticket.getPayload();
    if (!p.email_verified) return res.status(401).json({ error: 'Google email not verified' });

    const user = await User.findOneAndUpdate(
      { googleId: p.sub },
      { $set: { email: p.email, name: p.name, picture: p.picture, lastLoginAt: new Date() } },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    const token = jwt.sign({ sub: user.id }, process.env.JWT_SECRET, { expiresIn: '7d' });
    res.cookie('token', token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.COOKIE_SECURE === 'true',
      maxAge: 7 * 24 * 60 * 60 * 1000
    });
    res.json({ user: publicUser(user) });
  } catch (err) {
    res.status(401).json({ error: 'Google sign-in failed' });
  }
});

router.get('/me', optionalAuth, async (req, res) => {
  if (!req.userId) return res.json({ user: null });
  const user = await User.findById(req.userId);
  res.json({ user: user ? publicUser(user) : null });
});

router.post('/logout', (req, res) => {
  res.clearCookie('token');
  res.json({ ok: true });
});

module.exports = router;
