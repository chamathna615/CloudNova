require('dotenv').config();
require('express-async-errors'); // a rejected promise in a route becomes a JSON 500 instead of crashing the process
const path = require('path');
const express = require('express');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const rateLimit = require('express-rate-limit');
const mongoose = require('mongoose');

for (const key of ['MONGODB_URI', 'GOOGLE_CLIENT_ID', 'JWT_SECRET']) {
  if (!process.env[key]) {
    console.error(`Missing ${key} in backend/.env`);
    process.exit(1);
  }
}

const app = express();

// Behind a reverse proxy / load balancer set TRUST_PROXY=1 (number of proxies) so that the
// rate limiter sees each visitor's real IP instead of the proxy's.
if (process.env.TRUST_PROXY) {
  const n = Number(process.env.TRUST_PROXY);
  app.set('trust proxy', Number.isInteger(n) ? n : process.env.TRUST_PROXY);
}

// CSP is off because the frontend loads Tailwind CDN (dev fallback) + Google scripts.
// COOP must allow popups or the Google sign-in popup breaks.
app.use(helmet({
  contentSecurityPolicy: false,
  crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' }
}));
app.use(express.json({ limit: '10kb' }));
app.use(cookieParser());
app.use('/api', rateLimit({ windowMs: 60 * 1000, max: 60 }));

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', db: mongoose.connection.readyState === 1 });
});
app.get('/api/config', (req, res) => {
  res.json({ googleClientId: process.env.GOOGLE_CLIENT_ID });
});
app.use('/api/auth', require('./routes/auth'));
app.use('/api', require('./routes/predict'));
app.use('/api', require('./routes/weather'));
app.use('/api', require('./routes/favorites'));
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

// Serve only the public parts of the frontend (not package.json, node_modules, src/, configs).
const FRONTEND = path.join(__dirname, '..', 'frontend');
app.use('/css', express.static(path.join(FRONTEND, 'css')));
app.use('/js', express.static(path.join(FRONTEND, 'js')));
app.get('/favicon.ico', (req, res) => res.status(204).end());
app.get('/', (req, res) => res.sendFile(path.join(FRONTEND, 'index.html')));

// Always answer API errors as JSON (bad JSON body, DB failure, ...).
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  const status = err.status || err.statusCode || 500;
  if (status >= 500) console.error(err);
  res.status(status).json({ error: status >= 500 ? 'Server error' : 'Bad request' });
});

mongoose
  .connect(process.env.MONGODB_URI)
  .then(() => {
    const port = process.env.PORT || 3000;
    app.listen(port, () => console.log(`CloudNova running at http://localhost:${port}`));
  })
  .catch((err) => {
    console.error('MongoDB connection failed:', err.message);
    process.exit(1);
  });
