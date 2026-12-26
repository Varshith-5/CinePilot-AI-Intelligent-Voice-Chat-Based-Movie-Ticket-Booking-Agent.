/**
 * Interactive Demo Cinema Sandbox.
 * Supports:
 *  - Location / City selection (SELECT_LOCATION) with realistic local theatres per city
 *  - Language & Screen Format selection (SELECT_FORMAT: 2D, 3D, IMAX 2D, IMAX 3D, 4DX, DOLBY ATMOS)
 *  - Format-adjusted pricing per showtime
 *  - Exact same scoreAndSelectSeats() engine & CP_CS_EXECUTE_STEP contract as live sites
 */
import { CITY_PRESETS, findCityPreset, matchScreenFormat } from '../shared/constants.js';
import { scoreAndSelectSeats } from '../shared/seat-scorer.js';

const FORMAT_SURCHARGE = {
  '2D': 0,
  'DOLBY ATMOS': 30,
  '3D': 60,
  'IMAX 2D': 170,
  'IMAX 3D': 220,
  '4DX': 250
};

const MOVIES = [
  {
    id: 'king',
    title: 'King',
    cast: 'Shah Rukh Khan, Suhana Khan',
    languages: ['Hindi', 'Tamil', 'Telugu'],
    formats: ['2D', '3D', 'IMAX 2D', '4DX', 'DOLBY ATMOS'],
    rating: '9.4/10',
    gradient: 'linear-gradient(150deg, #b45309, #1f2937)'
  },
  {
    id: 'war2',
    title: 'War 2',
    cast: 'Hrithik Roshan, Jr NTR',
    languages: ['Hindi', 'Telugu', 'Tamil'],
    formats: ['2D', '3D', 'IMAX 2D', 'IMAX 3D', '4DX'],
    rating: '8.9/10',
    gradient: 'linear-gradient(150deg, #1d4ed8, #0f172a)'
  },
  {
    id: 'pushpa2',
    title: 'Pushpa 2: The Rule',
    cast: 'Allu Arjun, Rashmika',
    languages: ['Hindi', 'Telugu', 'Tamil', 'Kannada', 'Malayalam'],
    formats: ['2D', '3D', 'DOLBY ATMOS', '4DX'],
    rating: '9.1/10',
    gradient: 'linear-gradient(150deg, #be123c, #18181b)'
  },
  {
    id: 'interstellar',
    title: 'Interstellar',
    cast: 'Matthew McConaughey',
    languages: ['English', 'Hindi'],
    formats: ['IMAX 2D', '2D', 'DOLBY ATMOS'],
    rating: '9.7/10',
    gradient: 'linear-gradient(150deg, #334155, #090d16)'
  }
];

