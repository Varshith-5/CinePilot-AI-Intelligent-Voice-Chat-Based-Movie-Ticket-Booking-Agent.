/**
 * CinePilot AI Side Panel controller.
 * Includes:
 *  - Inline City/Location selector (36+ cities, custom city/locality, or live GPS)
 *  - One-click Screen Format pills (Any, 2D, 3D, IMAX, IMAX 2D, IMAX 3D, 4DX, Dolby Atmos)
 *  - Interactive Format Conflict card & Theatre cards with exact screen/language badges
 *  - Voice commands (Web Speech API STT) + spoken replies (TTS)
 */
import {
  BOOKING_STAGES,
  CITY_PRESETS,
  MSG,
  PLATFORMS,
  QUICK_FORMAT_OPTIONS,
  SAMPLE_PROMPTS,
  findCityPreset,
  isValidCityName
} from '../shared/constants.js';
import { requestCurrentLocation } from '../shared/geo.js';
import {
  formatCriteriaSummary,
  getMissingRequirements,
  parseBookingPrompt,
  refineIntentWithLLM
} from '../shared/intent-parser.js';
import {
  mergeTranscriptChunks,
  normalizeVoiceTranscript,
  pickBestVoiceAlternative
} from '../shared/voice-normalizer.js';
import {
  clearChatHistory,
  consumePendingVoiceStart,
  getActiveBooking,
  getChatHistory,
  getLastCriteria,
  getSettings,
  saveChatHistory,
  saveLastCriteria,
  saveSettings
} from '../shared/storage.js';

const el = {
  platformTabs: document.getElementById('platformTabs'),
  citySelect: document.getElementById('citySelect'),
  customCityRow: document.getElementById('customCityRow'),
  customCityInput: document.getElementById('customCityInput'),
  btnApplyCustomCity: document.getElementById('btnApplyCustomCity'),
  btnDemoMode: document.getElementById('btnDemoMode'),
  btnToggleTts: document.getElementById('btnToggleTts'),
  iconTtsOn: document.getElementById('iconTtsOn'),
  iconTtsOff: document.getElementById('iconTtsOff'),
  btnClearChat: document.getElementById('btnClearChat'),
  btnOpenSettings: document.getElementById('btnOpenSettings'),
  btnRefreshLocation: document.getElementById('btnRefreshLocation'),
  locDot: document.getElementById('locDot'),
  locLabel: document.getElementById('locLabel'),
  agentProgress: document.getElementById('agentProgress'),
  progressStageText: document.getElementById('progressStageText'),
  btnResumeAgent: document.getElementById('btnResumeAgent'),
  btnCancelAgent: document.getElementById('btnCancelAgent'),
  briefCard: document.getElementById('briefCard'),
  formatPills: document.getElementById('formatPills'),
  briefChips: document.getElementById('briefChips'),
  btnClearBrief: document.getElementById('btnClearBrief'),
  btnLaunchBooking: document.getElementById('btnLaunchBooking'),
  btnLaunchDemo: document.getElementById('btnLaunchDemo'),
  chatThread: document.getElementById('chatThread'),
  voiceBanner: document.getElementById('voiceBanner'),
  voiceWaveform: document.getElementById('voiceWaveform'),
  voiceStateLabel: document.getElementById('voiceStateLabel'),
  voiceInterimText: document.getElementById('voiceInterimText'),
  voiceParsedPreview: document.getElementById('voiceParsedPreview'),
  btnAnalyzeVoice: document.getElementById('btnAnalyzeVoice'),
  btnFinishVoice: document.getElementById('btnFinishVoice'),
  btnStopVoice: document.getElementById('btnStopVoice'),
  voiceLangSelect: document.getElementById('voiceLangSelect'),
  chkAutoSendVoice: document.getElementById('chkAutoSendVoice'),
  btnMicSetup: document.getElementById('btnMicSetup'),
  btnMic: document.getElementById('btnMic'),
  promptInput: document.getElementById('promptInput'),
  btnSend: document.getElementById('btnSend')
};

let settings = null;
let messages = [];
let currentCriteria = null;
let userCoords = null;
let activePlatform = 'bms';
let selectedCity = 'Mumbai';
let recognition = null;
let isListening = false;
let userWantsListening = false;
let voiceSubmitOnStop = false;
let voiceBaseText = '';
let voiceCommittedText = '';
let voiceSessionFinal = '';
let voiceSessionInterim = '';
let voiceSilenceTimer = null;
let voiceRestartTimer = null;
let voiceHadSpeech = false;
let voiceRestartCount = 0;
const VOICE_SILENCE_AUTO_SEND_MS = 3200;
const VOICE_MAX_RESTARTS = 12;

function makeEl(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}

function nowTime() {
  return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function scrollChatToBottom() {
  requestAnimationFrame(() => {
    el.chatThread.scrollTop = el.chatThread.scrollHeight;
  });
}

function speakText(text) {
  if (!settings?.autoSpeakReplies || !text || typeof window.speechSynthesis === 'undefined') return;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text.replace(/[₹]/g, 'rupees ').replace(/•/g, ', '));
    utter.lang = settings.voiceLang || 'en-IN';
    utter.rate = 1.04;
    window.speechSynthesis.speak(utter);
  } catch {
    // Ignore
  }
}

function updateTtsUi() {
  const on = Boolean(settings?.autoSpeakReplies);
  el.iconTtsOn.classList.toggle('hidden', !on);
  el.iconTtsOff.classList.toggle('hidden', on);
  el.btnToggleTts.classList.toggle('muted', !on);
}

function setPlatformUi(platformId) {
  activePlatform = PLATFORMS[platformId] ? platformId : 'bms';
  el.platformTabs.querySelectorAll('.platform-tab').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.platform === activePlatform);
  });
}

// ---- City / Location Picker ----
function populateCitySelect() {
  el.citySelect.innerHTML = '';
  CITY_PRESETS.forEach((city) => {
    const opt = document.createElement('option');
    opt.value = city.name;
    opt.textContent = city.name;
    el.citySelect.appendChild(opt);
  });
  const customOpt = document.createElement('option');
  customOpt.value = '__custom__';
  customOpt.textContent = '+ Other city / locality…';
  el.citySelect.appendChild(customOpt);
}

function setCityUi(cityName, areaHint = null, isGpsLive = false) {
  selectedCity = cityName || settings?.defaultCity || 'Mumbai';
  const preset = findCityPreset(selectedCity);
  if (preset) {
    el.citySelect.value = preset.name;
    selectedCity = preset.name;
  } else {
    // Add custom option dynamically if not present
    let exists = [...el.citySelect.options].find((o) => o.value === selectedCity);
    if (!exists) {
      exists = document.createElement('option');
      exists.value = selectedCity;
      exists.textContent = selectedCity;
      el.citySelect.insertBefore(exists, el.citySelect.lastChild);
    }
    el.citySelect.value = selectedCity;
  }

  el.locDot.classList.toggle('live', isGpsLive);
  if (isGpsLive && userCoords) {
    el.locLabel.textContent = `GPS live • ${areaHint ? `${areaHint}, ` : ''}${selectedCity} (${userCoords.lat.toFixed(2)}, ${userCoords.lng.toFixed(2)})`;
  } else {
    el.locLabel.textContent = `Location: ${areaHint ? `${areaHint}, ` : ''}${selectedCity} (city centre — tap GPS for live)`;
  }
}

