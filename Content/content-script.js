/**
 * Content script injected on BookMyShow, District (Zomato), PVR INOX, and Cinepolis.
 * Dynamically imports shared modules from web_accessible_resources.
 */
(() => {
  if (window.__cinePilotLoaded) return;
  window.__cinePilotLoaded = true;

  let modulesPromise = null;
  async function loadModules() {
    if (!modulesPromise) {
      modulesPromise = Promise.all([
        import(chrome.runtime.getURL('src/shared/constants.js')),
        import(chrome.runtime.getURL('src/shared/seat-scorer.js')),
        import(chrome.runtime.getURL('src/content/site-adapters.js')),
        import(chrome.runtime.getURL('src/content/canvas-seat-selector.js'))
      ]).then(([constants, scorer, adapters, canvasSelector]) => ({ constants, scorer, adapters, canvasSelector }));
    }
    return modulesPromise;
  }

  let hudEl = null;
  function showHud(text, variant = 'info') {
    if (!hudEl) {
      hudEl = document.createElement('div');
      hudEl.id = 'cinepilot-agent-hud';
      Object.assign(hudEl.style, {
        position: 'fixed',
        bottom: '20px',
        left: '20px',
        zIndex: '2147483646',
        maxWidth: '360px',
        padding: '10px 14px',
        borderRadius: '14px',
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '12.5px',
        lineHeight: '1.4',
        fontWeight: '600',
        boxShadow: '0 10px 30px rgba(0,0,0,0.45)',
        border: '1px solid rgba(251,191,36,0.45)',
        background: 'rgba(15, 18, 30, 0.94)',
        color: '#f8fafc',
        backdropFilter: 'blur(8px)',
        display: 'flex',
        alignItems: 'center',
        gap: '9px'
      });
      document.documentElement.appendChild(hudEl);
    }
    const dotColor =
      variant === 'success' ? '#22c55e' : variant === 'warn' ? '#f59e0b' : variant === 'error' ? '#ef4444' : '#fbbf24';
    hudEl.innerHTML = '';
    const dot = document.createElement('span');
    Object.assign(dot.style, {
      width: '9px',
      height: '9px',
      borderRadius: '999px',
      background: dotColor,
      flexShrink: '0',
      boxShadow: `0 0 8px ${dotColor}`
    });
    const span = document.createElement('span');
    span.textContent = `CinePilot: ${text}`;
    hudEl.appendChild(dot);
    hudEl.appendChild(span);
  }

  function clearHud() {
    if (hudEl) {
      hudEl.remove();
      hudEl = null;
    }
    document.querySelectorAll('[data-cp-highlighted="true"]').forEach((el) => {
      el.style.outline = '';
      el.style.boxShadow = '';
      el.removeAttribute('data-cp-highlighted');
    });
  }

  function highlightSeatElements(seats) {
    document.querySelectorAll('[data-cp-highlighted="true"]').forEach((el) => {
      el.style.outline = '';
      el.style.boxShadow = '';
      el.removeAttribute('data-cp-highlighted');
    });
    for (const s of seats || []) {
      if (!s.selectorHint) continue;
      const el = document.querySelector(s.selectorHint);
      if (el) {
        el.setAttribute('data-cp-highlighted', 'true');
        el.style.outline = '3px solid #fbbf24';
        el.style.boxShadow = '0 0 12px rgba(251,191,36,0.9)';
        el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' });
      }
    }
  }

  function sleep(ms) {
    return new Promise((r) => setTimeout(r, ms));
  }

  function setNativeInputValue(input, value) {
    const nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
    if (nativeSetter) nativeSetter.call(input, value);
    else input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }

  async function executeStep(step, payload) {
    const { scorer, adapters, canvasSelector } = await loadModules();
    const siteId = adapters.detectSiteId(location.hostname);
    const siteConfig = adapters.SITE_CONFIGS[siteId];

    const blocker = adapters.detectBlocker(document);
    if (blocker) {
      showHud(blocker.message, 'warn');
      return { ok: false, blocked: true, blocker };
    }

    if (step === 'SELECT_LOCATION') {
      const targetCity = payload?.city || '';
      if (!targetCity) return { ok: true, status: 'location_skipped' };

      const targetLower = targetCity.toLowerCase();
      const urlMatches =
        location.pathname.toLowerCase().includes(targetLower.replace(/\s+/g, '-')) ||
        (targetLower.includes('delhi') && location.pathname.toLowerCase().includes('ncr'));

      if (urlMatches) {
        showHud(`Location set to ${targetCity}`, 'success');
        return { ok: true, status: 'location_confirmed', city: targetCity };
      }

      showHud(`Selecting city: ${targetCity}...`);
      let cityInput = adapters.queryFirstVisible(siteConfig.cityInputSelectors);
      if (!cityInput) {
        // Check if a city picker modal is already open without input
        const directMatches = adapters.findCityModalOptions(targetCity);
        if (directMatches.length > 0 && directMatches[0].score >= 100) {
          directMatches[0].el.click();
          await sleep(600);
          showHud(`Selected location: ${directMatches[0].label}`, 'success');
          return { ok: true, status: 'location_selected', city: directMatches[0].label };
        }
        const trigger = adapters.queryFirstVisible(siteConfig.cityTriggerSelectors);
        if (trigger) {
          trigger.click();
          await sleep(450);
          cityInput = adapters.queryFirstVisible(siteConfig.cityInputSelectors);
        }
      }

      if (cityInput) {
        cityInput.focus();
        setNativeInputValue(cityInput, targetCity);
        await sleep(600);
        const matches = adapters.findCityModalOptions(targetCity);
        if (matches.length > 0) {
          matches[0].el.click();
          await sleep(700);
          showHud(`Selected location: ${matches[0].label}`, 'success');
          return { ok: true, status: 'location_selected', city: matches[0].label };
        }
      }

      // Soft pass — continue using URL city slug while warning user
      return { ok: true, status: 'location_best_effort', city: targetCity };
    }

    if (step === 'SEARCH_MOVIE') {
      const movieQuery = payload?.criteria?.movieQuery || '';
      const actorHint = payload?.criteria?.actorHint || '';
      showHud(`Looking for "${movieQuery}" on ${siteConfig.name}...`);

      if (
        movieQuery &&
        location.pathname.toLowerCase().includes(movieQuery.toLowerCase().replace(/\s+/g, '-')) &&
        /buytickets|showtimes|movies/i.test(location.pathname)
      ) {
        return { ok: true, status: 'on_movie_page', url: location.href };
      }

      let matches = adapters.scrapeMovieMatches(movieQuery, actorHint, siteConfig);
      if (matches.length > 0 && matches[0].score >= 55) {
        showHud(`Found "${matches[0].label}" — opening...`, 'success');
        matches[0].element.click();
        return { ok: true, status: 'clicked_movie', matched: matches[0].label, href: matches[0].href };
      }

      let input = adapters.queryFirstVisible(siteConfig.searchInputSelectors);
      if (!input) {
        const trigger = adapters.queryFirstVisible(siteConfig.searchTriggerSelectors);
        if (trigger) {
          trigger.click();
          await sleep(500);
          input = adapters.queryFirstVisible(siteConfig.searchInputSelectors);
        }
      }

      if (input) {
        input.focus();
        setNativeInputValue(input, movieQuery);
        await sleep(900);
        matches = adapters.scrapeMovieMatches(movieQuery, actorHint, siteConfig);
        if (matches.length === 0) {
          input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true }));
          await sleep(800);
          matches = adapters.scrapeMovieMatches(movieQuery, actorHint, siteConfig);
        }
        if (matches.length > 0) {
          showHud(`Opening "${matches[0].label}"...`, 'success');
          matches[0].element.click();
          return { ok: true, status: 'clicked_movie', matched: matches[0].label, href: matches[0].href };
        }
      }

      return {
        ok: false,
        status: 'movie_not_found',
        message: `Could not locate "${movieQuery}" automatically on ${siteConfig.name}. Select it in the open tab, then click Resume.`
      };
    }

    if (step === 'SELECT_FORMAT') {
      const requestedFormats = payload?.criteria?.formats || [];
      const requestedLanguage = payload?.criteria?.language || null;
      const forceFormat = payload?.forceFormat || null;
      const effectiveFormats = forceFormat ? [forceFormat] : requestedFormats;

      // Click "Book tickets" if we are still on the movie overview page (this opens the Language/Format sheet)
      const bookBtn = [...document.querySelectorAll('button, a')].find(
        (el) =>
          adapters.isVisible(el) &&
          /^(book\s+tickets?|buy\s+tickets?|view\s+showtimes)$/i.test((el.innerText || '').trim())
      );
      if (bookBtn) {
        showHud('Opening showtimes & screen format options...');
        bookBtn.click();
        await sleep(900);
      }

      const options = adapters.scrapeAvailableFormatsAndLanguages(siteConfig);
      if (effectiveFormats.length === 0 && !requestedLanguage) {
        return { ok: true, status: 'format_skipped', availableFormats: options.map((o) => ({ format: o.format, language: o.language, label: o.label })) };
      }

      if (options.length === 0) {
        // Format picker modal not present — let SCAN_THEATRES enforce per-showtime format filtering strictly
        return { ok: true, status: 'format_deferred_to_scan' };
      }

      const best = adapters.pickBestFormatOption(options, effectiveFormats, requestedLanguage);
      if (best && best.fmtMatched && best.langMatch) {
        showHud(`Selected screen: ${best.label}`, 'success');
        best.element.click();
        await sleep(900);
        return {
          ok: true,
          status: 'format_selected',
          selected: { format: best.format, language: best.language, label: best.label }
        };
      }

      // Requested format not found — return conflict so user chooses instead of silently picking wrong screen!
      showHud(`${effectiveFormats.join('/')} not found — check side panel!`, 'warn');
      return {
        ok: true,
        status: 'format_conflict',
        requested: effectiveFormats,
        requestedLanguage,
        availableFormats: options.map((o) => ({ format: o.format, language: o.language, label: o.label }))
      };
    }

    if (step === 'SCAN_THEATRES') {
      showHud(`Scanning theatres (${payload?.criteria?.formats?.length ? payload.criteria.formats.join('/') + ' • ' : ''}≤ ${payload?.criteria?.radiusKm || 5} km)...`);

      // If still on movie overview page, click Book tickets first
      const bookBtn = [...document.querySelectorAll('button, a, div[role="button"]')].find(
        (el) =>
          adapters.isVisible(el) &&
          /^(book\s+tickets?|buy\s+tickets?|view\s+showtimes)$/i.test((el.innerText || '').trim())
      );
      if (bookBtn) {
        bookBtn.click();
        await sleep(1100);
      }

      // Click requested date tile (e.g. tomorrow -> SUN 27 DEC) if visible
      if (payload?.criteria?.dateLabel && payload.criteria.dateLabel !== 'today') {
        const dRes = adapters.selectDateOnPage(payload.criteria.dateLabel);
        if (dRes?.status === 'date_selected') {
          showHud(`Selected date: ${dRes.label}`);
          await sleep(800);
        }
      }

      const theatres = adapters.scrapeTheatres(siteConfig);
      if (theatres.length === 0) {
        return {
          ok: false,
          status: 'no_theatres_visible',
          message: `No showtime listings detected yet on ${siteConfig.name}. Make sure the showtimes page for your city & screen format is visible, then click Resume.`
        };
      }

      return {
        ok: true,
        status: 'theatres_scanned',
        theatres,
        pageContext: adapters.detectLivePageContext()
      };
    }

    if (step === 'CLICK_SHOWTIME') {
      const el = adapters.findShowtimeElement(siteConfig, payload || {});
      if (!el) {
        return {
          ok: false,
          message: `Could not find ${payload?.theatreName || 'theatre'} · ${payload?.time || ''} (${payload?.format || ''}) on the page. Please click that showtime manually and press Resume.`
        };
      }
      el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' });
      el.style.outline = '3px solid #fbbf24';
      el.style.boxShadow = '0 0 12px rgba(251,191,36,0.9)';
      await sleep(250);
      showHud(`Opening ${payload?.theatreName || 'theatre'} · ${payload?.time || ''}${payload?.format ? ' · ' + payload.format : ''}...`, 'success');
      el.click();
      await sleep(600);
      // Handle BookMyShow "Terms & Conditions / Accept" popup automatically
      adapters.acceptTermsModalIfPresent();
      return { ok: true, status: 'clicked_showtime' };
    }

    if (step === 'SET_SEAT_COUNT') {
      const count = Number(payload?.ticketCount || 2);
      showHud(`Setting seat count to ${count}...`);
      adapters.acceptTermsModalIfPresent();
      await sleep(300);
      const candidates = [...document.querySelectorAll('li, button, div[role="button"]')].filter((el) => {
        if (!adapters.isVisible(el)) return false;
        return (el.innerText || '').trim() === String(count) && el.getBoundingClientRect().width <= 60;
      });
      if (candidates.length > 0) {
        candidates[0].click();
        await sleep(350);
        const confirmBtn = [...document.querySelectorAll('button, div[role="button"], a')].find(
          (el) =>
            adapters.isVisible(el) &&
            /^(select\s+seats?|confirm|continue|proceed)$/i.test((el.innerText || '').trim())
        );
        if (confirmBtn) confirmBtn.click();
        return { ok: true, status: 'seat_count_set' };
      }
      return { ok: true, status: 'seat_count_skipped' };
    }

    if (step === 'SELECT_SEATS') {
      if (adapters.detectPaymentStage(document)) {
        showHud('Ready for your review & payment!', 'success');
        return { ok: true, status: 'at_payment_review' };
      }

      // 1. Always try DOM seat map FIRST (never give up early if seats are HTML elements!)
      const seatMap = adapters.scrapeDomSeatMap(siteConfig);
      if (seatMap) {
        const selection = payload?.forcedBlock
          ? { status: 'exact_match', recommended: payload.forcedBlock, alternatives: [], conflict: null }
          : scorer.scoreAndSelectSeats(seatMap, payload?.criteria || {});

        if (selection.status === 'budget_conflict' && !payload?.allowOverride) {
          if (selection.recommended?.seats) highlightSeatElements(selection.recommended.seats);
          showHud('Budget vs seat category conflict — check side panel!', 'warn');
          return { ok: true, status: 'budget_conflict', selection };
        }

        if (!selection.recommended) {
          showHud('No matching seats found under your filters.', 'error');
          return { ok: false, status: 'no_seats', selection, message: selection.conflict?.message || 'No seats available.' };
        }

        highlightSeatElements(selection.recommended.seats);
        for (const s of selection.recommended.seats) {
          if (!s.selectorHint) continue;
          const el = document.querySelector(s.selectorHint);
          if (el) {
            el.click();
            await sleep(180);
          }
        }

        showHud(
          `Selected ${selection.recommended.seatLabels.join(', ')} · ₹${selection.recommended.pricePerTicket}/ea — review & pay manually`,
          'success'
        );

        return {
          ok: true,
          status: 'seats_selected',
          selection,
          selectedLabels: selection.recommended.seatLabels
        };
      }

      // 2. Canvas Pixel-Vision Seat Selection (for BookMyShow's HTML5 <canvas> seat map!)
      if (adapters.detectCanvasSeatMap(document)) {
        showHud('Reading canvas seat map & selecting best seats…');
        const canvasRes = await canvasSelector.attemptCanvasSeatSelection(payload?.criteria || {});
        if (canvasRes.ok) {
          const b = canvasRes.block;
          const priceNote = b.totalPrice > 0 ? ` · Total ₹${b.totalPrice}` : '';
          showHud(`Selected ${b.seatLabels.join(', ')}${priceNote} — review & pay manually!`, 'success');
          return {
            ok: true,
            status: 'seats_selected',
            selection: {
              status: 'exact_match',
              recommended: b,
              alternatives: [],
              conflict: null
            },
            selectedLabels: b.seatLabels
          };
        }

        const c = payload?.criteria || {};
        const guide = `${c.ticketCount || 2} seats • ≤ ₹${c.maxPricePerTicket || '—'}/ea • ${c.seatPosition || 'centre'}${c.seatCategories?.length ? ' / ' + c.seatCategories.join(', ') : ''}`;
        showHud(`Canvas seat map — pick: ${guide}`, 'warn');
        return {
          ok: false,
          status: 'canvas_seat_map',
          message: `Auto-selection on this canvas couldn't confirm clicks (${canvasRes.reason}). Please click ${guide} manually in the tab, then click Resume so I can verify your summary.`
        };
      }

      return {
        ok: false,
        status: 'seat_map_not_found',
        message: `Seat map is still loading or uses a custom layout on ${siteConfig.name}. Once seats are visible, click Resume.`
      };
    }

    if (step === 'PROCEED_TO_SUMMARY') {
      if (adapters.detectPaymentStage(document)) {
        showHud('Paused safely before payment — review & pay in tab.', 'success');
        return { ok: true, status: 'at_payment_review' };
      }
      // On seat-map screen ONLY, BMS labels the next-step button "Pay ₹400.00" (leads to summary/F&B screen, NOT payment charge!)
      const btn =
        adapters.queryFirstVisible(siteConfig.proceedSelectors) ||
        [...document.querySelectorAll('button, a, div[role="button"]')].find(
          (el) =>
            adapters.isVisible(el) &&
            /^(?:pay\s*(?:₹|rs\.?)\s*\d+|proceed\b|continue\b)/i.test((el.innerText || '').trim())
        );
      if (btn && !/upi|card|netbanking|wallet|complete\s*payment|confirm\s*pay|cvv|otp/i.test((btn.innerText || '').toLowerCase())) {
        btn.click();
        await sleep(900);
        showHud('Paused safely at checkout summary — please verify & pay.', 'success');
        return { ok: true, status: 'at_payment_review' };
      }
      return { ok: true, status: 'at_payment_review' };
    }

    return { ok: false, message: `Unknown step: ${step}` };
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || !message.type) return false;
    if (message.type === 'CP_CS_PING') {
      sendResponse({ ok: true, url: location.href });
      return false;
    }
    if (message.type === 'CP_CS_SHOW_STATUS') {
      showHud(message.text || '', message.variant || 'info');
      sendResponse({ ok: true });
      return false;
    }
    if (message.type === 'CP_CS_CLEAR_OVERLAY') {
      clearHud();
      sendResponse({ ok: true });
      return false;
    }
    if (message.type === 'CP_CS_EXECUTE_STEP') {
      executeStep(message.step, message.payload)
        .then((res) => sendResponse(res))
        .catch((err) => sendResponse({ ok: false, message: err?.message || 'Content script error' }));
      return true;
    }
    return false;
  });
})();