function buildTheatresForCity(cityName) {
  const short = cityName || 'Mumbai';
  const templates = {
    Mumbai: ['Phoenix Palladium', 'Inorbit Malad', 'Andheri West', 'Lower Parel', 'South Bay'],
    Bengaluru: ['Koramangala Nexus', 'Indiranagar', 'Orion Mall', 'Whitefield', 'Jayanagar'],
    'Delhi-NCR': ['Select Citywalk Saket', 'Connaught Place', 'DLF Promenade', 'Dwarka Sector 14', 'Rohini'],
    Hyderabad: ['Gachibowli AMB', 'Banjara Hills', 'Jubilee Hills', 'Kukatpally', 'Secunderabad'],
    Chennai: ['Anna Nagar', 'Velachery Phoenix', 'T Nagar', 'Adyar', 'OMR Marina'],
    Pune: ['Viman Nagar Phoenix', 'Kothrud', 'Wakad', 'Baner', 'Hadapsar']
  };
  const areas = templates[short] || ['Central Mall', 'City Square', 'Metro Plaza', 'Ring Road', 'South Extension'];

  return [
    {
      id: 'pvr-luxe',
      name: `PVR IMAX — ${areas[0]}`,
      distanceKm: 2.1,
      basePrices: { recliner: 520, prime: 290, executive: 250, classic: 180 },
      shows: [
        { time: '11:15 AM', format: '2D', languageIndex: 0, soldOut: true },
        { time: '02:45 PM', format: 'DOLBY ATMOS', languageIndex: 0 },
        { time: '06:30 PM', format: 'IMAX 2D', languageIndex: 0 },
        { time: '09:45 PM', format: 'IMAX 3D', languageIndex: 0 }
      ]
    },
    {
      id: 'inox-megaplex',
      name: `INOX Megaplex — ${areas[1]}`,
      distanceKm: 3.8,
      basePrices: { recliner: 480, prime: 280, executive: 240, classic: 170 },
      shows: [
        { time: '10:30 AM', format: '2D', languageIndex: 0 },
        { time: '01:50 PM', format: '3D', languageIndex: 0 },
        { time: '05:45 PM', format: '4DX', languageIndex: 0 },
        { time: '09:15 PM', format: '2D', languageIndex: 1 }
      ]
    },
    {
      id: 'cinepolis-west',
      name: `Cinepolis — ${areas[2]}`,
      distanceKm: 4.6,
      basePrices: { recliner: 460, prime: 295, executive: 230, classic: 165 },
      shows: [
        { time: '12:00 PM', format: '2D', languageIndex: 0 },
        { time: '03:30 PM', format: '3D', languageIndex: 0 },
        { time: '07:10 PM', format: 'DOLBY ATMOS', languageIndex: 0 },
        { time: '10:20 PM', format: '3D', languageIndex: 1 }
      ]
    },
    {
      id: 'miraj-downtown',
      name: `Miraj Cinemas — ${areas[3]}`,
      distanceKm: 7.4,
      basePrices: { recliner: 360, prime: 220, executive: 180, classic: 140 },
      shows: [
        { time: '01:00 PM', format: '2D', languageIndex: 0 },
        { time: '04:30 PM', format: '3D', languageIndex: 0 },
        { time: '08:00 PM', format: '2D', languageIndex: 0 }
      ]
    },
    {
      id: 'sterling-bay',
      name: `Sterling Luxe — ${areas[4]}`,
      distanceKm: 9.2,
      basePrices: { recliner: 600, prime: 380, executive: 310, classic: 220 },
      shows: [
        { time: '03:00 PM', format: 'IMAX 2D', languageIndex: 0 },
        { time: '07:00 PM', format: '4DX', languageIndex: 0 },
        { time: '10:15 PM', format: 'IMAX 3D', languageIndex: 0 }
      ]
    }
  ];
}

let state = {
  view: 'movies',
  city: 'Mumbai',
  theatres: buildTheatresForCity('Mumbai'),
  movie: MOVIES[0],
  formatFilter: 'ANY',
  langFilter: 'ANY',
  theatre: null,
  showTime: '06:30 PM',
  showFormat: '2D',
  showLanguage: 'Hindi',
  seatMap: null,
  selectedIds: new Set(),
  agentPickedIds: new Set()
};

const els = {
  search: document.getElementById('movieSearchInput'),
  citySelect: document.getElementById('demoCitySelect'),
  catalogCityLabel: document.getElementById('catalogCityLabel'),
  viewMovies: document.getElementById('viewMovies'),
  viewTheatres: document.getElementById('viewTheatres'),
  viewSeats: document.getElementById('viewSeats'),
  viewCheckout: document.getElementById('viewCheckout'),
  movieGrid: document.getElementById('movieGrid'),
  demoFormatChips: document.getElementById('demoFormatChips'),
  demoLangChips: document.getElementById('demoLangChips'),
  theatreList: document.getElementById('theatreList'),
  selectedMovieTitle: document.getElementById('selectedMovieTitle'),
  selectedMovieMeta: document.getElementById('selectedMovieMeta'),
  seatHeaderTitle: document.getElementById('seatHeaderTitle'),
  seatHeaderMeta: document.getElementById('seatHeaderMeta'),
  seatMapContainer: document.getElementById('seatMapContainer'),
  seatSelectionSummary: document.getElementById('seatSelectionSummary'),
  btnProceedCheckout: document.getElementById('btnProceedCheckout'),
  summaryDetails: document.getElementById('summaryDetails'),
  demoConfirmMsg: document.getElementById('demoConfirmMsg'),
  hud: document.getElementById('agentHud')
};