async function applyCityChoice(cityName, areaHint = null, useGps = false) {
  const clean = (cityName || '').trim();
  if (!clean || !isValidCityName(clean)) return;
  const preset = findCityPreset(clean);
  if (!useGps && preset) {
    userCoords = { lat: preset.lat, lng: preset.lng, label: preset.name };
  }
  await saveSettings({ defaultCity: preset ? preset.name : clean });
  settings.defaultCity = preset ? preset.name : clean;
  if (currentCriteria) {
    currentCriteria.city = settings.defaultCity;
    currentCriteria.areaHint = areaHint;
    currentCriteria.useCurrentLocation = useGps;
    await saveLastCriteria(currentCriteria);
    renderBriefCard();
  }
  setCityUi(settings.defaultCity, areaHint, useGps);
}

async function detectLocation(silent = false) {
  el.locLabel.textContent = 'Checking GPS…';
  try {
    const coords = await requestCurrentLocation(7000);
    userCoords = coords;
    await saveSettings({ savedLocation: coords });
    setCityUi(currentCriteria?.city || settings?.defaultCity || 'Mumbai', currentCriteria?.areaHint || null, true);
  } catch {
    const preset = findCityPreset(selectedCity) || CITY_PRESETS[0];
    userCoords = settings?.savedLocation || { lat: preset.lat, lng: preset.lng, label: preset.name };
    setCityUi(selectedCity, currentCriteria?.areaHint || null, false);
    if (!silent) {
      appendBotMessage(
        `GPS permission isn't enabled yet, so I'm using ${selectedCity} city centre. Click "Permissions" below to turn on live GPS, or pick any city in the dropdown above.`
      );
    }
  }
}

// ---- 6-Step Progress Bar ----
const STAGE_LABELS = {
  [BOOKING_STAGES.OPENING_SITE]: { label: 'Opening booking site…', step: 0 },
  [BOOKING_STAGES.SETTING_LOCATION]: { label: 'Selecting city/location…', step: 0 },
  [BOOKING_STAGES.SEARCHING_MOVIE]: { label: 'Searching for movie…', step: 1 },
  [BOOKING_STAGES.SELECTING_FORMAT]: { label: 'Selecting screen type (2D/3D/IMAX)…', step: 2 },
  [BOOKING_STAGES.AWAITING_FORMAT_CHOICE]: { label: 'Pick an available screen format', step: 2, waiting: true },
  [BOOKING_STAGES.SCANNING_THEATRES]: { label: 'Filtering radius & screens…', step: 3 },
  [BOOKING_STAGES.AWAITING_SHOWTIME_CHOICE]: { label: 'Choose a theatre & showtime', step: 3, waiting: true },
  [BOOKING_STAGES.OPENING_SEAT_MAP]: { label: 'Opening seat layout…', step: 4 },
  [BOOKING_STAGES.SELECTING_SEATS]: { label: 'Selecting best seats…', step: 4 },
  [BOOKING_STAGES.AWAITING_CONFLICT_CHOICE]: { label: 'Need your seat/budget choice', step: 4, waiting: true },
  [BOOKING_STAGES.AWAITING_MANUAL_ACTION]: { label: 'Paused — manual step needed', step: 3, waiting: true },
  [BOOKING_STAGES.AWAITING_PAYMENT_REVIEW]: { label: 'Ready! Review & pay in tab', step: 5, doneAll: true }
};

function renderProgress(booking) {
  if (!booking || !booking.stage || booking.stage === BOOKING_STAGES.IDLE || booking.stage === BOOKING_STAGES.CANCELLED) {
    el.agentProgress.classList.add('hidden');
    return;
  }
  const meta = STAGE_LABELS[booking.stage] || { label: 'Working…', step: 0 };
  el.agentProgress.classList.remove('hidden');
  el.progressStageText.textContent = meta.label;
  el.btnResumeAgent.classList.toggle('hidden', !meta.waiting);

  const dots = [...el.agentProgress.querySelectorAll('.step-dot')];
  dots.forEach((d, idx) => {
    d.classList.remove('done', 'active');
    if (meta.doneAll || idx < meta.step) d.classList.add('done');
    else if (idx === meta.step) d.classList.add('active');
  });
}

// ---- Booking Brief Card + One-Click Screen Format Pills ----
function renderFormatPills() {
  el.formatPills.innerHTML = '';
  const activeFormats = currentCriteria?.formats || [];
  QUICK_FORMAT_OPTIONS.forEach((fmt) => {
    const isActive = fmt === 'ANY' ? activeFormats.length === 0 : activeFormats.includes(fmt);
    const btn = makeEl('button', `fmt-pill ${isActive ? 'active' : ''}`, fmt === 'ANY' ? 'Any' : fmt);
    btn.addEventListener('click', async () => {
      if (!currentCriteria) return;
      currentCriteria.formats = fmt === 'ANY' ? [] : [fmt];
      await saveLastCriteria(currentCriteria);
      renderBriefCard();
    });
    el.formatPills.appendChild(btn);
  });
}

function renderBriefCard() {
  if (!currentCriteria || !currentCriteria.movieQuery) {
    el.briefCard.classList.add('hidden');
    return;
  }
  el.briefCard.classList.remove('hidden');
  renderFormatPills();
  el.briefChips.innerHTML = '';

  const c = currentCriteria;
  const locValue = c.areaHint ? `${c.areaHint}, ${c.city}` : c.city || selectedCity;
  const chipSpecs = [
    { key: 'movieQuery', label: 'Movie', value: c.actorHint ? `${c.movieQuery} (${c.actorHint})` : c.movieQuery },
    { key: 'city', label: 'City', value: locValue },
    ...(c.preferredTheatre ? [{ key: 'preferredTheatre', label: 'Venue', value: c.preferredTheatre }] : []),
    { key: 'formats', label: 'Screen', value: c.formats?.length ? c.formats.join(' / ') : 'Any' },
    { key: 'language', label: 'Lang', value: c.language || 'Any' },
    { key: 'ticketCount', label: 'Qty', value: `${c.ticketCount || 2} tickets` },
    { key: 'maxPricePerTicket', label: 'Budget', value: c.maxPricePerTicket ? `≤ ₹${c.maxPricePerTicket}/ea` : 'Any' },
    { key: 'radiusKm', label: 'Radius', value: `≤ ${c.radiusKm || 5} km` },
    { key: 'seat', label: 'Seats', value: [c.seatPosition || 'centre', ...(c.seatCategories || [])].join(' · ') },
    { key: 'time', label: 'When', value: [c.dateLabel || 'today', c.exactTime || c.timeSlot].filter(Boolean).join(' ') }
  ];

  chipSpecs.forEach((spec) => {
    const chip = makeEl('button', 'chip');
    chip.title = `Click to update ${spec.label.toLowerCase()}`;
    chip.appendChild(makeEl('span', 'chip-label', `${spec.label}:`));
    chip.appendChild(makeEl('span', '', spec.value));
    chip.addEventListener('click', () => {
      const hintMap = {
        city: 'change location to ',
        preferredTheatre: 'at PVR ',
        formats: 'change screen to ',
        language: 'change language to ',
        ticketCount: 'change tickets to ',
        maxPricePerTicket: 'change budget to ₹',
        radiusKm: 'within km ',
        seat: 'prefer ',
        time: 'tomorrow ',
        movieQuery: 'book tickets for '
      };
      el.promptInput.value = hintMap[spec.key] || '';
      el.promptInput.focus();
    });
    el.briefChips.appendChild(chip);
  });

  const pName = PLATFORMS[c.platform || activePlatform]?.shortName || 'BMS';
  el.btnLaunchBooking.textContent =
    (c.platform || activePlatform) === 'demo' ? 'Start in Demo Sandbox' : `Book on ${pName}`;
}

