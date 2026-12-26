/**
 * CinePilot AI Background Service Worker (Manifest V3).
 * Orchestrates:
 *   1. Site Launch (with accurate city URL slug for 36+ & custom cities)
 *   2. Active Location / City selection (SELECT_LOCATION)
 *   3. Movie Search (SEARCH_MOVIE)
 *   4. Language & Screen Format selection (SELECT_FORMAT: 2D, 3D, IMAX 2D/3D, 4DX, Dolby Atmos...)
 *   5. Theatre scanning + STRICT filtering by radius, format, language, time window & budget
 *   6. Smart seat selection + budget-vs-category conflict resolution
 *   7. Safe checkout summary pause (ALWAYS pauses before real payment!)
 */
import {
  BOOKING_STAGES,
  CITY_PRESETS,
  MSG,
  PLATFORMS,
  findCityPreset,
  slugifyCity
} from '../shared/constants.js';
import { geocodePlace, haversineKm, isValidCoords } from '../shared/geo.js';
import { rankEnrichedTheatres } from '../shared/showtime-ranker.js';
import {
  clearActiveBooking,
  getActiveBooking,
  getGeocodeCacheEntry,
  getSettings,
  saveActiveBooking,
  setGeocodeCacheEntry,
  setPendingVoiceStart
} from '../shared/storage.js';

chrome.runtime.onInstalled.addListener(() => {
  if (chrome.sidePanel?.setPanelBehavior) {
    chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
  }
});

chrome.commands.onCommand.addListener(async (command) => {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.windowId && chrome.sidePanel?.open) {
      await chrome.sidePanel.open({ windowId: tab.windowId });
    }
    if (command === 'start-voice-command') {
      await setPendingVoiceStart(true);
      chrome.runtime.sendMessage({ type: MSG.VOICE_TRIGGER }).catch(() => {});
    }
  } catch {
    // Ignore if sidePanel API unavailable
  }
});

function emitEvent(event) {
  chrome.runtime.sendMessage({ type: MSG.BOOKING_EVENT, event }).catch(() => {});
}

async function updateBooking(patch) {
  const cur = (await getActiveBooking()) || {};
  const next = { ...cur, ...patch, updatedAt: Date.now() };
  await saveActiveBooking(next);
  emitEvent({ kind: 'state', booking: next });
  return next;
}

function resolveCitySlug(cityName) {
  const preset = findCityPreset(cityName);
  if (preset) return preset.slug;
  return slugifyCity(cityName || CITY_PRESETS[0].name);
}

function buildPlatformStartUrl(platformId, criteria) {
  if (platformId === 'demo') {
    const params = new URLSearchParams();
    if (criteria?.movieQuery) params.set('q', criteria.movieQuery);
    if (criteria?.city) params.set('city', criteria.city);
    if (criteria?.formats?.length) params.set('format', criteria.formats[0]);
    if (criteria?.language) params.set('lang', criteria.language);
    return chrome.runtime.getURL(`src/demo/mock-cinema.html?${params.toString()}`);
  }
  const platform = PLATFORMS[platformId] || PLATFORMS.bms;
  const citySlug = resolveCitySlug(criteria?.city);
  return criteria?.movieQuery
    ? platform.searchUrl(criteria.movieQuery, citySlug)
    : platform.exploreUrl(citySlug);
}

function waitForTabComplete(tabId, timeoutMs = 15000) {
  return new Promise((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      chrome.tabs.onUpdated.removeListener(listener);
      clearTimeout(timer);
      resolve();
    };
    const listener = (updatedId, changeInfo) => {
      if (updatedId === tabId && changeInfo.status === 'complete') {
        setTimeout(done, 700);
      }
    };
    chrome.tabs.onUpdated.addListener(listener);
    const timer = setTimeout(done, timeoutMs);
    chrome.tabs.get(tabId, (tab) => {
      if (chrome.runtime.lastError || !tab) return done();
      if (tab.status === 'complete') setTimeout(done, 400);
    });
  });
}

async function sendTabMessageWithRetry(tabId, message, retries = 5) {
  for (let i = 0; i < retries; i++) {
    try {
      const response = await chrome.tabs.sendMessage(tabId, message);
      if (response !== undefined) return response;
    } catch {
      // Wait for content script / demo page listener to attach
    }
    await new Promise((r) => setTimeout(r, 450));
  }
  return { ok: false, message: 'Could not reach the booking tab. Wait for the page to finish loading and click Resume.' };
}