function showHud(text) {
  els.hud.textContent = `CinePilot: ${text}`;
  els.hud.classList.remove('hidden');
}

function clearHud() {
  els.hud.classList.add('hidden');
  state.agentPickedIds.clear();
  if (state.view === 'seats') renderSeatMap();
}

function showView(viewName) {
  state.view = viewName;
  els.viewMovies.classList.toggle('hidden', viewName !== 'movies');
  els.viewTheatres.classList.toggle('hidden', viewName !== 'theatres');
  els.viewSeats.classList.toggle('hidden', viewName !== 'seats');
  els.viewCheckout.classList.toggle('hidden', viewName !== 'checkout');
}

function populateCities() {
  els.citySelect.innerHTML = '';
  CITY_PRESETS.forEach((c) => {
    const opt = document.createElement('option');
    opt.value = c.name;
    opt.textContent = c.name;
    els.citySelect.appendChild(opt);
  });
}

function setCity(cityName) {
  const preset = findCityPreset(cityName);
  const label = preset ? preset.name : (cityName || 'Mumbai');
  if (![...els.citySelect.options].some((o) => o.value === label)) {
    const opt = document.createElement('option');
    opt.value = label;
    opt.textContent = label;
    els.citySelect.appendChild(opt);
  }
  state.city = label;
  els.citySelect.value = label;
  els.catalogCityLabel.textContent = label;
  state.theatres = buildTheatresForCity(label);
  if (state.view === 'theatres') renderTheatres();
}

function getEffectivePrices(theatre, format) {
  const add = FORMAT_SURCHARGE[format] || 0;
  return {
    recliner: theatre.basePrices.recliner + add,
    prime: theatre.basePrices.prime + add,
    executive: theatre.basePrices.executive + add,
    classic: theatre.basePrices.classic + add
  };
}

function getTheatreShowsForMovie(theatre, movie) {
  // Only expose shows whose format is supported by this movie!
  return theatre.shows
    .filter((sh) => movie.formats.includes(sh.format))
    .map((sh) => ({
      ...sh,
      language: movie.languages[sh.languageIndex] || movie.languages[0],
      prices: getEffectivePrices(theatre, sh.format)
    }));
}

function buildSeatMap(theatre, format) {
  const prices = getEffectivePrices(theatre, format);
  const booked = new Set(['H3', 'H4', 'G6', 'G7', 'F1', 'F2', 'E4', 'E5', 'D6', 'C7', 'C8', 'B5']);
  const rows = [
    { rowLabel: 'H', sectionName: 'Recliner', category: 'recliner', price: prices.recliner, count: 8, aisleAfter: [1, 5] },
    { rowLabel: 'G', sectionName: 'Prime', category: 'prime', price: prices.prime, count: 12, aisleAfter: [2, 8] },
    { rowLabel: 'F', sectionName: 'Prime', category: 'prime', price: prices.prime, count: 12, aisleAfter: [2, 8] },
    { rowLabel: 'E', sectionName: 'Executive', category: 'executive', price: prices.executive, count: 12, aisleAfter: [2, 8] },
    { rowLabel: 'D', sectionName: 'Executive', category: 'executive', price: prices.executive, count: 12, aisleAfter: [2, 8] },
    { rowLabel: 'C', sectionName: 'Classic', category: 'classic', price: prices.classic, count: 10, aisleAfter: [1, 7] },
    { rowLabel: 'B', sectionName: 'Classic', category: 'classic', price: prices.classic, count: 10, aisleAfter: [1, 7] },
    { rowLabel: 'A', sectionName: 'Classic', category: 'classic', price: prices.classic, count: 10, aisleAfter: [1, 7] }
  ].map((def) => ({
    rowLabel: def.rowLabel,
    sectionName: def.sectionName,
    category: def.category,
    price: def.price,
    seats: Array.from({ length: def.count }, (_, idx) => {
      const num = idx + 1;
      const id = `${def.rowLabel}${num}`;
      return {
        id,
        rowLabel: def.rowLabel,
        number: num,
        colIndex: idx,
        available: !booked.has(id),
        isAisleGapAfter: def.aisleAfter.includes(idx),
        sectionName: def.sectionName,
        category: def.category,
        price: def.price,
        selectorHint: `[data-seat-id="${id}"]`
      };
    })
  }));

  return { rows, screenSide: 'bottom', prices };
}

