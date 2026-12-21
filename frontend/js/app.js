/* CloudNova — dashboard logic.
   Live data only (GET /api/weather). Saved cities use /api/favorites when signed in,
   otherwise localStorage. js/panel.js calls CloudNova.setUser() when the sign-in state changes. */
(function () {
  const DEFAULT_STATIONS = [
    { id: 'colombo', name: 'Colombo', q: 'Colombo' },
    { id: 'kandy', name: 'Kandy', q: 'Kandy' },
    { id: 'galle', name: 'Galle', q: 'Galle' },
    { id: 'jaffna', name: 'Jaffna', q: 'Jaffna' }
  ];
  const REFRESH_MS = 10 * 60 * 1000; // matches the backend cache lifetime
  const MAX_EXTRA = 6;
  const LS_UNIT = 'cloudnova.unit';
  const LS_FAVS = 'cloudnova.favorites';

  const $ = (id) => document.getElementById(id);
  const pretty = (s) => String(s).replace(/_/g, ' ');

  /* ---------- Safe localStorage ---------- */
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) {
      try { localStorage.setItem(k, v); } catch (e) { /* private mode: ignore */ }
    }
  };
  function readLocalFavs() {
    try {
      const v = JSON.parse(store.get(LS_FAVS) || '[]');
      return Array.isArray(v) ? v.filter((f) => f && f.key && f.name && isFinite(f.lat) && isFinite(f.lon)) : [];
    } catch (e) { return []; }
  }

  /* ---------- State ---------- */
  const state = {
    unit: store.get(LS_UNIT) === 'C' ? 'C' : 'F',
    cityId: DEFAULT_STATIONS[0].id,
    hourlyMetric: 'temp',
    selectedHourIdx: 0,
    expandedDayIdx: 0,
    favorites: readLocalFavs(), // [{ key, name, lat, lon }]
    extra: [],                  // searched but not saved: [{ id, name, fullName, lat, lon }]
    user: null,
    status: null                // { kind: 'loading'|'error'|'warn', text, retry }
  };
  const data = {};              // station id -> city object from the API
  const realKey = {};           // default station id -> the API's own key for that city
  let lastRefresh = 0;
  let busy = false;

  /* ---------- Formatting helpers ---------- */
  function fmtTemp(f) {
    if (state.unit === 'F') return Math.round(f) + '°';
    return Math.round(((f - 32) * 5) / 9) + '°';
  }
  function fmtSpeed(mph) {
    if (state.unit === 'F') return Math.round(mph) + ' mph';
    return Math.round(mph * 1.609) + ' km/h';
  }
  function fmtVis(mi) {
    if (state.unit === 'F') return mi + ' mi';
    return Math.round(mi * 1.609) + ' km';
  }

  /* ---------- API ---------- */
  async function api(path, method, body) {
    const res = await fetch('/api' + path, {
      method: method || 'GET',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined
    });
    const out = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(out.error || 'Request failed');
    return out;
  }

  async function fetchWeather(params) {
    try {
      return (await api('/weather?' + new URLSearchParams(params))).city;
    } catch (e) {
      if (e instanceof TypeError) throw new Error('Could not reach the server. Is the backend running?');
      throw e;
    }
  }

  /* ---------- Stations ---------- */
  function stations() {
    const list = DEFAULT_STATIONS.map((s) => ({ ...s, fav: false, isDefault: true }));
    const seen = new Set(list.map((s) => s.id));
    state.favorites.forEach((f) => {
      if (seen.has(f.key)) return;
      seen.add(f.key);
      list.push({ id: f.key, name: f.name.split(',')[0], fullName: f.name, lat: f.lat, lon: f.lon, fav: true });
    });
    state.extra.forEach((e) => {
      if (seen.has(e.id)) return;
      seen.add(e.id);
      list.push({ ...e, fav: false });
    });
    return list;
  }

  const stationParams = (s) => (s.q ? { q: s.q } : { lat: s.lat, lon: s.lon, name: s.fullName || s.name });
  const currentStation = () => stations().find((s) => s.id === state.cityId);

  // Which station does an API result belong to? (A searched "San Francisco" is the default one.)
  function resolveId(city) {
    const d = DEFAULT_STATIONS.find((s) => realKey[s.id] === city.key);
    return d ? d.id : city.key;
  }

  async function loadStation(s) {
    try {
      const city = await fetchWeather(stationParams(s));
      const first = !data[s.id];
      data[s.id] = city;
      if (s.isDefault) realKey[s.id] = city.key;
      renderAll();
      if (first && s.id === state.cityId) announceCity();
      return { ok: true };
    } catch (e) {
      return { ok: false, message: e.message };
    }
  }

  function loadMissing() {
    stations().filter((s) => !data[s.id]).forEach((s) => loadStation(s));
  }

  async function refreshAll(quiet) {
    let list = stations();
    let cur = list.find((s) => s.id === state.cityId);
    if (!cur) { cur = list[0]; state.cityId = cur.id; }
    if (!quiet && !data[cur.id]) setStatus('loading', 'Loading live weather…');

    const first = await loadStation(cur);
    if (first.ok) {
      setStatus(null);
      lastRefresh = Date.now();
    } else if (!data[cur.id]) {
      setStatus('error', first.message, () => refreshAll());
    } else {
      setStatus('warn', 'Could not refresh — showing the last loaded data (' + first.message + ')', () => refreshAll());
    }
    await Promise.all(list.filter((s) => s.id !== cur.id).map(loadStation));
  }

  /* ---------- Status banner ---------- */
  function setStatus(kind, text, retry) {
    state.status = kind ? { kind, text, retry } : null;
    renderStatus();
  }

  function renderStatus() {
    const box = $('status-banner');
    const st = state.status;
    $('dashboard').setAttribute('data-loading', String(!!(st && st.kind === 'loading') || !data[state.cityId]));
    if (!st) { box.hidden = true; box.replaceChildren(); return; }

    const styles = {
      loading: 'bg-light-surface-container-low text-light-on-surface border-light-outline-variant',
      error: 'bg-light-error-container text-light-on-error-container border-light-error',
      warn: 'bg-light-surface-container text-light-on-surface border-light-outline-variant'
    };
    const icons = { loading: 'progress_activity', error: 'error', warn: 'warning' };
    box.className = 'flex flex-wrap items-center gap-gutter-sm px-gutter-md py-gutter-sm rounded-md border ' + styles[st.kind];

    const icon = document.createElement('span');
    icon.className = st.kind === 'loading' ? 'material-symbols-outlined animate-spin' : 'material-symbols-outlined';
    icon.setAttribute('aria-hidden', 'true');
    icon.textContent = icons[st.kind];
    const msg = document.createElement('span');
    msg.className = 'font-label text-label-lg flex-1';
    msg.textContent = st.text;
    box.replaceChildren(icon, msg);

    if (st.retry) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'px-gutter-md py-gutter-xs rounded-full font-label text-label-md bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface cursor-pointer';
      btn.textContent = 'Retry';
      btn.addEventListener('click', st.retry);
      box.appendChild(btn);
    }
    box.hidden = false;
  }

  /* ---------- Renderers ---------- */
  function renderCityPills() {
    const wrap = $('city-pills');
    wrap.replaceChildren();
    stations().forEach((s) => {
      const c = data[s.id];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.setAttribute('data-city', s.id);
      btn.textContent = (s.fav ? '★ ' : '') + s.name + ' · ' + (c ? fmtTemp(c.tempF) : '—');
      btn.className = s.id === state.cityId
        ? 'city-pill px-gutter-md py-gutter-xs rounded-full font-label text-label-md bg-light-primary text-light-on-primary transition-colors duration-state-change cursor-pointer'
        : 'city-pill px-gutter-md py-gutter-xs rounded-full font-label text-label-md bg-light-surface-container-low text-light-on-surface-variant hover:bg-light-surface-container border border-light-outline-variant transition-colors duration-state-change cursor-pointer';
      btn.addEventListener('click', () => selectCity(s.id));
      wrap.appendChild(btn);
    });
  }

  function renderFavButton() {
    const btn = $('fav-btn');
    const s = currentStation();
    const c = data[state.cityId];
    // Default stations are always shown, and "My location" moves with you, so neither can be starred.
    if (!s || !c || s.isDefault || s.id === 'my-location') { btn.hidden = true; return; }
    btn.hidden = false;
    btn.setAttribute('aria-pressed', String(s.fav));
    const label = s.fav ? 'Remove from saved cities' : 'Save this city';
    btn.setAttribute('aria-label', label);
    btn.title = label;
    const icon = $('fav-icon');
    icon.style.fontVariationSettings = s.fav ? "'FILL' 1" : "'FILL' 0";
    icon.classList.toggle('text-accent', s.fav);
  }

  function renderHeroAndMetrics() {
    const c = data[state.cityId];
    const set = (id, text) => { $(id).textContent = text; };

    if (!c) {
      const s = currentStation();
      set('hero-city', s ? s.name : 'Loading…');
      set('hero-meta', '—');
      $('hero-aqi-badge').querySelector('span').textContent = 'AQI —';
      set('hero-outdoor-tag', '—');
      set('hero-icon', 'cloud');
      set('hero-temp', '—');
      set('hero-condition', '—');
      set('hero-summary', state.status && state.status.kind === 'error' ? 'Live weather is not available right now.' : 'Fetching live conditions…');
      ['hero-feels', 'hero-hilo', 'hero-daylight', 'metric-uv', 'metric-uv-note', 'metric-wind', 'metric-wind-note',
        'metric-vis', 'metric-vis-note', 'metric-pressure', 'metric-humidity-note'].forEach((id) => set(id, '—'));
    } else {
      set('hero-city', c.name);
      set('hero-meta', c.coords);
      $('hero-aqi-badge').querySelector('span').textContent = c.aqi;
      set('hero-outdoor-tag', c.outdoorTag);
      set('hero-icon', c.icon);
      set('hero-temp', fmtTemp(c.tempF));
      set('hero-condition', c.condition);
      set('hero-summary', c.summary);
      set('hero-feels', fmtTemp(c.feelsF));
      set('hero-hilo', fmtTemp(c.highF) + ' / ' + fmtTemp(c.lowF));
      set('hero-daylight', c.daylight);

      set('metric-uv', c.uv);
      set('metric-uv-note', c.uvNote);
      set('metric-wind', fmtSpeed(c.windMph));
      set('metric-wind-note', c.windDir + ' · Gusts ' + fmtSpeed(c.gustMph));
      set('metric-vis', fmtVis(c.visMi));
      set('metric-vis-note', c.visNote);
      set('metric-pressure', c.pressure);
      set('metric-humidity-note', 'Humidity ' + c.humidity);
    }

    document.querySelectorAll('.unit-label').forEach((el) => {
      el.textContent = state.unit === 'F' ? '°F / mph' : '°C / km/h';
    });
  }

  function renderHourly() {
    const c = data[state.cityId];
    const svg = $('hourly-svg');
    const colsEl = $('hourly-columns');
    if (!c) {
      $('hourly-selected-readout').textContent = '—';
      svg.replaceChildren();
      colsEl.replaceChildren();
      return;
    }
    const hours = c.hourly;
    if (state.selectedHourIdx >= hours.length) state.selectedHourIdx = 0;
    const active = hours[state.selectedHourIdx] || hours[0];

    $('hourly-selected-readout').textContent =
      active.label + ' · ' + fmtTemp(active.tempF) + ' · ' + active.precip + '% rain · ' + fmtSpeed(active.wind) + ' ' + c.windDir;

    const values = hours.map((h) => {
      if (state.hourlyMetric === 'temp') return state.unit === 'F' ? h.tempF : Math.round(((h.tempF - 32) * 5) / 9);
      if (state.hourlyMetric === 'precip') return h.precip;
      return state.unit === 'F' ? h.wind : Math.round(h.wind * 1.609);
    });

    const minVal = Math.min(...values);
    const maxVal = Math.max(...values);
    const range = Math.max(1, maxVal - minVal);
    const colWidth = 600 / hours.length;
    const points = values.map((v, idx) => {
      const x = idx * colWidth + colWidth / 2;
      const norm = (v - minVal) / range;
      return { x, y: 84 - norm * 56, v };
    });

    let svgContent = '';
    if (state.hourlyMetric === 'temp') {
      const pathD = points.map((p, i) => (i === 0 ? `M${p.x},${p.y}` : `L${p.x},${p.y}`)).join(' ');
      const areaD = `${pathD} L${points[points.length - 1].x},100 L${points[0].x},100 Z`;
      svgContent += `<path d="${areaD}" fill="#1E40AF" fill-opacity="0.10" />`;
      svgContent += `<path d="${pathD}" fill="none" stroke="#00288E" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" />`;
    } else {
      const barColor = state.hourlyMetric === 'precip' ? '#1E40AF' : '#D97706';
      points.forEach((p, idx) => {
        const barH = Math.max(8, 96 - p.y);
        const isSel = idx === state.selectedHourIdx;
        svgContent += `<rect x="${p.x - 12}" y="${96 - barH}" width="24" height="${barH}" rx="6" fill="${barColor}" fill-opacity="${isSel ? 0.95 : 0.35}" />`;
      });
    }
    points.forEach((p, idx) => {
      const isSel = idx === state.selectedHourIdx;
      const unitSuffix = state.hourlyMetric === 'temp' ? '°' : state.hourlyMetric === 'precip' ? '%' : '';
      svgContent += `<circle cx="${p.x}" cy="${p.y}" r="${isSel ? 5 : 3.5}" fill="${isSel ? '#D97706' : '#00288E'}" stroke="#FFFFFF" stroke-width="2" />`;
      svgContent += `<text x="${p.x}" y="${p.y - 10}" text-anchor="middle" font-family="Red Hat Mono, monospace" font-size="11" font-weight="600" fill="${isSel ? '#00288E' : '#444653'}">${p.v}${unitSuffix}</text>`;
    });
    svg.innerHTML = svgContent;

    colsEl.innerHTML = hours
      .map((h, idx) => {
        const isSel = idx === state.selectedHourIdx;
        return `
          <button type="button" data-hour-idx="${idx}"
            class="hour-col flex flex-col items-center gap-gutter-xs p-gutter-xs rounded transition-colors duration-state-change cursor-pointer ${
              isSel ? 'bg-light-surface-container-lowest border border-light-primary' : 'hover:bg-light-surface-container border border-transparent'
            }">
            <span class="material-symbols-outlined text-title-md ${h.icon === 'wb_sunny' ? 'text-accent' : 'text-light-primary'}" aria-hidden="true">${h.icon}</span>
            <span class="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">${h.label}</span>
          </button>`;
      })
      .join('');

    colsEl.querySelectorAll('.hour-col').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.selectedHourIdx = Number(btn.getAttribute('data-hour-idx'));
        renderHourly();
      });
    });
  }

  function renderTenDay() {
    const c = data[state.cityId];
    const listEl = $('tenday-list');
    if (!c) { listEl.replaceChildren(); return; }
    if (state.expandedDayIdx >= c.tenDay.length) state.expandedDayIdx = 0;

    const allTemps = c.tenDay.flatMap((d) => [d.lowF, d.highF]);
    const minAll = Math.min(...allTemps);
    const span = Math.max(1, Math.max(...allTemps) - minAll);

    listEl.innerHTML = c.tenDay
      .map((d, idx) => {
        const isExpanded = idx === state.expandedDayIdx;
        const leftPct = ((d.lowF - minAll) / span) * 100;
        const widthPct = Math.max(12, ((d.highF - d.lowF) / span) * 100);
        return `
          <div class="py-gutter-sm">
            <button type="button" data-day-idx="${idx}" aria-expanded="${isExpanded}"
              class="day-row w-full flex items-center justify-between gap-gutter-sm text-left py-gutter-xs px-gutter-xs rounded hover:bg-light-surface-container-low transition-colors duration-state-change cursor-pointer">
              <span class="font-label text-label-lg text-light-on-surface w-12">${d.day}</span>
              <span class="flex items-center gap-gutter-xs w-16">
                <span class="material-symbols-outlined text-title-md ${d.icon === 'wb_sunny' ? 'text-accent' : 'text-light-primary'}" aria-hidden="true">${d.icon}</span>
                <span class="font-mono text-mono-sm text-light-primary tabular-nums">${d.precip > 10 ? d.precip + '%' : ''}</span>
              </span>
              <div class="flex-1 flex items-center gap-gutter-sm">
                <span class="font-mono text-mono-sm text-light-on-surface-variant tabular-nums w-8 text-right">${fmtTemp(d.lowF)}</span>
                <div class="flex-1 h-2 bg-light-surface-container rounded-full relative overflow-hidden">
                  <div class="absolute top-0 bottom-0 rounded-full bg-light-primary" style="left: ${leftPct}%; width: ${widthPct}%;"></div>
                </div>
                <span class="font-mono text-mono-sm text-light-on-surface tabular-nums w-8">${fmtTemp(d.highF)}</span>
              </div>
            </button>
            <div ${isExpanded ? '' : 'hidden'} class="mt-gutter-xs mx-gutter-xs p-gutter-sm rounded bg-light-surface-container-low">
              <p class="font-body text-body-md text-light-on-surface-variant">${d.detail}</p>
            </div>
          </div>`;
      })
      .join('');

    listEl.querySelectorAll('.day-row').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.getAttribute('data-day-idx'));
        state.expandedDayIdx = state.expandedDayIdx === idx ? -1 : idx;
        renderTenDay();
      });
    });
  }

  // The Prolog rule engine's result for the current conditions (c.prolog, from the backend).
  function renderAdvice() {
    const c = data[state.cityId];
    const chips = $('advice-chips');
    const list = $('advice-list');
    chips.replaceChildren();
    list.replaceChildren();

    const addLine = (text) => {
      const li = document.createElement('li');
      li.textContent = text;
      list.appendChild(li);
    };

    if (!c) { addLine('Waiting for live data…'); return; }
    const p = c.prolog;
    if (!p) { addLine('Advice is not available right now (the Prolog engine did not respond).'); return; }

    [
      ['Temperature', p.temperature_condition],
      ['Rain', p.rain],
      ['Wind', p.wind],
      ['Humidity', p.humidity],
      ['UV', p.uv]
    ].forEach(([label, value]) => {
      const chip = document.createElement('div');
      chip.className = 'bg-light-surface-container-low rounded-md px-gutter-sm py-gutter-sm flex flex-col gap-gutter-xs';
      const k = document.createElement('span');
      k.className = 'font-label text-label-sm text-light-on-surface-variant';
      k.textContent = label;
      const v = document.createElement('span');
      v.className = 'font-mono text-mono-md text-light-on-surface capitalize';
      v.textContent = value == null ? '—' : pretty(value);
      chip.append(k, v);
      chips.appendChild(chip);
    });

    const advice = p.advice || [];
    if (!advice.length) addLine('No special precautions needed right now.');
    advice.forEach(addLine);
  }

  function renderAll() {
    renderCityPills();
    renderFavButton();
    renderHeroAndMetrics();
    renderHourly();
    renderTenDay();
    renderAdvice();
    renderStatus();
  }

  /* ---------- Selecting / searching ---------- */
  function announceCity() {
    document.dispatchEvent(new CustomEvent('cloudnova:city', { detail: state.cityId }));
  }

  function selectCity(id) {
    state.cityId = id;
    state.selectedHourIdx = 0;
    state.expandedDayIdx = 0;
    renderAll();
    announceCity();
    if (!data[id]) {
      const s = currentStation();
      if (s) loadStation(s).then((r) => {
        if (!r.ok) setStatus('error', r.message, () => selectCity(id));
        else setStatus(null);
      });
    }
  }

  // Add a freshly fetched city to the strip (unless it is a default/saved one) and show it.
  function adopt(city) {
    const id = resolveId(city);
    data[id] = city;
    const known = DEFAULT_STATIONS.some((s) => s.id === id) || state.favorites.some((f) => f.key === id);
    if (!known) {
      const entry = { id, name: city.name.split(',')[0], fullName: city.name, lat: city.lat, lon: city.lon };
      const at = state.extra.findIndex((e) => e.id === id);
      if (at >= 0) state.extra[at] = entry;
      else {
        state.extra.push(entry);
        if (state.extra.length > MAX_EXTRA) state.extra.shift();
      }
    }
    selectCity(id);
  }

  function setBusy(on) {
    busy = on;
    ['city-search-input', 'search-submit', 'geo-btn'].forEach((id) => { $(id).disabled = on; });
  }

  async function lookup(getCity, label) {
    if (busy) return;
    setBusy(true);
    setStatus('loading', 'Searching for ' + label + '…');
    try {
      adopt(await getCity());
      setStatus(null);
      $('city-search-input').value = '';
    } catch (err) {
      setStatus('error', err.message);
    } finally {
      setBusy(false);
    }
  }

  $('city-search-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const q = $('city-search-input').value.trim();
    if (q) lookup(() => fetchWeather({ q }), '“' + q + '”');
  });

  $('geo-btn').addEventListener('click', () => {
    if (busy) return;
    if (!navigator.geolocation) { setStatus('error', 'Your browser does not support location.'); return; }
    setBusy(true);
    setStatus('loading', 'Finding your location…');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setBusy(false);
        lookup(
          () => fetchWeather({ lat: pos.coords.latitude.toFixed(4), lon: pos.coords.longitude.toFixed(4), name: 'My location' }),
          'your location'
        );
      },
      (err) => {
        setBusy(false);
        setStatus('error', err.code === 1 ? 'Location permission was denied.' : 'Could not get your location.');
      },
      { timeout: 10000, maximumAge: 300000 }
    );
  });

  /* ---------- Saved cities ---------- */
  async function toggleFavorite() {
    const s = currentStation();
    const c = data[state.cityId];
    if (!s || !c || s.isDefault) return;

    if (s.fav) {
      state.favorites = state.favorites.filter((f) => f.key !== s.id);
      // Keep it in the strip until the page reloads (as an unsaved city) so it does not vanish under the cursor.
      state.extra.push({ id: s.id, name: s.name, fullName: s.fullName, lat: s.lat, lon: s.lon });
      if (state.user) {
        try { await api('/favorites/' + encodeURIComponent(s.id), 'DELETE'); }
        catch (e) { setStatus('warn', 'Could not remove it from your account: ' + e.message); }
      } else {
        store.set(LS_FAVS, JSON.stringify(state.favorites));
      }
    } else {
      const fav = { key: s.id, name: c.name, lat: c.lat, lon: c.lon };
      if (state.user) {
        try {
          state.favorites = (await api('/favorites', 'POST', fav)).items;
        } catch (e) { setStatus('warn', 'Could not save it: ' + e.message); return; }
      } else {
        state.favorites.push(fav);
        store.set(LS_FAVS, JSON.stringify(state.favorites));
      }
      state.extra = state.extra.filter((e) => e.id !== s.id);
    }
    renderAll();
  }
  $('fav-btn').addEventListener('click', toggleFavorite);

  // Called by js/panel.js whenever the signed-in user changes (null = signed out).
  // Signed in: favourites live on the server (local ones are uploaded once, then cleared).
  // Signed out: they live in localStorage.
  async function setUser(user) {
    state.user = user;
    if (user) {
      try {
        const local = readLocalFavs();
        let items = (await api('/favorites')).items;
        for (const f of local) {
          if (items.some((i) => i.key === f.key)) continue;
          try { items = (await api('/favorites', 'POST', f)).items; } catch (e) { /* list full or invalid: skip */ }
        }
        if (local.length) store.set(LS_FAVS, '[]');
        state.favorites = items;
      } catch (e) {
        setStatus('warn', 'Could not load your saved cities: ' + e.message);
      }
    } else {
      state.favorites = readLocalFavs();
    }
    renderAll();
    loadMissing();
  }

  /* ---------- Units ---------- */
  function toggleUnit() {
    state.unit = state.unit === 'F' ? 'C' : 'F';
    store.set(LS_UNIT, state.unit);
    renderAll();
  }
  $('unit-toggle-btn').addEventListener('click', toggleUnit);
  $('unit-toggle-mobile').addEventListener('click', toggleUnit);

  /* ---------- Hourly metric tabs ---------- */
  document.querySelectorAll('.hourly-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      state.hourlyMetric = tab.getAttribute('data-metric');
      document.querySelectorAll('.hourly-tab').forEach((t) => {
        const active = t === tab;
        t.setAttribute('aria-selected', String(active));
        t.setAttribute('tabindex', active ? '0' : '-1');
        t.className = active
          ? 'hourly-tab px-gutter-md py-gutter-xs rounded-full bg-light-primary text-light-on-primary transition-colors duration-state-change ease-state-change cursor-pointer'
          : 'hourly-tab px-gutter-md py-gutter-xs rounded-full text-light-on-surface-variant hover:text-light-on-surface hover:bg-light-surface-container transition-colors duration-state-change ease-state-change cursor-pointer';
      });
      renderHourly();
    });
  });

  /* ---------- Auto refresh (every 10 minutes while the tab is visible) ---------- */
  setInterval(() => { if (!document.hidden) refreshAll(true); }, REFRESH_MS);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && lastRefresh && Date.now() - lastRefresh > REFRESH_MS) refreshAll(true);
  });

  /* ---------- Public hooks for js/panel.js ---------- */
  window.CloudNova = {
    setUser,
    getCity: (id) => data[id],
    getCityId: () => state.cityId
  };

  renderAll();
  refreshAll();
})();