/**
 * Resolves distances for theatres (inline badge -> coords -> cached Nominatim geocoding),
 * then delegates scoring/sorting of EVERY theatre AND showtime to rankEnrichedTheatres().
 */
async function rankTheatres(theatres, criteria, userCoords) {
  const cityHint = [criteria?.areaHint, criteria?.city].filter(Boolean).join(', ') || 'Mumbai';

  let centerCoords = userCoords;
  if (!criteria?.useCurrentLocation && criteria?.city) {
    const preset = findCityPreset(criteria.city);
    if (preset) centerCoords = { lat: preset.lat, lng: preset.lng };
  }

  const withDistances = [];
  for (const t of theatres || []) {
    let dist = typeof t.distanceKm === 'number' ? t.distanceKm : null;

    if (dist === null && isValidCoords(centerCoords) && isValidCoords(t.coords)) {
      dist = haversineKm(centerCoords.lat, centerCoords.lng, t.coords.lat, t.coords.lng);
    }

    if (dist === null && isValidCoords(centerCoords) && withDistances.length < 8) {
      const geo = await geocodePlace(t.name, cityHint, getGeocodeCacheEntry, setGeocodeCacheEntry);
      if (geo && isValidCoords(geo)) {
        dist = haversineKm(centerCoords.lat, centerCoords.lng, geo.lat, geo.lng);
      }
    }

    withDistances.push({ ...t, distanceKm: dist });
  }

  const now = new Date();
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  return rankEnrichedTheatres(withDistances, criteria, nowMinutes);
}

async function runSeatSelectionFlow(booking) {
  const { tabId, criteria } = booking;
  await updateBooking({ stage: BOOKING_STAGES.SELECTING_SEATS });
  emitEvent({
    kind: 'log',
    text: `Scoring seat map for ${criteria.ticketCount} ${criteria.seatPosition || 'centre'} seats${criteria.maxPricePerTicket ? ` ≤ ₹${criteria.maxPricePerTicket}/ea` : ''}${criteria.formats?.length ? ` (${criteria.formats.join('/')})` : ''}...`
  });

  await sendTabMessageWithRetry(
    tabId,
    { type: MSG.CS_EXECUTE_STEP, step: 'SET_SEAT_COUNT', payload: { ticketCount: criteria.ticketCount } },
    2
  );
  await new Promise((r) => setTimeout(r, 450));

  const res = await sendTabMessageWithRetry(tabId, {
    type: MSG.CS_EXECUTE_STEP,
    step: 'SELECT_SEATS',
    payload: { criteria, allowOverride: Boolean(booking.allowSeatOverride), forcedBlock: booking.forcedBlock || null }
  });

  if (!res.ok) {
    if (res.blocked) {
      await updateBooking({ stage: BOOKING_STAGES.AWAITING_MANUAL_ACTION, lastError: res.blocker.message });
      emitEvent({ kind: 'blocker', message: res.blocker.message, blockerType: res.blocker.type });
      return;
    }
    await updateBooking({ stage: BOOKING_STAGES.AWAITING_MANUAL_ACTION, lastError: res.message });
    emitEvent({ kind: 'manual_needed', message: res.message, status: res.status });
    return;
  }

  if (res.status === 'at_payment_review') {
    await updateBooking({ stage: BOOKING_STAGES.AWAITING_PAYMENT_REVIEW });
    emitEvent({
      kind: 'payment_review',
      message: 'Checkout summary is ready! Please double-check seats, screen type, total amount, and complete payment yourself.'
    });
    return;
  }

  if (res.status === 'budget_conflict') {
    await updateBooking({
      stage: BOOKING_STAGES.AWAITING_CONFLICT_CHOICE,
      conflict: res.selection.conflict,
      seatSelection: res.selection
    });
    emitEvent({ kind: 'seat_conflict', selection: res.selection });
    return;
  }

  const sel = res.selection?.recommended;
  await updateBooking({
    stage: BOOKING_STAGES.AWAITING_PAYMENT_REVIEW,
    selectedSeats: sel,
    seatSelection: res.selection
  });
  await sendTabMessageWithRetry(
    tabId,
    { type: MSG.CS_EXECUTE_STEP, step: 'PROCEED_TO_SUMMARY', payload: { criteria } },
    2
  );
  emitEvent({
    kind: 'seats_selected',
    selection: res.selection,
    chosenShow: booking.chosenShow || null,
    chosenTheatre: booking.chosenTheatre || null,
    message: sel
      ? `Selected ${sel.seatLabels.join(', ')} (${sel.sectionName}) at ₹${sel.pricePerTicket}/ticket (Total ₹${sel.totalPrice}). Paused safely before payment!`
      : 'Seats selected. Paused safely before payment!'
  });
}