function renderMovies(filter = '') {
  const q = filter.trim().toLowerCase();
  const list = MOVIES.filter(
    (m) => !q || m.title.toLowerCase().includes(q) || m.cast.toLowerCase().includes(q)
  );
  els.movieGrid.innerHTML = '';
  list.forEach((m) => {
    const card = document.createElement('div');
    card.className = 'movie-card';
    const poster = document.createElement('div');
    poster.className = 'movie-poster';
    poster.style.background = m.gradient;
    const rating = document.createElement('span');
    rating.className = 'movie-rating';
    rating.textContent = m.rating;
    const cast = document.createElement('div');
    cast.style.fontSize = '12px';
    cast.style.opacity = '0.9';
    cast.textContent = m.cast;
    poster.append(rating, cast);

    const info = document.createElement('div');
    info.className = 'movie-info';
    const h3 = document.createElement('h3');
    h3.textContent = m.title;
    const p = document.createElement('p');
    p.textContent = m.languages.join(', ');
    const badges = document.createElement('div');
    badges.className = 'badge-list';
    m.formats.forEach((fmt) => {
      const b = document.createElement('span');
      b.className = 'fmt-badge';
      b.textContent = fmt;
      badges.appendChild(b);
    });
    info.append(h3, p, badges);

    card.append(poster, info);
    card.addEventListener('click', () => {
      state.movie = m;
      state.formatFilter = 'ANY';
      state.langFilter = 'ANY';
      renderTheatres();
      showView('theatres');
    });
    els.movieGrid.appendChild(card);
  });
}

function renderFilterChips() {
  els.demoFormatChips.innerHTML = '';
  ['ANY', ...state.movie.formats].forEach((fmt) => {
    const btn = document.createElement('button');
    btn.className = `filter-chip ${state.formatFilter === fmt ? 'active' : ''}`;
    btn.textContent = fmt === 'ANY' ? 'All Screens' : fmt;
    btn.addEventListener('click', () => {
      state.formatFilter = fmt;
      renderTheatres();
    });
    els.demoFormatChips.appendChild(btn);
  });

  els.demoLangChips.innerHTML = '';
  ['ANY', ...state.movie.languages].forEach((lang) => {
    const btn = document.createElement('button');
    btn.className = `filter-chip ${state.langFilter === lang ? 'active' : ''}`;
    btn.textContent = lang === 'ANY' ? 'All Languages' : lang;
    btn.addEventListener('click', () => {
      state.langFilter = lang;
      renderTheatres();
    });
    els.demoLangChips.appendChild(btn);
  });
}