// ---- Chat Rendering ----
function renderWelcome() {
  el.chatThread.innerHTML = '';
  const card = makeEl('div', 'welcome-card');
  card.appendChild(makeEl('h2', '', 'Tell me movie, city & screen type'));
  card.appendChild(
    makeEl(
      'p',
      '',
      'Pick your city above and say/type screen types like 2D, 3D, IMAX 2D, IMAX 3D, 4DX, or Dolby Atmos. Click Demo to test everything end-to-end.'
    )
  );
  const list = makeEl('div', 'sample-prompts');
  SAMPLE_PROMPTS.forEach((prompt) => {
    const b = makeEl('button', 'sample-btn', `"${prompt}"`);
    b.addEventListener('click', () => {
      el.promptInput.value = prompt;
      handleUserSubmit(prompt);
    });
    list.appendChild(b);
  });
  card.appendChild(list);
  el.chatThread.appendChild(card);
}

function buildCardElement(card) {
  if (!card) return null;

  if (card.type === 'intake') {
    const c = currentCriteria || card.criteria || {};
    const provided = new Set(c.providedFields || []);
    const wrap = makeEl('div', 'intake-card');
    wrap.appendChild(makeEl('div', 'card-title', 'Booking Requirements Checklist'));

    const applyField = async (patch, fieldId) => {
      if (!currentCriteria) {
        currentCriteria = {
          movieQuery: null,
          city: selectedCity,
          platform: activePlatform,
          dateLabel: 'today',
          timeSlot: null,
          formats: [],
          language: null,
          ticketCount: 2,
          maxPricePerTicket: null,
          radiusKm: settings?.defaultRadiusKm || 5,
          seatPosition: 'center',
          seatCategories: [],
          providedFields: []
        };
      }
      Object.assign(currentCriteria, patch);
      const pSet = new Set(currentCriteria.providedFields || []);
      if (fieldId) pSet.add(fieldId);
      currentCriteria.providedFields = [...pSet];
      if (patch.platform) setPlatformUi(patch.platform);
      if (patch.city) setCityUi(patch.city, patch.areaHint || null, Boolean(patch.useCurrentLocation));
      await saveLastCriteria(currentCriteria);
      renderBriefCard();

      const remaining = getMissingRequirements(currentCriteria);
      if (remaining.length === 0) {
        appendBotMessage(
          `All set! ${formatCriteriaSummary(currentCriteria)}. Starting the booking process now…`,
          { speak: true }
        );
        startBooking(currentCriteria.platform);
      } else {
        appendBotMessage(
          `Saved! Still need: ${remaining.map((r) => r.label).join(', ')}.`,
          { speak: false, card: { type: 'intake', criteria: { ...currentCriteria } } }
        );
      }
    };

    const defs = [
      { id: 'movie', label: 'Movie', val: c.movieQuery, options: [] },
      {
        id: 'location',
        label: 'City / Location',
        val: c.areaHint ? `${c.areaHint}, ${c.city}` : c.useCurrentLocation ? `Near me (${c.city})` : c.city,
        options: [
          { lbl: 'Use GPS', run: () => detectLocation(false).then(() => applyField({ city: selectedCity, useCurrentLocation: true }, 'location')) },
          { lbl: selectedCity, run: () => applyField({ city: selectedCity, useCurrentLocation: false }, 'location') }
        ]
      },
      {
        id: 'platform',
        label: 'App',
        val: PLATFORMS[c.platform || activePlatform]?.shortName,
        options: ['bms', 'district', 'pvrinox', 'cinepolis', 'demo'].map((pid) => ({
          lbl: PLATFORMS[pid].shortName,
          run: () => applyField({ platform: pid }, 'platform')
        }))
      },
      {
        id: 'datetime',
        label: 'Date & Time',
        val: [c.dateLabel, c.exactTime || c.timeSlot].filter(Boolean).join(' '),
        options: [
          { lbl: 'Today', run: () => applyField({ dateLabel: 'today' }, 'datetime') },
          { lbl: 'Tomorrow', run: () => applyField({ dateLabel: 'tomorrow' }, 'datetime') },
          { lbl: 'Evening', run: () => applyField({ dateLabel: c.dateLabel || 'today', timeSlot: 'evening' }, 'datetime') },
          { lbl: 'Night', run: () => applyField({ dateLabel: c.dateLabel || 'today', timeSlot: 'night' }, 'datetime') },
          { lbl: 'Morning', run: () => applyField({ dateLabel: c.dateLabel || 'today', timeSlot: 'morning' }, 'datetime') }
        ]
      },
      {
        id: 'formatLang',
        label: 'Screen & Language',
        val: [c.formats?.length ? c.formats.join('/') : 'Any screen', c.language || 'Any lang'].join(' · '),
        options: [
          { lbl: 'Any', run: () => applyField({ formats: [] }, 'formatLang') },
          { lbl: '2D', run: () => applyField({ formats: ['2D'] }, 'formatLang') },
          { lbl: '3D', run: () => applyField({ formats: ['3D'] }, 'formatLang') },
          { lbl: 'IMAX 2D', run: () => applyField({ formats: ['IMAX 2D'] }, 'formatLang') },
          { lbl: '4DX', run: () => applyField({ formats: ['4DX'] }, 'formatLang') }
        ]
      },
      {
        id: 'tickets',
        label: 'Tickets',
        val: c.ticketCount ? `${c.ticketCount}` : null,
        options: [1, 2, 3, 4, 5, 6].map((n) => ({
          lbl: String(n),
          run: () => applyField({ ticketCount: n }, 'tickets')
        }))
      },
      {
        id: 'budget',
        label: 'Budget / Ticket',
        val: c.maxPricePerTicket ? `≤ ₹${c.maxPricePerTicket}` : 'Any',
        options: [200, 300, 400, 500].map((p) => ({
          lbl: `≤ ₹${p}`,
          run: () => applyField({ maxPricePerTicket: p }, 'budget')
        })).concat([{ lbl: 'Any', run: () => applyField({ maxPricePerTicket: null }, 'budget') }])
      },
      {
        id: 'seats',
        label: 'Seat Type & Position',
        val: [c.seatPosition || 'centre', ...(c.seatCategories || [])].join(' · '),
        options: [
          { lbl: 'Centre · Classic', run: () => applyField({ seatPosition: 'center', seatCategories: ['classic'] }, 'seats') },
          { lbl: 'Centre · First Class', run: () => applyField({ seatPosition: 'center', seatCategories: ['prime'] }, 'seats') },
          { lbl: 'Back · Recliner', run: () => applyField({ seatPosition: 'back', seatCategories: ['recliner'] }, 'seats') },
          { lbl: 'Front', run: () => applyField({ seatPosition: 'front', seatCategories: [] }, 'seats') },
          { lbl: 'Aisle', run: () => applyField({ seatPosition: 'aisle', seatCategories: [] }, 'seats') }
        ]
      }
    ];

    defs.forEach((d) => {
      const isDone = provided.has(d.id);
      const row = makeEl('div', `intake-row ${isDone ? 'done' : ''}`);
      row.appendChild(makeEl('span', 'intake-label', `${isDone ? '✓' : '○'} ${d.label}`));
      if (isDone) {
        row.appendChild(makeEl('span', 'intake-val', d.val || 'Set'));
      } else if (d.options.length > 0) {
        const qRow = makeEl('div', 'quick-row');
        d.options.forEach((opt) => {
          const b = makeEl('button', 'quick-opt', opt.lbl);
          b.addEventListener('click', opt.run);
          qRow.appendChild(b);
        });
        row.appendChild(qRow);
      } else {
        row.appendChild(makeEl('span', 'intake-val', 'Type or speak movie name'));
      }
      wrap.appendChild(row);
    });

    const actions = makeEl('div', 'card-actions');
    const goBtn = makeEl('button', 'btn-primary', 'Start Booking Now');
    goBtn.style.padding = '0 12px';
    goBtn.addEventListener('click', () => startBooking(currentCriteria?.platform || activePlatform));
    const demoBtn = makeEl('button', 'btn-secondary', 'Run in Demo');
    demoBtn.style.padding = '0 12px';
    demoBtn.addEventListener('click', () => startBooking('demo'));
    actions.append(goBtn, demoBtn);
    wrap.appendChild(actions);
    return wrap;
  }

  if (card.type === 'format_conflict') {
    const wrap = makeEl('div', 'result-card warn');
    wrap.appendChild(makeEl('div', 'card-title', 'Requested Screen Unavailable'));
    wrap.appendChild(
      makeEl(
        'div',
        '',
        `"${(card.requested || []).join(' / ')}"${card.requestedLanguage ? ` (${card.requestedLanguage})` : ''} isn't available for this movie. Choose one of the available screens:`
      )
    );
    const actions = makeEl('div', 'card-actions');
    (card.availableFormats || []).forEach((opt) => {
      const b = makeEl('button', 'btn-secondary', opt.label || opt.format);
      b.style.height = 'auto';
      b.style.padding = '6px 10px';
      b.addEventListener('click', () => {
        chrome.runtime.sendMessage({
          type: MSG.RESOLVE_FORMAT,
          format: opt.format,
          language: opt.language
        });
      });
      actions.appendChild(b);
    });
    wrap.appendChild(actions);
    return wrap;
  }

  if (card.type === 'theatres') {
    const wrap = makeEl('div', `result-card ${card.noneInRadius || card.formatMismatch ? 'warn' : ''}`);
    let titleText = `Matching theatres in ${card.city || selectedCity} within ${card.radiusKm} km (${card.theatres.length})`;
    if (card.noneInRadius) titleText = `No available theatres within ${card.radiusKm} km — nearest shown`;
    else if (card.theatreMismatch) titleText = `"${card.requestedTheatre}" unavailable inside ${card.radiusKm} km — alternatives shown`;
    else if (card.formatMismatch) titleText = `No ${card.requestedFormats.join('/')} shows inside ${card.radiusKm} km`;
    wrap.appendChild(makeEl('div', 'card-title', titleText));

    if (card.formatMismatch && card.availableFormats?.length) {
      const altRow = makeEl('div', 'card-actions');
      card.availableFormats.forEach((fmt) => {
        const fb = makeEl('button', 'fmt-pill', `Try ${fmt}`);
        fb.addEventListener('click', () => {
          chrome.runtime.sendMessage({ type: MSG.RESOLVE_FORMAT, format: fmt });
        });
        altRow.appendChild(fb);
      });
      wrap.appendChild(altRow);
    }

    card.theatres.forEach((t) => {
      const item = makeEl('div', 'theatre-item');
      const top = makeEl('div', 'theatre-top');
      top.appendChild(makeEl('span', 'theatre-name', t.name));
      top.appendChild(makeEl('span', `dist-tag ${t.withinRadius ? '' : 'far'}`, t.distanceLabel || '—'));
      item.appendChild(top);

      if (t.availableFormats?.length) {
        const tagRow = makeEl('div', 'format-tag-row');
        t.availableFormats.forEach((fmt) => tagRow.appendChild(makeEl('span', 'mini-fmt-tag', fmt)));
        if (t.language) tagRow.appendChild(makeEl('span', 'mini-fmt-tag', t.language));
        item.appendChild(tagRow);
      }

      if (t.minPrice) {
        item.appendChild(
          makeEl(
            'div',
            'price-note',
            `From ₹${t.minPrice}${t.maxPrice && t.maxPrice !== t.minPrice ? ` – ₹${t.maxPrice}` : ''} • ${t.withinBudget ? 'Fits budget' : 'Over target budget'}`
          )
        );
      }

      const shows = makeEl('div', 'showtime-list');
      (t.showtimes || []).slice(0, 6).forEach((s) => {
        const tag = s.soldOut ? ' · Sold out' : s.fillingFast ? ' · Fast' : '';
        const lbl = `${s.time}${s.format ? ' · ' + s.format : ''}${tag}`;
        const sb = makeEl('button', 'show-btn', lbl);
        if (s.soldOut) {
          sb.disabled = true;
          sb.style.opacity = '0.45';
          sb.style.cursor = 'not-allowed';
        }
        sb.addEventListener('click', () => {
          chrome.runtime.sendMessage({ type: MSG.SELECT_THEATRE_SHOW, theatre: t, show: s });
        });
        shows.appendChild(sb);
      });
      item.appendChild(shows);
      wrap.appendChild(item);
    });
    return wrap;
  }

  if (card.type === 'conflict') {
    const wrap = makeEl('div', 'result-card warn');
    wrap.appendChild(makeEl('div', 'card-title', 'Budget vs Seat Preference'));
    wrap.appendChild(makeEl('div', '', card.conflict.message));
    const actions = makeEl('div', 'card-actions');

    const wb = card.conflict.withinBudgetOption || card.selection?.recommended;
    if (wb) {
      const b1 = makeEl(
        'button',
        'btn-primary',
        `Pick ${wb.sectionName} (${wb.seatLabels.join(', ')}) ₹${wb.pricePerTicket}/ea`
      );
      b1.style.height = 'auto';
      b1.style.padding = '7px 10px';
      b1.addEventListener('click', () => {
        chrome.runtime.sendMessage({ type: MSG.RESOLVE_CONFLICT, chosenBlock: wb });
      });
      actions.appendChild(b1);
    }

    const over = card.conflict.preferredOverBudgetOption || card.conflict.cheapestOption || card.conflict.preferredOverBudget;
    if (over) {
      const b2 = makeEl(
        'button',
        'btn-secondary',
        `Raise budget: ${over.sectionName} (${over.seatLabels.join(', ')}) ₹${over.pricePerTicket}/ea`
      );
      b2.style.height = 'auto';
      b2.style.padding = '7px 10px';
      b2.addEventListener('click', () => {
        chrome.runtime.sendMessage({ type: MSG.RESOLVE_CONFLICT, chosenBlock: over });
      });
      actions.appendChild(b2);
    }
    wrap.appendChild(actions);
    return wrap;
  }

  if (card.type === 'seats_selected') {
    const sel = card.selection?.recommended;
    const wrap = makeEl('div', 'result-card success');
    wrap.appendChild(makeEl('div', 'card-title', 'Seats Selected — Safe Checkout Pause'));
    if (card.chosenShow?.format) {
      wrap.appendChild(makeEl('div', 'mini-fmt-tag', `${card.chosenShow.format}${card.chosenShow.language ? ' • ' + card.chosenShow.language : ''} • ${card.chosenShow.time}`));
    }
    if (sel) {
      const badgeRow = makeEl('div', 'seat-badge-row');
      sel.seatLabels.forEach((lbl) => badgeRow.appendChild(makeEl('span', 'seat-pill', lbl)));
      wrap.appendChild(badgeRow);
      wrap.appendChild(
        makeEl(
          'div',
          '',
          `${sel.sectionName} • ₹${sel.pricePerTicket}/ticket • Total ₹${sel.totalPrice} (score ${sel.score}/100)`
        )
      );
      if (sel.reasons?.length) {
        const ul = makeEl('ul', 'reason-list');
        sel.reasons.forEach((r) => ul.appendChild(makeEl('li', '', r)));
        wrap.appendChild(ul);
      }
    }
    wrap.appendChild(
      makeEl('div', 'price-note', 'Please review seats, screen type & complete payment directly in the open tab.')
    );
    return wrap;
  }

  if (card.type === 'manual') {
    const wrap = makeEl('div', 'result-card warn');
    wrap.appendChild(makeEl('div', 'card-title', card.title || 'Action Needed'));
    wrap.appendChild(makeEl('div', '', card.message));
    const actions = makeEl('div', 'card-actions');
    const resBtn = makeEl('button', 'btn-primary', 'Resume Agent');
    resBtn.style.padding = '0 12px';
    resBtn.addEventListener('click', () => {
      chrome.runtime.sendMessage({ type: MSG.RESUME_BOOKING });
    });
    const stopBtn = makeEl('button', 'mini-btn mini-danger', 'Stop');
    stopBtn.addEventListener('click', () => {
      chrome.runtime.sendMessage({ type: MSG.CANCEL_BOOKING });
    });
    actions.appendChild(resBtn);
    actions.appendChild(stopBtn);
    wrap.appendChild(actions);
    return wrap;
  }

  return null;
}