async function runBookingPipeline(booking, options = {}) {
  const settings = await getSettings();
  const { tabId, criteria, userCoords } = booking;

  // Step 1: Actively select City / Location on the website
  if (!options.skipLocation && criteria?.city) {
    await updateBooking({ stage: BOOKING_STAGES.SETTING_LOCATION });
    const locRes = await sendTabMessageWithRetry(
      tabId,
      {
        type: MSG.CS_EXECUTE_STEP,
        step: 'SELECT_LOCATION',
        payload: { city: criteria.city, areaHint: criteria.areaHint || null }
      },
      3
    );
    if (locRes?.blocked) {
      await updateBooking({ stage: BOOKING_STAGES.AWAITING_MANUAL_ACTION, lastError: locRes.blocker.message });
      emitEvent({ kind: 'blocker', message: locRes.blocker.message, blockerType: locRes.blocker.type });
      return;
    }
    if (locRes?.status === 'location_selected') {
      emitEvent({ kind: 'log', text: `Set site location to ${locRes.city}.` });
      await new Promise((r) => setTimeout(r, 600));
    }
  }

  // Step 2: Search Movie
  if (!options.skipSearch) {
    await updateBooking({ stage: BOOKING_STAGES.SEARCHING_MOVIE });
    const searchRes = await sendTabMessageWithRetry(tabId, {
      type: MSG.CS_EXECUTE_STEP,
      step: 'SEARCH_MOVIE',
      payload: { criteria }
    });

    if (!searchRes.ok) {
      if (searchRes.blocked) {
        await updateBooking({ stage: BOOKING_STAGES.AWAITING_MANUAL_ACTION, lastError: searchRes.blocker.message });
        emitEvent({ kind: 'blocker', message: searchRes.blocker.message, blockerType: searchRes.blocker.type });
        return;
      }
      await updateBooking({ stage: BOOKING_STAGES.AWAITING_MANUAL_ACTION, lastError: searchRes.message });
      emitEvent({ kind: 'manual_needed', message: searchRes.message });
      return;
    }

    if (searchRes.status === 'clicked_movie') {
      emitEvent({ kind: 'log', text: `Opened "${searchRes.matched}". Selecting screen format & loading showtimes...` });
      await waitForTabComplete(tabId, 10000);
      await new Promise((r) => setTimeout(r, 800));
    }
  }

  // Step 3: Select Language & Screen Format (2D / 3D / IMAX 2D / IMAX 3D / 4DX / Dolby Atmos)
  if (!options.skipFormat) {
    await updateBooking({ stage: BOOKING_STAGES.SELECTING_FORMAT });
    const fmtRes = await sendTabMessageWithRetry(tabId, {
      type: MSG.CS_EXECUTE_STEP,
      step: 'SELECT_FORMAT',
      payload: { criteria, forceFormat: options.forceFormat || null }
    });

    if (!fmtRes.ok && fmtRes.blocked) {
      await updateBooking({ stage: BOOKING_STAGES.AWAITING_MANUAL_ACTION, lastError: fmtRes.blocker.message });
      emitEvent({ kind: 'blocker', message: fmtRes.blocker.message, blockerType: fmtRes.blocker.type });
      return;
    }

    if (fmtRes.status === 'format_conflict') {
      await updateBooking({
        stage: BOOKING_STAGES.AWAITING_FORMAT_CHOICE,
        availableFormats: fmtRes.availableFormats || []
      });
      emitEvent({
        kind: 'format_conflict',
        requested: fmtRes.requested || [],
        requestedLanguage: fmtRes.requestedLanguage || null,
        availableFormats: fmtRes.availableFormats || []
      });
      return;
    }

    if (fmtRes.status === 'format_selected' && fmtRes.selected) {
      emitEvent({ kind: 'log', text: `Selected screen format: ${fmtRes.selected.label}.` });
      await waitForTabComplete(tabId, 10000);
      await new Promise((r) => setTimeout(r, 700));
    }
  }

  // Step 4: Scan Theatres & STRICTLY filter by radius + format + language + time + budget
  await updateBooking({ stage: BOOKING_STAGES.SCANNING_THEATRES });
  const scanRes = await sendTabMessageWithRetry(tabId, {
    type: MSG.CS_EXECUTE_STEP,
    step: 'SCAN_THEATRES',
    payload: { criteria }
  });

  if (!scanRes.ok) {
    if (scanRes.blocked) {
      await updateBooking({ stage: BOOKING_STAGES.AWAITING_MANUAL_ACTION, lastError: scanRes.blocker.message });
      emitEvent({ kind: 'blocker', message: scanRes.blocker.message, blockerType: scanRes.blocker.type });
      return;
    }
    await updateBooking({ stage: BOOKING_STAGES.AWAITING_MANUAL_ACTION, lastError: scanRes.message });
    emitEvent({ kind: 'manual_needed', message: scanRes.message });
    return;
  }

  const ranked = await rankTheatres(scanRes.theatres, criteria, userCoords);
  const inRadius = ranked.filter((t) => t.withinRadius && t.hasAvailableShow);
  const exactMatches = inRadius.filter((t) => t.hasFormatMatch && t.hasLangMatch);
  const prefMatches = criteria.preferredTheatre
    ? exactMatches.filter((t) => t.matchesPreferredTheatre)
    : exactMatches;
  const activePool = prefMatches.length > 0 ? prefMatches : exactMatches;
  const exactWithTime = activePool.filter((t) => t.hasTimeMatch);

  // Strict accuracy: if requested theatre or screen format isn't available inside radius, ask instead of misbooking!
  if (exactMatches.length === 0 || (criteria.preferredTheatre && prefMatches.length === 0)) {
    const allAvailableFormats = [...new Set(ranked.flatMap((t) => t.availableFormats || []))];
    const fallbackList = inRadius.length > 0 ? inRadius : ranked;
    await updateBooking({
      stage: BOOKING_STAGES.AWAITING_SHOWTIME_CHOICE,
      theatres: fallbackList
    });
    emitEvent({
      kind: 'theatres_found',
      theatres: fallbackList.slice(0, 5),
      noneInRadius: inRadius.length === 0,
      theatreMismatch: Boolean(criteria.preferredTheatre && prefMatches.length === 0 && exactMatches.length > 0),
      requestedTheatre: criteria.preferredTheatre || null,
      formatMismatch: criteria.formats?.length > 0 && inRadius.every((t) => !t.hasFormatMatch),
      requestedFormats: criteria.formats || [],
      availableFormats: allAvailableFormats,
      radiusKm: criteria.radiusKm || 5,
      city: criteria.city || ''
    });
    return;
  }

  const candidates = exactWithTime.length > 0 ? exactWithTime : activePool;
  const shouldAskUser = settings.confirmBeforeShowtime || !settings.autopilotMode;
  if (shouldAskUser) {
    await updateBooking({
      stage: BOOKING_STAGES.AWAITING_SHOWTIME_CHOICE,
      theatres: candidates
    });
    emitEvent({
      kind: 'theatres_found',
      theatres: candidates.slice(0, 5),
      noneInRadius: false,
      radiusKm: criteria.radiusKm || 5,
      city: criteria.city || ''
    });
    return;
  }

  // Autopilot: pick top-ranked theatre AND its top-scored available showtime (never blindly [0]!)
  const bestTheatre = candidates[0];
  const bestShow = bestTheatre.bestShow || bestTheatre.showtimes.find((s) => s.available !== false) || bestTheatre.showtimes[0];
  await updateBooking({
    theatres: candidates,
    chosenTheatre: bestTheatre,
    chosenShow: bestShow,
    stage: BOOKING_STAGES.OPENING_SEAT_MAP
  });
  emitEvent({
    kind: 'theatres_found',
    theatres: candidates.slice(0, 5),
    autoSelected: {
      theatreName: bestTheatre.name,
      time: bestShow.time,
      format: bestShow.format,
      language: bestShow.language,
      distanceLabel: bestTheatre.distanceLabel
    },
    radiusKm: criteria.radiusKm || 5,
    city: criteria.city || ''
  });

  const clickRes = await sendTabMessageWithRetry(tabId, {
    type: MSG.CS_EXECUTE_STEP,
    step: 'CLICK_SHOWTIME',
    payload: {
      showKey: bestShow.showKey,
      theatreName: bestTheatre.name,
      time: bestShow.time,
      format: bestShow.format
    }
  });
  if (!clickRes.ok) {
    await updateBooking({ stage: BOOKING_STAGES.AWAITING_MANUAL_ACTION, lastError: clickRes.message });
    emitEvent({ kind: 'manual_needed', message: clickRes.message });
    return;
  }
  await waitForTabComplete(tabId, 10000);
  await new Promise((r) => setTimeout(r, 700));

  await runSeatSelectionFlow(await getActiveBooking());
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || !message.type) return false;

  (async () => {
    try {
      if (message.type === MSG.GET_ACTIVE_STATE) {
        const booking = await getActiveBooking();
        sendResponse({ ok: true, booking });
        return;
      }

      if (message.type === MSG.OPEN_PLATFORM_TAB) {
        const url = buildPlatformStartUrl(message.platformId || 'demo', message.criteria || {});
        const tab = await chrome.tabs.create({ url, active: true });
        sendResponse({ ok: true, tabId: tab.id, url });
        return;
      }

      if (message.type === MSG.START_BOOKING) {
        const { criteria, userCoords } = message;
        const platformId = criteria?.platform || 'bms';
        const platformObj = PLATFORMS[platformId];

        // Reuse the currently active tab if it's ALREADY on this platform's movie/showtimes page!
        let tab = null;
        let reusedShowtimePage = false;
        if (platformObj && platformId !== 'demo') {
          const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
          if (activeTab?.url) {
            try {
              const host = new URL(activeTab.url).hostname;
              const path = new URL(activeTab.url).pathname.toLowerCase();
              if (platformObj.hostRegex.test(host) && /buytickets|showtimes|seatlayout/.test(path)) {
                tab = activeTab;
                reusedShowtimePage = true;
              }
            } catch {
              // Ignore URL parse error
            }
          }
        }

        if (!tab) {
          const url = buildPlatformStartUrl(platformId, criteria);
          tab = await chrome.tabs.create({ url, active: true });
        }

        const booking = await updateBooking({
          id: `bk-${Date.now()}`,
          tabId: tab.id,
          platformId,
          criteria,
          userCoords: userCoords || null,
          stage: reusedShowtimePage ? BOOKING_STAGES.SCANNING_THEATRES : BOOKING_STAGES.OPENING_SITE,
          forcedBlock: null,
          allowSeatOverride: false,
          lastError: null
        });

        sendResponse({ ok: true, booking });
        emitEvent({
          kind: 'log',
          text: reusedShowtimePage
            ? `Scanning theatres directly in the open ${platformObj.name} tab…`
            : `Opening ${platformObj?.name || platformId} (${criteria.city || 'Mumbai'})${criteria.formats?.length ? ` • ${criteria.formats.join('/')}` : ''} for "${criteria.movieQuery}"...`
        });

        if (!reusedShowtimePage) await waitForTabComplete(tab.id, 15000);
        await runBookingPipeline(booking, reusedShowtimePage ? { skipLocation: true, skipSearch: true, skipFormat: true } : {});
        return;
      }

      if (message.type === MSG.RESOLVE_FORMAT) {
        const booking = await getActiveBooking();
        if (!booking?.tabId) {
          sendResponse({ ok: false, message: 'No active booking session.' });
          return;
        }
        const newFormat = message.format;
        const newLang = message.language || booking.criteria?.language || null;
        const updatedCriteria = {
          ...booking.criteria,
          formats: newFormat && newFormat !== 'ANY' ? [newFormat] : [],
          language: newLang
        };
        const updated = await updateBooking({ criteria: updatedCriteria });
        sendResponse({ ok: true });
        await chrome.tabs.update(updated.tabId, { active: true });
        await runBookingPipeline(updated, { skipLocation: true, skipSearch: true, forceFormat: newFormat });
        return;
      }

      if (message.type === MSG.SELECT_THEATRE_SHOW) {
        const booking = await getActiveBooking();
        if (!booking?.tabId) {
          sendResponse({ ok: false, message: 'No active booking session.' });
          return;
        }
        const { theatre, show } = message;
        sendResponse({ ok: true });

        await updateBooking({
          chosenTheatre: theatre,
          chosenShow: show,
          stage: BOOKING_STAGES.OPENING_SEAT_MAP
        });
        emitEvent({
          kind: 'log',
          text: `Opening ${theatre.name} (${theatre.distanceLabel}) — ${show.time}${show.format ? ` · ${show.format}` : ''}...`
        });

        await chrome.tabs.update(booking.tabId, { active: true });
        const clickRes = await sendTabMessageWithRetry(booking.tabId, {
          type: MSG.CS_EXECUTE_STEP,
          step: 'CLICK_SHOWTIME',
          payload: { showKey: show.showKey, theatreName: theatre.name, time: show.time, format: show.format }
        });
        if (!clickRes.ok) {
          await updateBooking({ stage: BOOKING_STAGES.AWAITING_MANUAL_ACTION, lastError: clickRes.message });
          emitEvent({ kind: 'manual_needed', message: clickRes.message });
          return;
        }
        await waitForTabComplete(booking.tabId, 10000);
        await new Promise((r) => setTimeout(r, 700));
        await runSeatSelectionFlow(await getActiveBooking());
        return;
      }

      if (message.type === MSG.RESOLVE_CONFLICT) {
        const booking = await getActiveBooking();
        if (!booking?.tabId) {
          sendResponse({ ok: false, message: 'No active booking session.' });
          return;
        }
        sendResponse({ ok: true });
        const updated = await updateBooking({
          forcedBlock: message.chosenBlock || null,
          allowSeatOverride: true
        });
        await chrome.tabs.update(updated.tabId, { active: true });
        await runSeatSelectionFlow(updated);
        return;
      }

      if (message.type === MSG.RESUME_BOOKING) {
        const booking = await getActiveBooking();
        if (!booking?.tabId) {
          sendResponse({ ok: false, message: 'No active booking session to resume.' });
          return;
        }
        sendResponse({ ok: true });
        await chrome.tabs.update(booking.tabId, { active: true });
        emitEvent({ kind: 'log', text: 'Resuming agent from current page...' });

        const seatCheck = await sendTabMessageWithRetry(
          booking.tabId,
          {
            type: MSG.CS_EXECUTE_STEP,
            step: 'SELECT_SEATS',
            payload: { criteria: booking.criteria }
          },
          2
        );
        if (seatCheck.ok && seatCheck.status === 'seats_selected') {
          await updateBooking({ stage: BOOKING_STAGES.AWAITING_PAYMENT_REVIEW, selectedSeats: seatCheck.selection.recommended });
          await sendTabMessageWithRetry(
            booking.tabId,
            { type: MSG.CS_EXECUTE_STEP, step: 'PROCEED_TO_SUMMARY', payload: { criteria: booking.criteria } },
            2
          );
          emitEvent({ kind: 'seats_selected', selection: seatCheck.selection });
        } else if (seatCheck.ok && seatCheck.status === 'budget_conflict') {
          await updateBooking({ stage: BOOKING_STAGES.AWAITING_CONFLICT_CHOICE, conflict: seatCheck.selection.conflict });
          emitEvent({ kind: 'seat_conflict', selection: seatCheck.selection });
        } else {
          await runBookingPipeline(booking, { skipLocation: true, skipSearch: true, skipFormat: true });
        }
        return;
      }

      if (message.type === MSG.CANCEL_BOOKING) {
        const booking = await getActiveBooking();
        if (booking?.tabId) {
          chrome.tabs.sendMessage(booking.tabId, { type: MSG.CS_CLEAR_OVERLAY }).catch(() => {});
        }
        await clearActiveBooking();
        emitEvent({ kind: 'cancelled' });
        sendResponse({ ok: true });
        return;
      }

      sendResponse({ ok: false, message: 'Unhandled message type' });
    } catch (err) {
      sendResponse({ ok: false, message: err?.message || 'Service worker error' });
    }
  })();

  return true;
});
