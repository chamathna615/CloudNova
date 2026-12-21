const path = require('path');
const { execFile } = require('child_process');

const ENGINE = path.join(__dirname, '..', 'prolog', 'weather_engine.pl');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Fast mode: persistent Prolog HTTP service (set PROLOG_URL in .env)
async function viaService(p) {
  const res = await fetch(process.env.PROLOG_URL.replace(/\/$/, '') + '/predict', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(p),
    signal: AbortSignal.timeout(3000)
  });
  const out = await res.json();
  if (!res.ok || out.error) {
    const e = new Error(out.error || 'Prolog service error');
    e.fromService = true; // a real answer from Prolog, not a connection problem
    throw e;
  }
  return out;
}

// The service may still be starting (e.g. docker compose up), so retry connection errors briefly.
async function viaServiceWithRetry(p) {
  let last;
  for (let i = 0; i < 4; i++) {
    try {
      return await viaService(p);
    } catch (e) {
      if (e.fromService) throw e;
      last = e;
      await sleep(750);
    }
  }
  throw last;
}

// Fallback mode: one swipl process per request, at most MAX_PROCS at a time
// (a page load asks for several cities at once). execFile (no shell) + numeric args only.
const MAX_PROCS = 2;
let running = 0;
const waiting = [];
const acquire = () => new Promise((resolve) => {
  if (running < MAX_PROCS) { running++; resolve(); } else waiting.push(resolve);
});
const release = () => {
  const next = waiting.shift();
  if (next) next(); // hand the slot straight to the next waiter
  else running--;
};

function spawnEngine(p) {
  const args = [ENGINE, String(p.temperature), p.unit, String(p.humidity), String(p.pressure), String(p.windSpeed), String(p.uvIndex)];
  return new Promise((resolve, reject) => {
    execFile(process.env.SWIPL_PATH || 'swipl', args, { timeout: 5000, windowsHide: true }, (err, stdout, stderr) => {
      if (err) return reject(new Error(stderr || err.message));
      try {
        const out = JSON.parse(stdout);
        if (out.error) return reject(new Error(out.error));
        resolve(out);
      } catch {
        reject(new Error('Unexpected output from Prolog engine'));
      }
    });
  });
}

async function viaProcess(p) {
  await acquire();
  try {
    return await spawnEngine(p);
  } finally {
    release();
  }
}

let warned = false;
async function runPrediction(p) {
  if (process.env.PROLOG_URL) {
    try {
      return await viaServiceWithRetry(p);
    } catch (e) {
      if (e.fromService) throw e;
      if (!warned) {
        console.warn('Prolog service unreachable, falling back to swipl process:', e.message);
        warned = true;
      }
    }
  }
  return viaProcess(p);
}

module.exports = { runPrediction };
