const jwt = require('jsonwebtoken');

function readUserId(req) {
  const token = req.cookies && req.cookies.token;
  if (!token) return null;
  try {
    return jwt.verify(token, process.env.JWT_SECRET).sub;
  } catch {
    return null;
  }
}

function optionalAuth(req, res, next) {
  req.userId = readUserId(req);
  next();
}

function requireAuth(req, res, next) {
  req.userId = readUserId(req);
  if (!req.userId) return res.status(401).json({ error: 'Please sign in' });
  next();
}

module.exports = { optionalAuth, requireAuth };