function renderMessageNode(msg) {
  const wrap = makeEl('div', `msg ${msg.role}`);
  const bubble = makeEl('div', 'bubble', msg.text);
  const cardEl = buildCardElement(msg.card);
  if (cardEl) bubble.appendChild(cardEl);
  wrap.appendChild(bubble);

  const meta = makeEl('div', 'msg-meta');
  if (msg.viaVoice) meta.appendChild(makeEl('span', '', 'Voice •'));
  meta.appendChild(makeEl('span', '', msg.time || nowTime()));
  if (msg.role === 'bot') {
    const replay = makeEl('button', 'speak-replay', 'Read aloud');
    replay.addEventListener('click', () => {
      const prev = settings?.autoSpeakReplies;
      if (settings) settings.autoSpeakReplies = true;
      speakText(msg.text);
      if (settings) settings.autoSpeakReplies = prev;
    });
    meta.appendChild(replay);
  }
  wrap.appendChild(meta);
  return wrap;
}

function renderAllMessages() {
  if (!messages.length) {
    renderWelcome();
    return;
  }
  el.chatThread.innerHTML = '';
  messages.forEach((m) => el.chatThread.appendChild(renderMessageNode(m)));
  scrollChatToBottom();
}

function appendMessage(role, text, opts = {}) {
  const msg = {
    id: `m-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
    role,
    text,
    time: nowTime(),
    viaVoice: Boolean(opts.viaVoice),
    card: opts.card || null
  };
  if (messages.length === 0) el.chatThread.innerHTML = '';
  messages.push(msg);
  el.chatThread.appendChild(renderMessageNode(msg));
  saveChatHistory(messages);
  scrollChatToBottom();
  if (role === 'bot' && opts.speak !== false) {
    speakText(text);
  }
}

function appendBotMessage(text, opts = {}) {
  appendMessage('bot', text, opts);
}

// ---- Start Booking ----
async function startBooking(overridePlatform = null) {
  if (!currentCriteria?.movieQuery) {
    appendBotMessage('Which movie would you like to book? Example: "Book 2 IMAX 2D tickets of SRK\'s King in Mumbai under ₹500 within 5km."');
    return;
  }
  const criteria = {
    ...currentCriteria,
    city: currentCriteria.city || selectedCity,
    platform: overridePlatform || currentCriteria.platform || activePlatform
  };
  currentCriteria = criteria;
  setPlatformUi(criteria.platform);
  setCityUi(criteria.city, criteria.areaHint, criteria.useCurrentLocation && el.locDot.classList.contains('live'));
  await saveLastCriteria(criteria);
  renderBriefCard();

  const pName = PLATFORMS[criteria.platform]?.name || criteria.platform;
  appendBotMessage(`Launching ${pName} for ${formatCriteriaSummary(criteria)}.`, { speak: true });

  chrome.runtime.sendMessage({
    type: MSG.START_BOOKING,
    criteria,
    userCoords
  });
}

// ---- Prompt Handler ----
async function handleUserSubmit(rawText, viaVoice = false) {
  const inputStr = (rawText || el.promptInput.value || '').trim();
  if (!inputStr) return;

  const cleanedText = viaVoice ? normalizeVoiceTranscript(inputStr) : inputStr;
  const text = cleanedText || inputStr;

  el.promptInput.value = '';
  el.promptInput.style.height = 'auto';
  const showCorrection = viaVoice && cleanedText.toLowerCase() !== inputStr.toLowerCase();
  appendMessage('user', showCorrection ? `${cleanedText} (heard: "${inputStr}")` : text, { viaVoice });

  if (/^(?:start|start\s+now|start\s+booking|book\s+now|confirm|skip|go\s+ahead)$/i.test(text) && currentCriteria?.movieQuery) {
    startBooking(currentCriteria.platform || activePlatform);
    return;
  }

  const localParsed = parseBookingPrompt(text, currentCriteria, {
    defaultPlatform: activePlatform,
    defaultCity: selectedCity,
    defaultRadiusKm: settings?.defaultRadiusKm || 5
  });

  if (localParsed.action === 'cancel') {
    chrome.runtime.sendMessage({ type: MSG.CANCEL_BOOKING });
    appendBotMessage('Okay, I stopped the current booking task.');
    return;
  }
  if (localParsed.action === 'resume') {
    chrome.runtime.sendMessage({ type: MSG.RESUME_BOOKING });
    appendBotMessage('Resuming from your current browser tab…');
    return;
  }
  if (localParsed.action === 'help') {
    appendBotMessage(
      'Include movie name, city/location, screen type (2D, 3D, IMAX 2D, IMAX 3D, 4DX, Dolby Atmos), language, ticket count, max ₹/ticket, radius in km, and seat preference (centre / recliner).'
    );
    return;
  }
  if (localParsed.action === 'demo' && !localParsed.criteria.movieQuery) {
    chrome.runtime.sendMessage({ type: MSG.OPEN_PLATFORM_TAB, platformId: 'demo', criteria: { city: selectedCity } });
    appendBotMessage('Opened the Demo Cinema Sandbox! Try asking for 2 IMAX 2D or 2D tickets of SRK\'s King.');
    return;
  }

  const parsed = await refineIntentWithLLM(text, localParsed, settings);
  const chosenPlatform = localParsed.patch.platform || parsed.criteria.platform || activePlatform;
  parsed.criteria.platform = chosenPlatform;
  currentCriteria = parsed.criteria;

  // Sync top Location bar with parsed city/locality immediately
  if (localParsed.patch.city) {
    await applyCityChoice(
      currentCriteria.city,
      currentCriteria.areaHint || null,
      Boolean(currentCriteria.useCurrentLocation)
    );
  } else {
    currentCriteria.city = currentCriteria.city || selectedCity;
  }

  setPlatformUi(currentCriteria.platform);
  await saveLastCriteria(currentCriteria);
  renderBriefCard();

  if (parsed.missingFields.includes('movieQuery')) {
    appendBotMessage(
      "Before I start booking, please tell me which movie you'd like — plus any missing requirements below (you can tap chips, type, or speak them all at once):",
      { card: { type: 'intake', criteria: { ...currentCriteria } } }
    );
    return;
  }

  const summary = formatCriteriaSummary(currentCriteria);
  const note = parsed.usedLLM ? ' (parsed with AI)' : '';

  if (parsed.action === 'update') {
    const missing = getMissingRequirements(currentCriteria);
    if (missing.length === 0) {
      appendBotMessage(`All requirements updated${note}: ${summary}. Ready to book!`, { speak: true });
    } else {
      appendBotMessage(
        `Updated${note}! Just confirm the remaining item(s) below (or tap Start Booking Now):`,
        { card: { type: 'intake', criteria: { ...currentCriteria } } }
      );
    }
    return;
  }

  const distinctNote = /\bdistinct\b/i.test(text)
    ? ' (Mapped "distinct" to District by Zomato.)'
    : '';

  // Guided intake gate: in the starting stage, ask for ALL missing booking requirements BEFORE launching!
  const missingReqs = getMissingRequirements(currentCriteria);
  if (missingReqs.length > 0 && parsed.action === 'book') {
    const askList = missingReqs.map((r) => r.label).join(', ');
    appendBotMessage(
      `Got it${note}! Before I start booking, please confirm: ${askList}. You can speak/type them together or tap the options below.${distinctNote}`,
      { speak: true, card: { type: 'intake', criteria: { ...currentCriteria } } }
    );
    return;
  }

  appendBotMessage(`All requirements ready${note}: ${summary}.${distinctNote}`, { speak: true });

  if (settings?.autopilotMode && parsed.action === 'book') {
    setTimeout(() => startBooking(currentCriteria.platform), 350);
  }
}

// ---- Continuous Voice Recognition (Full-Sentence Safe) ----
function autoGrowPromptInput() {
  el.promptInput.style.height = 'auto';
  el.promptInput.style.height = `${Math.min(el.promptInput.scrollHeight, 120)}px`;
}

function getFullVoiceTranscript() {
  let combined = '';
  for (const part of [voiceBaseText, voiceCommittedText, voiceSessionFinal, voiceSessionInterim]) {
    combined = mergeTranscriptChunks(combined, part);
  }
  return combined.replace(/\s+/g, ' ').trim();
}

function updateLiveVoicePreview(rawTranscript) {
  const cleaned = normalizeVoiceTranscript(rawTranscript);
  el.voiceInterimText.textContent = cleaned || 'Listening…';
  if (!cleaned) {
    el.voiceParsedPreview.classList.add('hidden');
    return;
  }
  const preview = parseBookingPrompt(cleaned, currentCriteria, {
    defaultPlatform: activePlatform,
    defaultCity: selectedCity,
    defaultRadiusKm: settings?.defaultRadiusKm || 5
  });
  const tags = [];
  if (preview.criteria.movieQuery) tags.push(`Movie: ${preview.criteria.movieQuery}`);
  if (preview.patch.city) tags.push(`City: ${preview.patch.city}`);
  if (preview.patch.preferredTheatre) tags.push(`Venue: ${preview.patch.preferredTheatre}`);
  if (preview.patch.formats?.length) tags.push(preview.patch.formats.join('/'));
  if (preview.patch.language) tags.push(preview.patch.language);
  if (preview.patch.ticketCount) tags.push(`${preview.patch.ticketCount} tkt`);
  if (preview.patch.maxPricePerTicket) tags.push(`≤ ₹${preview.patch.maxPricePerTicket}`);
  if (preview.patch.dateLabel || preview.patch.timeSlot || preview.patch.exactTime) {
    tags.push([preview.patch.dateLabel, preview.patch.exactTime || preview.patch.timeSlot].filter(Boolean).join(' '));
  }
  if (preview.patch.seatPosition || preview.patch.seatCategories?.length) {
    tags.push([preview.patch.seatPosition, ...(preview.patch.seatCategories || [])].filter(Boolean).join(' '));
  }
  if (preview.patch.platform) tags.push(PLATFORMS[preview.patch.platform]?.shortName || preview.patch.platform);

  if (tags.length > 0) {
    el.voiceParsedPreview.textContent = `Understood: ${tags.join(' • ')}`;
    el.voiceParsedPreview.classList.remove('hidden');
  } else {
    el.voiceParsedPreview.classList.add('hidden');
  }
}

function stopMicLevelMeter() {
  el.voiceWaveform?.classList.remove('active-speech');
}

function clearVoiceTimers() {
  if (voiceSilenceTimer) {
    clearTimeout(voiceSilenceTimer);
    voiceSilenceTimer = null;
  }
  if (voiceRestartTimer) {
    clearTimeout(voiceRestartTimer);
    voiceRestartTimer = null;
  }
}

function commitCurrentSessionBuffer() {
  const chunk = mergeTranscriptChunks(voiceSessionFinal, voiceSessionInterim);
  if (chunk) {
    voiceCommittedText = mergeTranscriptChunks(voiceCommittedText, chunk);
  }
  voiceSessionFinal = '';
  voiceSessionInterim = '';
}

function finishVoice(shouldSubmit = false, discard = false) {
  userWantsListening = false;
  voiceSubmitOnStop = shouldSubmit;
  clearVoiceTimers();
  stopMicLevelMeter();
  const rawCaptured = discard ? '' : getFullVoiceTranscript();
  const cleanedCaptured = rawCaptured ? normalizeVoiceTranscript(rawCaptured) : '';
  if (cleanedCaptured && !shouldSubmit) {
    el.promptInput.value = cleanedCaptured;
    autoGrowPromptInput();
  } else if (discard) {
    el.promptInput.value = voiceBaseText;
    autoGrowPromptInput();
  }
  isListening = false;
  el.btnMic.classList.remove('listening');
  el.voiceBanner.classList.add('hidden');
  el.voiceParsedPreview.classList.add('hidden');
  const rec = recognition;
  recognition = null;
  if (rec) {
    try { rec.onend = null; rec.onerror = null; rec.onresult = null; rec.stop(); } catch { /* ignore */ }
  }

  voiceBaseText = '';
  voiceCommittedText = '';
  voiceSessionFinal = '';
  voiceSessionInterim = '';
  voiceHadSpeech = false;
  voiceRestartCount = 0;

  if (rawCaptured && shouldSubmit) {
    handleUserSubmit(rawCaptured, true);
  } else if (cleanedCaptured && !discard) {
    el.promptInput.focus();
  }
}

function stopVoice() {
  // Cancel discards only the current session and keeps any previously typed prefix
  finishVoice(false, true);
}

function scheduleAutoSendOnSilence() {
  if (voiceSilenceTimer) clearTimeout(voiceSilenceTimer);
  if (!el.chkAutoSendVoice.checked || !voiceHadSpeech) return;
  voiceSilenceTimer = setTimeout(() => {
    if (userWantsListening && el.chkAutoSendVoice.checked) {
      finishVoice(true, false);
    }
  }, VOICE_SILENCE_AUTO_SEND_MS);
}

function spawnRecognitionSession() {
  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRec || !userWantsListening) return;

  const rec = new SpeechRec();
  recognition = rec;
  rec.lang = el.voiceLangSelect.value || settings?.voiceLang || 'en-IN';
  rec.interimResults = true;
  rec.continuous = true;
  rec.maxAlternatives = 5;

  rec.onstart = () => {
    isListening = true;
    el.btnMic.classList.add('listening');
    el.voiceBanner.classList.remove('hidden');
    el.voiceStateLabel.textContent = el.chkAutoSendVoice.checked
      ? `Mic ready (${rec.lang}) — auto-analyzes after 3s pause`
      : `Mic ready (${rec.lang}) — tap Analyze & Book when done`;
    const cur = getFullVoiceTranscript();
    if (cur) updateLiveVoicePreview(cur);
    else el.voiceInterimText.textContent = 'Speak clearly — movie, city, screen (2D/3D/IMAX), budget & seats';
  };

  rec.onspeechstart = () => {
    el.voiceWaveform?.classList.add('active-speech');
    el.voiceStateLabel.textContent = `Hearing speech (${rec.lang})…`;
  };

  rec.onspeechend = () => {
    el.voiceWaveform?.classList.remove('active-speech');
    if (userWantsListening) {
      el.voiceStateLabel.textContent = el.chkAutoSendVoice.checked
        ? `Got it — keep speaking or wait 3s to analyze`
        : `Paused — keep speaking or tap Analyze & Book`;
    }
  };

  rec.onresult = (event) => {
    let sessFinal = '';
    let sessInterim = '';
    // Scan from 0 using domain-aware alternative ranking across up to 5 hypotheses!
    for (let i = 0; i < event.results.length; i++) {
      const res = event.results[i];
      const bestAlt = pickBestVoiceAlternative(res);
      if (!bestAlt) continue;
      if (res.isFinal) sessFinal = mergeTranscriptChunks(sessFinal, bestAlt);
      else sessInterim = mergeTranscriptChunks(sessInterim, bestAlt);
    }
    voiceSessionFinal = sessFinal.trim();
    voiceSessionInterim = sessInterim.trim();
    voiceRestartCount = 0;

    const full = getFullVoiceTranscript();
    if (full) {
      voiceHadSpeech = true;
      updateLiveVoicePreview(full);
      el.promptInput.value = normalizeVoiceTranscript(full);
      autoGrowPromptInput();
      scheduleAutoSendOnSilence();
    }
  };

  rec.onerror = (event) => {
    if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
      finishVoice(false, true);
      appendBotMessage('Microphone permission is blocked. Opening Permissions tab so you can enable it once.');
      chrome.tabs.create({ url: chrome.runtime.getURL('src/permissions/permissions.html') });
      return;
    }
    if (event.error === 'no-speech' || event.error === 'aborted') return;
    if (userWantsListening) {
      finishVoice(false, false);
      appendBotMessage(`Voice error: ${event.error}. Any captured text is kept in the box.`);
    }
  };

  rec.onend = () => {
    if (recognition !== rec) return;
    if (!userWantsListening) return;

    commitCurrentSessionBuffer();
    if (voiceRestartCount >= VOICE_MAX_RESTARTS) {
      finishVoice(Boolean(voiceHadSpeech), false);
      return;
    }
    voiceRestartCount += 1;
    el.voiceStateLabel.textContent = el.chkAutoSendVoice.checked
      ? `Listening (${rec.lang}) — keep speaking…`
      : `Listening (${rec.lang}) — tap Analyze & Book when done`;
    voiceRestartTimer = setTimeout(() => {
      if (userWantsListening) spawnRecognitionSession();
    }, 120);
  };

  try {
    rec.start();
  } catch (err) {
    finishVoice(false, false);
    appendBotMessage(`Could not start microphone: ${err?.message || 'unknown error'}`);
  }
}

function startVoice() {
  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRec) {
    appendBotMessage('Voice recognition is unavailable in this browser. Please use Chrome or type your command.');
    return;
  }
  if (userWantsListening) {
    // Second tap on Mic analyzes & submits immediately!
    finishVoice(true, false);
    return;
  }
  // Cancel TTS and wait 150ms so speaker tail echo never leaks into the mic's first word
  try { window.speechSynthesis?.cancel(); } catch { /* ignore */ }

  clearVoiceTimers();
  voiceBaseText = el.promptInput.value.trim();
  voiceCommittedText = '';
  voiceSessionFinal = '';
  voiceSessionInterim = '';
  voiceHadSpeech = false;
  voiceRestartCount = 0;
  userWantsListening = true;
  el.btnMic.classList.add('listening');
  el.voiceBanner.classList.remove('hidden');
  el.voiceStateLabel.textContent = 'Starting microphone…';
  setTimeout(() => {
    if (userWantsListening) spawnRecognitionSession();
  }, 150);
}

// ---- Background Events ----
chrome.runtime.onMessage.addListener((message) => {
  if (!message || !message.type) return;
  if (message.type === MSG.VOICE_TRIGGER) { startVoice(); return; }
  if (message.type === MSG.PERMISSIONS_UPDATED) { detectLocation(true); return; }
  if (message.type !== MSG.BOOKING_EVENT) return;

  const ev = message.event;
  if (!ev) return;

  if (ev.kind === 'state') { renderProgress(ev.booking); return; }
  if (ev.kind === 'log') { appendBotMessage(ev.text, { speak: false }); return; }
  if (ev.kind === 'format_conflict') {
    appendBotMessage(
      `Couldn't find ${(ev.requested || []).join('/')} for this movie. Pick an available screen below:`,
      {
        card: {
          type: 'format_conflict',
          requested: ev.requested,
          requestedLanguage: ev.requestedLanguage,
          availableFormats: ev.availableFormats
        }
      }
    );
    return;
  }
  if (ev.kind === 'theatres_found') {
    let msg = `Found ${ev.theatres.length} matching theatre(s) in ${ev.city || selectedCity} within ${ev.radiusKm} km.`;
    if (ev.autoSelected) {
      msg = `Auto-selecting ${ev.autoSelected.theatreName} (${ev.autoSelected.distanceLabel}) • ${ev.autoSelected.time}${ev.autoSelected.format ? ' · ' + ev.autoSelected.format : ''}.`;
    } else if (ev.noneInRadius) {
      msg = `No available theatres matched within ${ev.radiusKm} km of ${ev.city || selectedCity}. Closest options shown:`;
    } else if (ev.theatreMismatch) {
      msg = `"${ev.requestedTheatre}" didn't have a matching show inside ${ev.radiusKm} km. Pick an alternative theatre below:`;
    } else if (ev.formatMismatch) {
      msg = `No ${(ev.requestedFormats || []).join('/')} shows found within ${ev.radiusKm} km. Try another available screen format:`;
    }
    appendBotMessage(msg, {
      card: {
        type: 'theatres',
        theatres: ev.theatres,
        radiusKm: ev.radiusKm,
        city: ev.city,
        noneInRadius: ev.noneInRadius,
        theatreMismatch: ev.theatreMismatch,
        requestedTheatre: ev.requestedTheatre,
        formatMismatch: ev.formatMismatch,
        requestedFormats: ev.requestedFormats,
        availableFormats: ev.availableFormats
      }
    });
    return;
  }
  if (ev.kind === 'seat_conflict') {
    appendBotMessage(ev.selection?.conflict?.message || 'Budget conflicts with requested seat type.', {
      card: { type: 'conflict', conflict: ev.selection.conflict, selection: ev.selection }
    });
    return;
  }
  if (ev.kind === 'seats_selected') {
    appendBotMessage(ev.message || 'Best matching seats selected!', {
      card: { type: 'seats_selected', selection: ev.selection, chosenShow: ev.chosenShow }
    });
    return;
  }
  if (ev.kind === 'payment_review') { appendBotMessage(ev.message, { speak: true }); return; }
  if (ev.kind === 'blocker') {
    appendBotMessage(ev.message, {
      card: {
        type: 'manual',
        title: ev.blockerType === 'captcha' ? 'Human Verification Required' : 'Sign-In Required',
        message: ev.message
      }
    });
    return;
  }
  if (ev.kind === 'manual_needed') {
    appendBotMessage(ev.message, { card: { type: 'manual', title: 'Manual Step Needed', message: ev.message } });
    return;
  }
  if (ev.kind === 'cancelled') { renderProgress(null); }
});