function renderTheatres() {
  els.selectedMovieTitle.textContent = `${state.movie.title} — ${state.city}`;
  els.selectedMovieMeta.textContent = `${state.movie.cast} • ${state.movie.languages.join(', ')}`;
  renderFilterChips();
  els.theatreList.innerHTML = '';

  state.theatres.forEach((t, tIdx) => {
    let shows = getTheatreShowsForMovie(t, state.movie);
    if (state.formatFilter !== 'ANY') {
      shows = shows.filter((s) => matchScreenFormat(s.format, [state.formatFilter]).matched);
    }
    if (state.langFilter !== 'ANY') {
      shows = shows.filter((s) => s.language === state.langFilter);
    }
    if (shows.length === 0) return;

    const card = document.createElement('div');
    card.className = 'theatre-card';

    const left = document.createElement('div');
    const name = document.createElement('div');
    name.className = 'theatre-name';
    name.textContent = t.name;
    const meta = document.createElement('div');
    meta.className = 'theatre-meta';
    const dist = document.createElement('span');
    dist.className = 'dist-pill';
    dist.textContent = `${t.distanceKm.toFixed(1)} km away`;
    const minClassic = Math.min(...shows.map((s) => s.prices.classic));
    const maxRec = Math.max(...shows.map((s) => s.prices.recliner));
    const price = document.createElement('span');
    price.textContent = `₹${minClassic} – ₹${maxRec} • ${[...new Set(shows.map((s) => s.format))].join(', ')}`;
    meta.append(dist, price);
    left.append(name, meta);

    const showRow = document.createElement('div');
    showRow.className = 'show-row';
    shows.forEach((sh) => {
      const btn = document.createElement('button');
      btn.className = 'show-pill';
      if (sh.soldOut) {
        btn.disabled = true;
        btn.style.opacity = '0.45';
        btn.style.cursor = 'not-allowed';
      }
      const timeSpan = document.createElement('span');
      timeSpan.textContent = sh.soldOut ? `${sh.time} (Sold)` : sh.time;
      const fmtSmall = document.createElement('small');
      fmtSmall.textContent = `${sh.format} • ${sh.language} • ₹${sh.prices.classic}+`;
      btn.append(timeSpan, fmtSmall);
      btn.addEventListener('click', () => openSeatMap(t, sh));
      showRow.appendChild(btn);
    });

    card.append(left, showRow);
    els.theatreList.appendChild(card);
  });

  if (!els.theatreList.children.length) {
    const empty = document.createElement('p');
    empty.className = 'muted';
    empty.textContent = `No shows match ${state.formatFilter} / ${state.langFilter} in ${state.city}. Try "All Screens" or another format.`;
    els.theatreList.appendChild(empty);
  }
}

function openSeatMap(theatre, show) {
  state.theatre = theatre;
  state.showTime = show.time;
  state.showFormat = show.format;
  state.showLanguage = show.language;
  state.seatMap = buildSeatMap(theatre, show.format);
  state.selectedIds.clear();
  state.agentPickedIds.clear();
  els.seatHeaderTitle.textContent = `${theatre.name} (${theatre.distanceKm.toFixed(1)} km)`;
  els.seatHeaderMeta.textContent = `${state.movie.title} • ${show.format} • ${show.language} • ${state.city} • Today ${show.time}`;
  renderSeatMap();
  showView('seats');
}

function renderSeatMap() {
  els.seatMapContainer.innerHTML = '';
  const p = state.seatMap.prices;
  const tiers = [
    { label: `Recliner — ₹${p.recliner}`, cat: 'recliner' },
    { label: `Prime — ₹${p.prime}`, cat: 'prime' },
    { label: `Executive — ₹${p.executive}`, cat: 'executive' },
    { label: `Classic — ₹${p.classic}`, cat: 'classic' }
  ];

  tiers.forEach((tier) => {
    const block = document.createElement('div');
    block.className = 'tier-block';
    const lbl = document.createElement('div');
    lbl.className = 'tier-label';
    lbl.textContent = tier.label;
    block.appendChild(lbl);

    state.seatMap.rows
      .filter((r) => r.category === tier.cat)
      .forEach((row) => {
        const rowEl = document.createElement('div');
        rowEl.className = 'seat-row';
        const rLbl = document.createElement('span');
        rLbl.className = 'row-lbl';
        rLbl.textContent = row.rowLabel;
        rowEl.appendChild(rLbl);

        row.seats.forEach((seat) => {
          const btn = document.createElement('button');
          btn.className = 'seat-btn';
          if (seat.category === 'recliner') btn.classList.add('recliner');
          if (seat.isAisleGapAfter) btn.classList.add('aisle-after');
          if (!seat.available) { btn.classList.add('booked'); btn.disabled = true; }
          if (state.selectedIds.has(seat.id)) btn.classList.add('selected');
          if (state.agentPickedIds.has(seat.id)) btn.classList.add('agent-picked');
          btn.dataset.seatId = seat.id;
          btn.textContent = String(seat.number);
          btn.title = `${seat.id} • ${seat.sectionName} • ₹${seat.price}`;
          btn.addEventListener('click', () => {
            if (state.selectedIds.has(seat.id)) state.selectedIds.delete(seat.id);
            else state.selectedIds.add(seat.id);
            renderSeatMap();
          });
          rowEl.appendChild(btn);
        });
        block.appendChild(rowEl);
      });

    els.seatMapContainer.appendChild(block);
  });

  updateSeatFooter();
}

