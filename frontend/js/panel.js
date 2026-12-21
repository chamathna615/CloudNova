/* CloudNova — Google sign-in + "Prolog lab" (manual prediction form + saved history).
   Requires js/app.js (window.CloudNova) and Google's GSI script. Talks to /api/*. */
(function () {
  const state = { user: null };

  async function api(path, opts = {}) {
    const res = await fetch('/api' + path, {
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      ...opts
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Request failed');
    return data;
  }

  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  };
  const pretty = (s) => String(s).replace(/_/g, ' ');
  const nova = () => window.CloudNova;

  function userChanged() {
    renderAuth();
    if (nova()) nova().setUser(state.user);
  }

  /* ---------- Auth box (lives in the stations strip, see index.html) ---------- */
  const authBox = document.getElementById('auth-box');

  function renderAuth() {
    authBox.replaceChildren();
    if (state.user) {
      if (state.user.picture) {
        const img = el('img', 'w-8 h-8 rounded-full');
        img.src = state.user.picture;
        img.alt = '';
        img.referrerPolicy = 'no-referrer';
        authBox.appendChild(img);
      }
      // The name is hidden on small screens so the header never gets crowded.
      authBox.appendChild(el('span', 'hidden sm:inline font-label text-label-md text-light-on-surface', state.user.name || state.user.email));
      const out = el('button', 'px-gutter-md py-gutter-xs rounded-full font-label text-label-md bg-light-surface-container-low border border-light-outline-variant cursor-pointer', 'Sign out');
      out.type = 'button';
      out.addEventListener('click', async () => {
        try { await api('/auth/logout', { method: 'POST' }); } catch (e) { /* cookie may already be gone */ }
        if (window.google && google.accounts) google.accounts.id.disableAutoSelect();
        state.user = null;
        renderHistory([]);
        userChanged();
      });
      authBox.appendChild(out);
    } else {
      const holder = el('div');
      authBox.appendChild(holder);
      if (window.google && google.accounts) {
        google.accounts.id.renderButton(holder, { theme: 'outline', size: 'medium', shape: 'pill' });
      }
    }
  }

  async function onGoogleCredential(resp) {
    try {
      const data = await api('/auth/google', { method: 'POST', body: JSON.stringify({ credential: resp.credential }) });
      state.user = data.user;
      userChanged();
      loadHistory();
    } catch (e) {
      alert(e.message);
    }
  }

  function initGoogle(clientId, tries = 0) {
    if (!(window.google && google.accounts)) {
      if (tries < 40) setTimeout(() => initGoogle(clientId, tries + 1), 250);
      return;
    }
    google.accounts.id.initialize({ client_id: clientId, callback: onGoogleCredential });
    renderAuth();
  }

  /* ---------- Prolog lab (collapsed by default) ---------- */
  const panel = el('details', 'group bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-gutter-lg');
  panel.setAttribute('aria-label', 'Prolog lab');
  const summary = el('summary', 'cursor-pointer font-title text-title-lg text-light-on-surface', 'Prolog lab — try your own values');
  panel.appendChild(summary);

  const body = el('div', 'flex flex-col gap-gutter-md mt-gutter-md');
  panel.appendChild(body);

  const fields = [
    ['location', 'Location', 'text'],
    ['temperature', 'Temperature', 'number'],
    ['humidity', 'Humidity % (0-100)', 'number'],
    ['pressure', 'Pressure hPa (800-1100)', 'number'],
    ['windSpeed', 'Wind km/h', 'number'],
    ['uvIndex', 'UV index (0-15)', 'number']
  ];
  const inputs = {};

  body.appendChild(el('p', 'font-body text-body-md text-light-on-surface-variant', 'Runs your Prolog rules on the server with values you type. Sign in to save results.'));

  const form = el('form', 'grid grid-cols-2 md:grid-cols-4 gap-gutter-md');
  fields.forEach(([key, label, type]) => {
    const wrap = el('label', 'flex flex-col gap-gutter-xs font-label text-label-md text-light-on-surface-variant');
    wrap.appendChild(el('span', '', label));
    const input = el('input', 'rounded border border-light-outline-variant px-gutter-sm py-gutter-xs text-body-md text-light-on-surface bg-light-surface-container-lowest');
    input.type = type;
    if (type === 'number') input.step = 'any';
    input.required = true;
    inputs[key] = input;
    wrap.appendChild(input);
    form.appendChild(wrap);
  });

  const unitWrap = el('label', 'flex flex-col gap-gutter-xs font-label text-label-md text-light-on-surface-variant');
  unitWrap.appendChild(el('span', '', 'Temp unit'));
  const unit = el('select', 'rounded border border-light-outline-variant px-gutter-sm py-gutter-xs text-body-md text-light-on-surface bg-light-surface-container-lowest');
  [['c', '°C'], ['f', '°F']].forEach(([v, t]) => { const o = el('option', '', t); o.value = v; unit.appendChild(o); });
  unitWrap.appendChild(unit);
  form.appendChild(unitWrap);

  const submit = el('button', 'px-gutter-md py-gutter-sm rounded bg-light-primary text-light-on-primary font-label text-label-lg cursor-pointer self-end', 'Run prediction');
  submit.type = 'submit';
  form.appendChild(submit);
  body.appendChild(form);

  const status = el('p', 'font-label text-label-md text-light-error');
  const resultBox = el('div', 'flex flex-col gap-gutter-xs');
  body.append(status, resultBox);

  body.appendChild(el('h3', 'font-title text-title-md text-light-on-surface mt-gutter-md', 'Your saved predictions'));
  const historyBox = el('div', 'flex flex-col divide-y divide-light-outline-variant');
  body.appendChild(historyBox);

  document.querySelector('main').appendChild(panel);

  // Pre-fill the form with the city currently on the dashboard (only when the city changes).
  function prefill(cityId) {
    const c = nova() && nova().getCity(cityId);
    if (!c) return;
    inputs.location.value = c.name.split(',')[0];
    unit.value = 'f';
    inputs.temperature.value = c.tempF;
    inputs.humidity.value = parseFloat(c.humidity);
    inputs.pressure.value = parseFloat(c.pressure);
    inputs.windSpeed.value = Math.round(c.windMph * 1.609);
    inputs.uvIndex.value = parseFloat(c.uv);
  }
  document.addEventListener('cloudnova:city', (e) => prefill(e.detail));
  if (nova()) prefill(nova().getCityId());

  function showResult(r) {
    resultBox.replaceChildren();
    const rows = [
      ['Temperature', r.temperature_c + ' °C (' + pretty(r.temperature_condition) + ')'],
      ['Rain', pretty(r.rain)],
      ['Wind', pretty(r.wind)],
      ['Humidity', pretty(r.humidity)],
      ['UV', pretty(r.uv)]
    ];
    rows.forEach(([k, v]) => {
      resultBox.appendChild(el('p', 'font-mono text-mono-md text-light-on-surface', k + ': ' + v));
    });
    (r.advice || []).forEach((a) => resultBox.appendChild(el('p', 'font-body text-body-md text-light-primary', '• ' + a)));
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    status.textContent = '';
    const payload = {
      location: inputs.location.value,
      unit: unit.value,
      temperature: Number(inputs.temperature.value),
      humidity: Number(inputs.humidity.value),
      pressure: Number(inputs.pressure.value),
      windSpeed: Number(inputs.windSpeed.value),
      uvIndex: Number(inputs.uvIndex.value)
    };
    try {
      const data = await api('/predict', { method: 'POST', body: JSON.stringify(payload) });
      showResult(data.result);
      if (data.saved) loadHistory();
    } catch (err) {
      status.textContent = err.message;
    }
  });

  /* ---------- History ---------- */
  function renderHistory(items) {
    historyBox.replaceChildren();
    if (!state.user) {
      historyBox.appendChild(el('p', 'font-body text-body-md text-light-on-surface-variant py-gutter-sm', 'Sign in with Google to save and see your history.'));
      return;
    }
    if (!items.length) {
      historyBox.appendChild(el('p', 'font-body text-body-md text-light-on-surface-variant py-gutter-sm', 'No saved predictions yet.'));
      return;
    }
    items.forEach((it) => {
      const row = el('div', 'flex items-center justify-between gap-gutter-sm py-gutter-sm');
      const label = (it.location || 'Unnamed') + ' · ' + it.result.temperature_c + '°C · ' + pretty(it.result.rain) + ' · ' + new Date(it.createdAt).toLocaleString();
      row.appendChild(el('span', 'font-mono text-mono-sm text-light-on-surface', label));
      const del = el('button', 'font-label text-label-sm text-light-on-surface-variant cursor-pointer', 'Delete');
      del.type = 'button';
      del.addEventListener('click', async () => {
        try { await api('/predictions/' + it._id, { method: 'DELETE' }); } catch (e) { status.textContent = e.message; }
        loadHistory();
      });
      row.appendChild(del);
      historyBox.appendChild(row);
    });
  }

  async function loadHistory() {
    try {
      const data = await api('/predictions');
      renderHistory(data.items);
    } catch (e) {
      renderHistory([]);
    }
  }

  /* ---------- Boot ---------- */
  (async function boot() {
    renderHistory([]);
    try {
      const [{ googleClientId }, me] = await Promise.all([api('/config'), api('/auth/me')]);
      state.user = me.user;
      initGoogle(googleClientId);
      userChanged();
      if (state.user) loadHistory();
    } catch (e) {
      status.textContent = 'Backend not reachable. Start it with: cd backend && npm start';
    }
  })();
})();