// ---- Event Bindings ----
el.platformTabs.addEventListener('click', (e) => {
  const btn = e.target.closest('.platform-tab');
  if (!btn) return;
  const pid = btn.dataset.platform;
  setPlatformUi(pid);
  if (currentCriteria) {
    currentCriteria.platform = pid;
    saveLastCriteria(currentCriteria);
    renderBriefCard();
  }
});

el.citySelect.addEventListener('change', async () => {
  if (el.citySelect.value === '__custom__') {
    el.customCityRow.classList.remove('hidden');
    el.customCityInput.focus();
    return;
  }
  el.customCityRow.classList.add('hidden');
  await applyCityChoice(el.citySelect.value, null, false);
});

el.btnApplyCustomCity.addEventListener('click', async () => {
  const val = el.customCityInput.value.trim();
  if (!val) return;
  el.customCityRow.classList.add('hidden');
  el.customCityInput.value = '';
  await applyCityChoice(val, null, false);
});

el.customCityInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    el.btnApplyCustomCity.click();
  }
});

el.btnDemoMode.addEventListener('click', () => {
  chrome.runtime.sendMessage({
    type: MSG.OPEN_PLATFORM_TAB,
    platformId: 'demo',
    criteria: { ...(currentCriteria || {}), city: selectedCity }
  });
  setPlatformUi('demo');
  if (currentCriteria) {
    currentCriteria.platform = 'demo';
    renderBriefCard();
  }
});