function getSelectedSeatObjects() {
  if (!state.seatMap) return [];
  return state.seatMap.rows.flatMap((r) => r.seats).filter((s) => state.selectedIds.has(s.id));
}

function updateSeatFooter() {
  const chosen = getSelectedSeatObjects();
  if (chosen.length === 0) {
    els.seatSelectionSummary.textContent = 'No seats selected yet';
    els.btnProceedCheckout.disabled = true;
    return;
  }
  const total = chosen.reduce((a, b) => a + b.price, 0);
  els.seatSelectionSummary.textContent = `${chosen.map((s) => s.id).join(', ')} (${chosen.length} seats • ${state.showFormat}) • Subtotal ₹${total}`;
  els.btnProceedCheckout.disabled = false;
}

function openCheckout() {
  const chosen = getSelectedSeatObjects();
  const subtotal = chosen.reduce((a, b) => a + b.price, 0);
  const fee = Math.round(subtotal * 0.08);
  const grandTotal = subtotal + fee;

  els.summaryDetails.innerHTML = '';
  const rows = [
    ['Movie', state.movie.title],
    ['Location', state.city],
    ['Theatre', `${state.theatre.name} (${state.theatre.distanceKm.toFixed(1)} km)`],
    ['Screen & Language', `${state.showFormat} • ${state.showLanguage}`],
    ['Showtime', `Today • ${state.showTime}`],
    ['Seats', chosen.map((s) => `${s.id} (${s.sectionName})`).join(', ')],
    ['Tickets Subtotal', `₹${subtotal}`],
    ['Convenience Fee (est.)', `₹${fee}`],
    ['Amount Payable', `₹${grandTotal}`]
  ];
  rows.forEach(([k, v], idx) => {
    const line = document.createElement('div');
    line.className = `summary-line ${idx === rows.length - 1 ? 'total' : ''}`;
    const sk = document.createElement('span');
    sk.textContent = k;
    const sv = document.createElement('strong');
    sv.textContent = v;
    line.append(sk, sv);
    els.summaryDetails.appendChild(line);
  });
  els.demoConfirmMsg.classList.add('hidden');
  showView('checkout');
}

// ---- UI Listeners ----
els.search.addEventListener('input', () => renderMovies(els.search.value));
els.citySelect.addEventListener('change', () => setCity(els.citySelect.value));
document.getElementById('btnHome').addEventListener('click', () => showView('movies'));
document.getElementById('btnBackToMovies').addEventListener('click', () => showView('movies'));
document.getElementById('btnBackToTheatres').addEventListener('click', () => showView('theatres'));
els.btnProceedCheckout.addEventListener('click', openCheckout);
document.getElementById('btnSimulateDone').addEventListener('click', () => {
  els.demoConfirmMsg.textContent = 'Demo booking simulated successfully! Zero money charged.';
  els.demoConfirmMsg.classList.remove('hidden');
});
document.getElementById('btnRestartDemo').addEventListener('click', () => {
  clearHud();
  showView('movies');
});