el.btnToggleTts.addEventListener('click', async () => {
  settings = await saveSettings({ autoSpeakReplies: !settings.autoSpeakReplies });
  updateTtsUi();
  if (!settings.autoSpeakReplies) window.speechSynthesis?.cancel();
});

el.btnClearChat.addEventListener('click', async () => {
  messages = [];
  await clearChatHistory();
  renderWelcome();
});

el.btnOpenSettings.addEventListener('click', () => chrome.runtime.openOptionsPage());
el.btnRefreshLocation.addEventListener('click', () => detectLocation(false));
el.btnResumeAgent.addEventListener('click', () => chrome.runtime.sendMessage({ type: MSG.RESUME_BOOKING }));
el.btnCancelAgent.addEventListener('click', () => chrome.runtime.sendMessage({ type: MSG.CANCEL_BOOKING }));

el.btnClearBrief.addEventListener('click', async () => {
  currentCriteria = null;
  await saveLastCriteria(null);
  renderBriefCard();
});

el.btnLaunchBooking.addEventListener('click', () => startBooking(currentCriteria?.platform || activePlatform));
el.btnLaunchDemo.addEventListener('click', () => startBooking('demo'));
el.btnMic.addEventListener('click', startVoice);
el.btnAnalyzeVoice.addEventListener('click', () => finishVoice(true, false));
el.btnFinishVoice.addEventListener('click', () => finishVoice(false, false));
el.btnStopVoice.addEventListener('click', stopVoice);
el.btnMicSetup.addEventListener('click', () => {
  chrome.tabs.create({ url: chrome.runtime.getURL('src/permissions/permissions.html') });
});
el.voiceLangSelect.addEventListener('change', async () => {
  settings = await saveSettings({ voiceLang: el.voiceLangSelect.value });
});
el.chkAutoSendVoice.addEventListener('change', async () => {
  settings = await saveSettings({ autoSendVoice: el.chkAutoSendVoice.checked });
});
el.btnSend.addEventListener('click', () => {
  if (userWantsListening) {
    finishVoice(true);
    return;
  }
  handleUserSubmit();
});
el.promptInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    if (userWantsListening) {
      finishVoice(true);
      return;
    }
    handleUserSubmit();
  }
});
el.promptInput.addEventListener('input', autoGrowPromptInput);