// ---- Agent Protocol Listener (mirrors content-script.js) ----
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || !message.type) return false;
  if (message.type === 'CP_CS_PING') { sendResponse({ ok: true, demo: true }); return false; }
  if (message.type === 'CP_CS_CLEAR_OVERLAY') { clearHud(); sendResponse({ ok: true }); return false; }
  if (message.type !== 'CP_CS_EXECUTE_STEP') return false;

  const { step, payload } = message;

  if (step === 'SELECT_LOCATION') {
    const city = payload?.city || 'Mumbai';
    setCity(city);
    showHud(`Location set to ${state.city}`);
    sendResponse({ ok: true, status: 'location_selected', city: state.city });
    return false;
  }

  if (step === 'SEARCH_MOVIE') {
    const q = (payload?.criteria?.movieQuery || '').toLowerCase();
    const actor = (payload?.criteria?.actorHint || '').toLowerCase();
    const found =
      MOVIES.find((m) => q && m.title.toLowerCase().includes(q)) ||
      MOVIES.find((m) => actor && m.cast.toLowerCase().includes(actor));

    if (!found) {
      showHud(`Movie "${payload?.criteria?.movieQuery}" not in Demo catalog.`);
      sendResponse({ ok: false, message: 'Demo catalog has: King (SRK), War 2, Pushpa 2, and Interstellar.' });
      return false;
    }

    els.search.value = found.title;
    state.movie = found;
    state.formatFilter = 'ANY';
    state.langFilter = 'ANY';
    renderTheatres();
    showView('theatres');
    showHud(`Found "${found.title}" in ${state.city} — checking screen formats…`);
    sendResponse({ ok: true, status: 'clicked_movie', matched: found.title });
    return false;
  }

  if (step === 'SELECT_FORMAT') {
    const reqFormats = payload?.forceFormat ? [payload.forceFormat] : (payload?.criteria?.formats || []);
    const reqLang = payload?.criteria?.language || null;
    if (reqLang && state.movie.languages.some((l) => l.toLowerCase() === reqLang.toLowerCase())) {
      state.langFilter = state.movie.languages.find((l) => l.toLowerCase() === reqLang.toLowerCase());
    }

    if (reqFormats.length === 0 || reqFormats[0] === 'ANY') {
      state.formatFilter = 'ANY';
      renderTheatres();
      sendResponse({ ok: true, status: 'format_skipped' });
      return false;
    }

    const matchingFmt = state.movie.formats.find((fmt) => matchScreenFormat(fmt, reqFormats).matched);
    if (!matchingFmt) {
      showHud(`${reqFormats.join('/')} not available for ${state.movie.title} — check side panel!`);
      sendResponse({
        ok: true,
        status: 'format_conflict',
        requested: reqFormats,
        requestedLanguage: reqLang,
        availableFormats: state.movie.formats.map((f) => ({ format: f, language: state.langFilter !== 'ANY' ? state.langFilter : null, label: f }))
      });
      return false;
    }

    state.formatFilter = matchingFmt;
    renderTheatres();
    showHud(`Selected screen: ${matchingFmt}${state.langFilter !== 'ANY' ? ' • ' + state.langFilter : ''}`);
    sendResponse({
      ok: true,
      status: 'format_selected',
      selected: { format: matchingFmt, language: state.langFilter !== 'ANY' ? state.langFilter : null, label: matchingFmt }
    });
    return false;
  }

  if (step === 'SCAN_THEATRES') {
    const theatres = state.theatres.map((t, tIdx) => {
      const shows = getTheatreShowsForMovie(t, state.movie);
      return {
        id: t.id,
        name: t.name,
        distanceKm: t.distanceKm,
        minPrice: Math.min(...shows.map((s) => s.prices.classic)),
        maxPrice: Math.max(...shows.map((s) => s.prices.recliner)),
        formats: [...new Set(shows.map((s) => s.format))],
        showtimes: shows.map((sh, sIdx) => ({
          showKey: `demo-${tIdx}-${sIdx}`,
          time: sh.time,
          format: sh.format,
          language: sh.language,
          label: `${sh.time} ${sh.format}`,
          available: !sh.soldOut,
          soldOut: Boolean(sh.soldOut),
          minPrice: sh.prices.classic,
          maxPrice: sh.prices.recliner,
          categoryPrices: sh.prices
        }))
      };
    });
    showHud(`Scanned ${theatres.length} theatres in ${state.city}…`);
    sendResponse({ ok: true, status: 'theatres_scanned', theatres });
    return false;
  }

  if (step === 'CLICK_SHOWTIME') {
    const parts = String(payload?.showKey || '').split('-');
    let tIdx = parseInt(parts[1], 10);
    let sIdx = parseInt(parts[2], 10);
    let theatre = Number.isFinite(tIdx) ? state.theatres[tIdx] : null;

    if (!theatre && payload?.theatreName) {
      const target = payload.theatreName.toLowerCase();
      theatre = state.theatres.find((t) => t.name.toLowerCase().includes(target) || target.includes(t.name.toLowerCase()));
    }
    if (!theatre) theatre = state.theatres[0];

    const shows = getTheatreShowsForMovie(theatre, state.movie);
    let show = Number.isFinite(sIdx) ? shows[sIdx] : null;
    if (!show || (payload?.time && show.time !== payload.time) || (payload?.format && show.format !== payload.format)) {
      show =
        shows.find((s) => !s.soldOut && s.time === payload?.time && (!payload?.format || s.format === payload.format)) ||
        shows.find((s) => !s.soldOut && s.time === payload?.time) ||
        shows.find((s) => !s.soldOut) ||
        shows[0];
    }
    openSeatMap(theatre, show);
    showHud(`Opened ${theatre.name} · ${show.time} · ${show.format}`);
    sendResponse({ ok: true, status: 'clicked_showtime' });
    return false;
  }

  if (step === 'SET_SEAT_COUNT') {
    sendResponse({ ok: true, status: 'seat_count_skipped' });
    return false;
  }

  if (step === 'SELECT_SEATS') {
    if (state.view === 'checkout') { sendResponse({ ok: true, status: 'at_payment_review' }); return false; }
    if (state.view !== 'seats' || !state.seatMap) {
      sendResponse({ ok: false, message: 'Open a showtime seat layout first, then click Resume.' });
      return false;
    }

    const selection = payload?.forcedBlock
      ? { status: 'exact_match', recommended: payload.forcedBlock, alternatives: [], conflict: null }
      : scoreAndSelectSeats(state.seatMap, payload?.criteria || {});

    if (selection.status === 'budget_conflict' && !payload?.allowOverride) {
      state.agentPickedIds = new Set((selection.recommended?.seats || []).map((s) => s.id));
      renderSeatMap();
      showHud('Budget vs seat category conflict — check CinePilot side panel!');
      sendResponse({ ok: true, status: 'budget_conflict', selection });
      return false;
    }

    if (!selection.recommended) {
      showHud('No seats match those filters.');
      sendResponse({ ok: false, status: 'no_seats', message: selection.conflict?.message || 'No matching seats.' });
      return false;
    }

    state.selectedIds = new Set(selection.recommended.seats.map((s) => s.id));
    state.agentPickedIds = new Set(selection.recommended.seats.map((s) => s.id));
    renderSeatMap();
    showHud(
      `Picked ${selection.recommended.seatLabels.join(', ')} (${selection.recommended.sectionName} · ${state.showFormat} · ₹${selection.recommended.pricePerTicket}/ea)`
    );
    sendResponse({ ok: true, status: 'seats_selected', selection, selectedLabels: selection.recommended.seatLabels });
    return false;
  }

  if (step === 'PROCEED_TO_SUMMARY') {
    if (state.view === 'seats' && state.selectedIds.size > 0) {
      openCheckout();
      showHud('Paused safely before payment — review summary & finish manually!');
    }
    sendResponse({ ok: true, status: 'at_payment_review' });
    return false;
  }

  sendResponse({ ok: false, message: `Unknown step: ${step}` });
  return false;
});

// Init from query params
populateCities();
const params = new URLSearchParams(location.search);
setCity(params.get('city') || 'Mumbai');
const initialQuery = params.get('q') || '';
els.search.value = initialQuery;
renderMovies(initialQuery);
showView('movies');