async function init() {
  settings = await getSettings();
  messages = await getChatHistory();
  currentCriteria = await getLastCriteria();

  populateCitySelect();
  // Auto-repair any previously saved bogus city like "Tonight" or "Today"
  if (settings.defaultCity && !isValidCityName(settings.defaultCity)) {
    settings = await saveSettings({ defaultCity: 'Mumbai' });
  }
  if (currentCriteria?.city && !isValidCityName(currentCriteria.city)) {
    currentCriteria.city = settings.defaultCity || 'Mumbai';
    await saveLastCriteria(currentCriteria);
  }
  selectedCity = currentCriteria?.city || settings.defaultCity || 'Mumbai';
  setCityUi(selectedCity, currentCriteria?.areaHint || null, false);

  activePlatform = currentCriteria?.platform || settings.defaultPlatform || 'bms';
  setPlatformUi(activePlatform);
  updateTtsUi();
  el.voiceLangSelect.value = settings.voiceLang || 'en-IN';
  el.chkAutoSendVoice.checked = Boolean(settings.autoSendVoice);

  renderBriefCard();
  renderAllMessages();

  const activeBooking = await getActiveBooking();
  renderProgress(activeBooking);

  detectLocation(true);
  if (await consumePendingVoiceStart()) setTimeout(startVoice, 250);
}

init();
