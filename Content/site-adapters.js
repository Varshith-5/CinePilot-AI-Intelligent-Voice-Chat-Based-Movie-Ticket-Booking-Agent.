/**
 * Multi-site adapter registry for BookMyShow, District (Zomato), PVR INOX, and Cinepolis.
 * Handles:
 *  - Location / City selector detection & switching
 *  - Movie search (with Enter-key fallback & actor-hint scoring)
 *  - Language + Screen Format (2D, 3D, IMAX 2D, IMAX 3D, 4DX, Dolby Atmos, etc.) selection
 *  - Theatre scraping WITH per-showtime format & language metadata
 *  - DOM seat map scraping with improved price/section extraction
 *  - CAPTCHA / Login / Canvas seat-map detection
 */
import { SCREEN_FORMATS, SUPPORTED_LANGUAGES, matchScreenFormat } from '../shared/constants.js';
import { parseDistanceKm } from '../shared/geo.js';
import { normalizeCategory } from '../shared/seat-scorer.js';

export function detectSiteId(hostname) {
  const host = (hostname || '').toLowerCase();
  if (host.includes('bookmyshow.com')) return 'bms';
  if (host.includes('district.in')) return 'district';
  if (host.includes('pvrcinemas.com')) return 'pvrinox';
  if (host.includes('cinepolisindia.com')) return 'cinepolis';
  return 'generic';
}

export const SITE_CONFIGS = {
  bms: {
    id: 'bms',
    name: 'BookMyShow',
    cityTriggerSelectors: [
      '#inp_RegionSearch_top',
      'span[class*="city" i]',
      'div[id*="location" i]',
      'button[aria-label*="city" i]',
      'button[aria-label*="location" i]'
    ],
    cityInputSelectors: [
      'input[placeholder*="Search for your city" i]',
      'input[placeholder*="city" i]',
      'input[placeholder*="location" i]'
    ],
    searchTriggerSelectors: [
      '#4',
      '[id="4"]',
      'span[class*="search"]',
      'button[aria-label*="search" i]',
      '[data-testid*="search"]'
    ],
    searchInputSelectors: [
      'input[placeholder*="Search for Movies" i]',
      'input[placeholder*="Search" i]',
      'input[type="search"]'
    ],
    movieResultSelectors: [
      'a[href*="/movies/"]',
      'li a[href*="movies"]',
      '[data-testid*="movie"] a'
    ],
    formatFilterSelectors: [
      'ul[class*="filter" i] li',
      'div[class*="format" i] button',
      'div[class*="format" i] a',
      '[data-testid*="format"] button',
      'li[class*="format" i]',
      'a[href*="buytickets"]'
    ],
    theatreBlockSelectors: [
      '#venuelist > li.list',
      'li.list[data-name]',
      'li.list',
      '[data-testid*="venue-card"]',
      '[data-testid*="venue"]',
      'div[class*="venue-list"] > div',
      'section[class*="venue"] li'
    ],
    seatElementSelectors: [
      'a._available',
      'td.SRow1 a',
      '[data-seat-id]',
      '[data-seat]',
      'button[aria-label*="seat" i]'
    ],
    proceedSelectors: [
      '#btmcntbook',
      'a[id*="book"]',
      'button[id*="pay"]',
      'button[class*="proceed" i]'
    ]
  },
  district: {
    id: 'district',
    name: 'District (Zomato)',
    cityTriggerSelectors: [
      'button[aria-label*="location" i]',
      'button[aria-label*="city" i]',
      '[data-testid*="location"]',
      '[data-testid*="city"]'
    ],
    cityInputSelectors: [
      'input[placeholder*="city" i]',
      'input[placeholder*="location" i]',
      'input[placeholder*="area" i]'
    ],
    searchTriggerSelectors: [
      'button[aria-label*="search" i]',
      'a[href*="/search"]',
      '[data-testid*="search"]'
    ],
    searchInputSelectors: [
      'input[placeholder*="Search" i]',
      'input[type="search"]',
      'input[name*="search" i]'
    ],
    movieResultSelectors: [
      'a[href*="/movies/"]',
      '[data-testid*="movie-card"] a',
      'a[href*="movie"]'
    ],
    formatFilterSelectors: [
      '[data-testid*="format"] button',
      'button[class*="format" i]',
      'div[class*="filter" i] button'
    ],
    theatreBlockSelectors: [
      '[data-testid*="cinema-card"]',
      '[data-testid*="theatre-card"]',
      '[data-testid*="cinema"]',
      '[data-testid*="theatre"]',
      'div[class*="cinema-card" i]',
      'div[class*="theatre-card" i]',
      'div[class*="cinema" i]',
      'section[class*="theatre" i]'
    ],
    seatElementSelectors: [
      '[data-seat-id]',
      '[data-seat]',
      'button[data-row]',
      'button[aria-label*="seat" i]'
    ],
    proceedSelectors: [
      'button[class*="proceed" i]',
      'button[class*="continue" i]',
      'button[data-testid*="proceed"]'
    ]
  },
  pvrinox: {
    id: 'pvrinox',
    name: 'PVR INOX',
    cityTriggerSelectors: ['[class*="city" i]', 'button[aria-label*="city" i]', 'button[aria-label*="location" i]'],
    cityInputSelectors: ['input[placeholder*="city" i]', 'input[placeholder*="search" i]'],
    searchTriggerSelectors: ['button[aria-label*="search" i]', '.search-icon', '[data-testid*="search"]'],
    searchInputSelectors: ['input[placeholder*="Search" i]', 'input[type="search"]'],
    movieResultSelectors: ['a[href*="/movie"]', 'a[href*="/movies"]'],
    formatFilterSelectors: ['button[class*="format" i]', '[class*="experience" i] button', 'li[class*="format" i]'],
    theatreBlockSelectors: ['.cinema-list', '[class*="cinema-row"]', '[class*="theatre"]'],
    seatElementSelectors: ['[data-seat]', '.seat', 'button[aria-label*="seat" i]'],
    proceedSelectors: ['button[class*="proceed" i]', 'button[class*="pay" i]']
  },
  cinepolis: {
    id: 'cinepolis',
    name: 'Cinepolis',
    cityTriggerSelectors: ['[class*="city" i]', 'button[aria-label*="city" i]'],
    cityInputSelectors: ['input[placeholder*="city" i]', 'input[placeholder*="location" i]'],
    searchTriggerSelectors: ['button[aria-label*="search" i]', '.search-btn'],
    searchInputSelectors: ['input[placeholder*="Search" i]', 'input[type="search"]'],
    movieResultSelectors: ['a[href*="/movie"]', 'a[href*="/film"]'],
    formatFilterSelectors: ['button[class*="format" i]', '[class*="format" i] a'],
    theatreBlockSelectors: ['[class*="cinema"]', '[class*="theater"]', '[class*="theatre"]'],
    seatElementSelectors: ['[data-seat]', 'button[aria-label*="seat" i]', '.seat-available'],
    proceedSelectors: ['button[class*="proceed" i]', 'button[class*="continue" i]']
  },
  generic: {
    id: 'generic',
    name: 'Cinema Site',
    cityTriggerSelectors: ['button[aria-label*="city" i]', 'button[aria-label*="location" i]'],
    cityInputSelectors: ['input[placeholder*="city" i]', 'input[placeholder*="location" i]'],
    searchTriggerSelectors: ['button[aria-label*="search" i]', '[role="search"] button'],
    searchInputSelectors: ['input[type="search"]', 'input[placeholder*="Search" i]'],
    movieResultSelectors: ['a[href*="/movie"]', 'a[href*="/film"]'],
    formatFilterSelectors: ['button[class*="format" i]'],
    theatreBlockSelectors: ['[data-theatre]', '[data-cinema]', 'li'],
    seatElementSelectors: ['[data-seat]', 'button[aria-label*="seat" i]'],
    proceedSelectors: ['button[type="submit"]']
  }
};

export function isVisible(el) {
  if (!el || !(el instanceof Element)) return false;
  const rect = el.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return false;
  const style = window.getComputedStyle(el);
  return style.display !== 'none' && style.visibility !== 'hidden' && style.opacity !== '0';
}

export function queryFirstVisible(selectors) {
  for (const sel of selectors || []) {
    try {
      const nodes = document.querySelectorAll(sel);
      for (const n of nodes) {
        if (isVisible(n)) return n;
      }
    } catch {
      // Ignore invalid selector
    }
  }
  return null;
}

export function detectBlocker(doc = document) {
  const text = (doc.body?.innerText || '').slice(0, 6000).toLowerCase();
  const hasCaptchaFrame = Boolean(
    doc.querySelector(
      'iframe[src*="recaptcha"], iframe[src*="hcaptcha"], iframe[src*="turnstile"], iframe[src*="challenges.cloudflare"], .cf-turnstile, #challenge-form'
    )
  );
  if (
    hasCaptchaFrame ||
    /verify you are human|just a moment\.\.\.|checking your browser|captcha verification|cloudflare ray id/i.test(text)
  ) {
    return {
      type: 'captcha',
      message: 'A human verification / CAPTCHA check appeared. Please complete it in the tab, then click Resume.'
    };
  }

  const loginInputs = doc.querySelectorAll('input[type="tel"], input[placeholder*="mobile" i], input[placeholder*="otp" i], input[type="password"]');
  const visibleLogin = [...loginInputs].some((el) => isVisible(el));
  if (visibleLogin && /sign in|log in|enter otp|verify mobile|login to continue/i.test(text)) {
    return {
      type: 'login',
      message: 'Sign-in / OTP is required on this page. Please sign in manually in the tab, then click Resume.'
    };
  }

  return null;
}

export function detectCanvasSeatMap(doc = document) {
  const canvases = [...doc.querySelectorAll('canvas')].filter((c) => {
    const r = c.getBoundingClientRect();
    return r.width >= 300 && r.height >= 200;
  });
  const text = (doc.body?.innerText || '').toLowerCase();
  const onSeatPage =
    /select seats?|screen this way|recliner|prime|executive|pay\s*₹|pay rs/i.test(text) ||
    /seatlayout|seat-layout|seats/i.test(location.href);
  return onSeatPage && canvases.length > 0;
}

export function detectPaymentStage(doc = document) {
  const url = location.href.toLowerCase();
  const text = (doc.body?.innerText || '').slice(0, 6000).toLowerCase();
  const urlSignal = /payment|checkout|order-summary|booking-summary|review-booking/.test(url);
  const textSignal =
    /convenience fee|amount payable|grand total|pay using upi|credit\/debit card|booking summary|order summary/.test(text);
  return urlSignal || textSignal;
}

/**
 * Extracts canonical screen format label (e.g. "IMAX 2D", "4DX 3D", "DOLBY ATMOS", "3D", "2D") from a string.
 */
export function extractFormatFromText(text) {
  if (!text) return null;
  for (const fmt of SCREEN_FORMATS) {
    if (fmt.pattern.test(text)) return fmt.id;
  }
  return null;
}

export function extractLanguageFromText(text) {
  if (!text) return null;
  for (const lang of SUPPORTED_LANGUAGES) {
    if (new RegExp(`\\b${lang}\\b`, 'i').test(text)) return lang;
  }
  return null;
}

/**
 * Actively selects the requested city/location in a booking site's city picker modal.
 */
export function findCityModalOptions(targetCity) {
  const q = (targetCity || '').toLowerCase().trim();
  if (!q) return [];
  const aliases = [q];
  if (q === 'delhi-ncr' || q === 'delhi') aliases.push('delhi-ncr', 'delhi', 'ncr', 'new delhi');
  if (q === 'bengaluru' || q === 'bangalore') aliases.push('bengaluru', 'bangalore');
  if (q === 'gurugram' || q === 'gurgaon') aliases.push('gurugram', 'gurgaon');

  const clickable = [...document.querySelectorAll('li, button, a, div[role="button"], span')].filter(
    (el) => isVisible(el) && (el.innerText || '').trim().length >= 2 && (el.innerText || '').trim().length <= 40
  );

  const matches = [];
  for (const el of clickable) {
    const label = (el.innerText || '').replace(/\s+/g, ' ').trim();
    const lower = label.toLowerCase();
    if (aliases.some((a) => lower === a)) {
      matches.push({ el, label, score: 100 });
    } else if (aliases.some((a) => lower.includes(a))) {
      matches.push({ el, label, score: 60 });
    }
  }
  matches.sort((a, b) => b.score - a.score);
  return matches;
}

/**
 * Scrapes available screen formats (2D, 3D, IMAX 2D, IMAX 3D, 4DX, etc.) and languages
 * from language/format picker modals OR filter pills on the movie/showtimes page.
 */
export function scrapeAvailableFormatsAndLanguages(siteConfig) {
  const seen = new Map();

  const candidateEls = new Set();
  for (const sel of siteConfig.formatFilterSelectors || []) {
    try {
      document.querySelectorAll(sel).forEach((el) => {
        if (isVisible(el)) candidateEls.add(el);
      });
    } catch {
      // Ignore
    }
  }
  // Also scan dialogs/modals explicitly (BMS "Select language and format" sheet)
  document.querySelectorAll('[role="dialog"] button, [role="dialog"] a, [role="dialog"] li, [class*="bottom-sheet" i] button, [class*="modal" i] a, [class*="modal" i] button').forEach((el) => {
    if (isVisible(el)) candidateEls.add(el);
  });

  for (const el of candidateEls) {
    const raw = (el.innerText || el.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim();
    if (!raw || raw.length > 40) continue;
    const fmt = extractFormatFromText(raw);
    if (!fmt) continue;

    // Look slightly upward in DOM to infer language heading (e.g., "HINDI" -> [2D] [3D] [IMAX 2D])
    let lang = extractLanguageFromText(raw);
    if (!lang) {
      let cur = el.parentElement;
      for (let i = 0; i < 4 && cur; i++) {
        const headingText = cur.querySelector('h1, h2, h3, h4, h5, span, p')?.innerText || '';
        const foundLang = extractLanguageFromText(headingText);
        if (foundLang) {
          lang = foundLang;
          break;
        }
        cur = cur.parentElement;
      }
    }

    const key = `${lang || 'ANY'}|${fmt}`;
    if (!seen.has(key)) {
      seen.set(key, {
        key,
        format: fmt,
        language: lang,
        label: lang ? `${lang} · ${fmt}` : fmt,
        element: el
      });
    }
  }

  return [...seen.values()];
}

export function pickBestFormatOption(options, requestedFormats, requestedLanguage) {
  if (!options || options.length === 0) return null;
  const reqLang = (requestedLanguage || '').toLowerCase();

  const scored = options.map((opt) => {
    const fmtMatch = matchScreenFormat(opt.format, requestedFormats);
    const langMatch = !reqLang || !opt.language || opt.language.toLowerCase() === reqLang;
    let total = fmtMatch.score;
    if (reqLang && opt.language?.toLowerCase() === reqLang) total += 25;
    if (reqLang && opt.language && opt.language.toLowerCase() !== reqLang) total -= 40;
    return { ...opt, fmtMatched: fmtMatch.matched, fmtExact: fmtMatch.exact, langMatch, score: total };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored[0];
}

export function scrapeMovieMatches(movieQuery, actorHint, siteConfig) {
  const q = (movieQuery || '').toLowerCase().trim();
  if (!q && !actorHint) return [];
  const qTokens = q.split(/\s+/).filter((t) => t.length >= 2);
  const actorLower = (actorHint || '').toLowerCase();
  const candidates = new Set();

  for (const sel of siteConfig.movieResultSelectors) {
    try {
      document.querySelectorAll(sel).forEach((el) => candidates.add(el));
    } catch {
      // Ignore
    }
  }
  if (candidates.size === 0) {
    document.querySelectorAll('a[href]').forEach((a) => {
      if (isVisible(a) && (a.innerText || '').length >= 2 && (a.innerText || '').length <= 120) {
        candidates.add(a);
      }
    });
  }

  const scored = [];
  const seenHref = new Set();
  for (const el of candidates) {
    if (!isVisible(el)) continue;
    const href = el.href || el.closest('a')?.href || '';
    if (!href || seenHref.has(href)) continue;
    const label = (el.innerText || el.getAttribute('aria-label') || el.getAttribute('title') || '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!label) continue;
    const lower = label.toLowerCase();
    const matchedTokens = qTokens.filter((t) => lower.includes(t)).length;
    const actorHit = Boolean(actorLower && lower.includes(actorLower));
    if (matchedTokens === 0 && !actorHit && !href.toLowerCase().includes(q.replace(/\s+/g, '-'))) continue;

    seenHref.add(href);
    let score = matchedTokens * 30;
    if (q && lower === q) score += 60;
    else if (q && lower.startsWith(q)) score += 30;
    else if (q && new RegExp(`\\b${q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(lower)) score += 20;
    if (actorHit) score += 18;
    if (href.toLowerCase().includes('/movies/')) score += 15;
    scored.push({ label: label.slice(0, 80), href, score, element: el });
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, 8);
}

/**
 * Parses 12h ("7:15 PM", "07:15PM", "7.15 p.m.") or 24h ("19:30") showtime strings
 * into a canonical "07:15 PM" format.
 */
export function normalizeShowTime(raw) {
  if (!raw) return null;
  const s = String(raw).replace(/\./g, ':').replace(/:\s*([ap])\s*:\s*m:?/gi, ' $1M').trim();
  const m12 = s.match(/\b(0?[1-9]|1[0-2])[:.](\d{2})\s*([AP]M)\b/i);
  if (m12) {
    const hh = String(parseInt(m12[1], 10)).padStart(2, '0');
    const mm = m12[2];
    const ap = m12[3].toUpperCase();
    return `${hh}:${mm} ${ap}`;
  }
  const m24 = s.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/);
  if (m24) {
    const h24 = parseInt(m24[1], 10);
    const mm = m24[2];
    const ap = h24 >= 12 ? 'PM' : 'AM';
    const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
    return `${String(h12).padStart(2, '0')}:${mm} ${ap}`;
  }
  return null;
}

/**
 * Checks whether a showtime button/pill is sold out, lapsed, or disabled.
 */
function inspectShowtimeAvailability(el) {
  const parent = el.parentElement;
  const cls = `${el.className || ''} ${parent?.className || ''}`.toLowerCase();
  const ariaDis = el.getAttribute('aria-disabled') === 'true' || el.disabled === true;
  const dataAvail = (el.getAttribute('data-availability') || '').toLowerCase();
  const dataDown = (el.getAttribute('data-is-down') || '').toLowerCase();
  const txt = `${el.innerText || ''} ${el.getAttribute('title') || ''} ${el.getAttribute('aria-label') || ''}`.toLowerCase();
  const style = window.getComputedStyle(el);

  const soldOut =
    ariaDis ||
    dataAvail === '0' ||
    dataAvail === 'sold' ||
    dataDown === 'true' ||
    style.pointerEvents === 'none' ||
    style.cursor === 'not-allowed' ||
    /\b(_sold|sold-out|soldout|housefull|house-full|unavailable|_lapsed|lapsed|disabled)\b/.test(cls) ||
    /\b(sold\s*out|house\s*full|lapsed|not\s+available)\b/.test(txt);

  const fillingFast = /\b(_filling|filling-fast|fast-filling|almost-full)\b/.test(cls) || /\b(filling\s*fast|almost\s*full)\b/.test(txt);
  return { available: !soldOut, soldOut, fillingFast };
}

/**
 * Extracts per-category prices from BookMyShow's data-cat-popup JSON or data-price attributes.
 */
function extractShowtimePrices(el, fallbackMinPrice) {
  const categoryPrices = {};
  let minPrice = null;
  let maxPrice = null;

  const popupAttr = el.getAttribute('data-cat-popup');
  if (popupAttr) {
    try {
      const parsed = JSON.parse(popupAttr);
      const list = Array.isArray(parsed) ? parsed : [];
      const vals = [];
      for (const item of list) {
        const p = Math.round(parseFloat(String(item.price || '').replace(/[^\d.]/g, '')));
        if (Number.isFinite(p) && p > 0) {
          const cat = normalizeCategory(item.desc || item.name || '');
          const avail = String(item.avail || item.availability || 'Y').toUpperCase();
          if (avail !== 'N' && avail !== '0') {
            if (!categoryPrices[cat] || p < categoryPrices[cat]) categoryPrices[cat] = p;
            vals.push(p);
          }
        }
      }
      if (vals.length) {
        minPrice = Math.min(...vals);
        maxPrice = Math.max(...vals);
      }
    } catch {
      // Ignore malformed popup JSON
    }
  }

  if (minPrice === null) {
    const attrPrice = parseInt(
      el.getAttribute('data-price') || el.getAttribute('data-min-price') || '',
      10
    );
    if (Number.isFinite(attrPrice) && attrPrice > 0) minPrice = attrPrice;
    else {
      const inlineMatch = (el.innerText || '').match(/(?:₹|rs\.?)\s*(\d{2,4})/i);
      if (inlineMatch) minPrice = parseInt(inlineMatch[1], 10);
      else minPrice = fallbackMinPrice;
    }
  }

  return { minPrice, maxPrice, categoryPrices };
}

/**
 * Removes giant ancestor containers that wrap multiple child theatre blocks.
 * Ensures every returned block represents exactly ONE theatre venue.
 */
function filterLeafTheatreBlocks(candidates) {
  const unique = [...new Set(candidates)].filter((el) => isVisible(el));
  const withTimes = unique.filter((el) => {
    const txt = el.innerText || '';
    return /\b(?:0?[1-9]|1[0-2]|1\d|2[0-3])[:.](?:[0-5]\d)\s*(?:AM|PM)?\b/i.test(txt);
  });

  // Drop any element that strictly contains another candidate block with showtimes
  return withTimes.filter((el) => !withTimes.some((other) => other !== el && el.contains(other)));
}

/**
 * Looks at a showtime element's ancestors/preceding sibling headings for a format label
 * (e.g. "IMAX 2D", "DOLBY ATMOS", "4DX", "LASER") when the pill itself only shows "06:30 PM".
 */
function detectContextualFormat(el, venueBlock) {
  let cur = el;
  for (let i = 0; i < 4 && cur && cur !== venueBlock; i++) {
    // Check preceding sibling header inside the same group
    let prev = cur.previousElementSibling;
    for (let s = 0; s < 2 && prev; s++) {
      const t = (prev.innerText || '').replace(/\s+/g, ' ').trim();
      if (t.length >= 2 && t.length <= 36 && !/\d{1,2}:\d{2}/.test(t)) {
        const f = extractFormatFromText(t);
        if (f) return f;
      }
      prev = prev.previousElementSibling;
    }
    const clsFmt = extractFormatFromText(
      `${cur.getAttribute?.('data-format') || ''} ${cur.getAttribute?.('data-screen') || ''} ${cur.getAttribute?.('data-cat') || ''}`
    );
    if (clsFmt) return clsFmt;
    cur = cur.parentElement;
  }
  return null;
}

const NOISE_BADGE_LINES = /^(?:cancellation\s+available|non-?cancellable|visited|m-?ticket|food\s*&\s*beverage|f&b|available|fast\s+filling|filling\s+fast|almost\s+full|sold\s+out|subtitles|subtitle|eng|info|mark\s+favourite.*|sort\s+by|preferred\s+time|price\s+range|other\s+filters|recliners?|laser|dolby|4k|atmos|screen\s*\d*)$/i;

function countDistinctTimes(text) {
  if (!text) return 0;
  const matches = String(text).match(/\b(?:0?[1-9]|1[0-2]|1\d|2[0-3])[:.](?:[0-5]\d)\s*(?:AM|PM)?\b/gi) || [];
  const normSet = new Set();
  for (const m of matches) {
    const norm = normalizeShowTime(m);
    if (norm) normSet.add(norm);
  }
  return normSet.size;
}

/**
 * Finds all visible showtime pill elements across BOTH legacy <a>/<button> layouts
 * AND modern React/styled-components <div> pill boxes (like BookMyShow 2025/2026 UI:
 * "[ 11:15 AM / RECLINERS ]").
 */
export function findShowtimePillElements(scope = document) {
  const candidates = [];
  const nodes = scope.querySelectorAll('a, button, [role="button"], div, span');

  for (const el of nodes) {
    if (!isVisible(el)) continue;
    const text = (el.innerText || '').replace(/\s+/g, ' ').trim();
    if (text.length < 4 || text.length > 48) continue;
    // Skip runtime / date / metadata strings
    if (/\b(?:runtime|hrs?|mins?|\dh\s*\d+m|dec|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov)\b/i.test(text)) continue;

    const norm = normalizeShowTime(text);
    if (!norm) continue;
    if (countDistinctTimes(text) !== 1) continue;

    const rect = el.getBoundingClientRect();
    if (rect.width < 42 || rect.width > 260 || rect.height < 22 || rect.height > 100) continue;

    // Must be clickable OR a compact bordered pill box
    const tag = el.tagName.toLowerCase();
    const style = window.getComputedStyle(el);
    const hasBorder =
      parseFloat(style.borderTopWidth || '0') >= 1 ||
      parseFloat(style.borderLeftWidth || '0') >= 1 ||
      parseFloat(style.borderBottomWidth || '0') >= 1;
    const isInteractive =
      tag === 'a' ||
      tag === 'button' ||
      el.getAttribute('role') === 'button' ||
      style.cursor === 'pointer' ||
      hasBorder;
    if (!isInteractive) continue;

    candidates.push({ el, rect, area: rect.width * rect.height, hasBorder, isInteractive, tag });
  }

  // Prefer the outermost bordered/interactive single-showtime pill wrapper so
  // "[ 11:15 AM \n RECLINERS ]" stays intact instead of picking the inner "11:15 AM" span.
  return candidates
    .filter((item) => {
      return !candidates.some(
        (other) =>
          other !== item &&
          other.el.contains(item.el) &&
          (other.hasBorder || other.tag === 'a' || other.tag === 'button' || other.el.getAttribute('role') === 'button')
      );
    })
    .map((item) => item.el);
}

/**
 * Extracts the clean theatre name from a venue card container, skipping
 * badges like "Cancellation available", "Visited", "M-Ticket", and showtimes.
 */
function extractCleanVenueName(block) {
  const attrName = block.getAttribute('data-name') || block.getAttribute('data-venue-name') || '';
  if (attrName && attrName.trim().length >= 3) return attrName.trim().slice(0, 95);

  const heading = block.querySelector(
    'a.__venue-name, [data-testid*="venue-name"], [data-testid*="cinema-name"], h2, h3, h4, [class*="venue-name" i], [class*="cinema-name" i]'
  );
  if (heading) {
    const hText = (heading.innerText || '').replace(/\s+/g, ' ').trim();
    if (hText.length >= 3 && !countDistinctTimes(hText) && !NOISE_BADGE_LINES.test(hText)) {
      return hText.slice(0, 95);
    }
  }

  // Scan visible lines BEFORE the first showtime string
  const lines = (block.innerText || '')
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  for (const line of lines) {
    if (countDistinctTimes(line) > 0) break;
    if (line.length < 3 || line.length > 95) continue;
    if (NOISE_BADGE_LINES.test(line)) continue;
    if (/^(?:mark\s+favourite|unable\s+to\s+find|movie\s+runtime|ua\d+)/i.test(line)) continue;
    return line;
  }
  return '';
}

/**
 * Groups discovered showtime pills into single-theatre cards even when
 * the site uses obfuscated styled-components class names (no li.list, no <a>/<button>).
 */
function groupPillsIntoVenueCards(pills) {
  const groups = new Map(); // cardEl -> pill[]

  for (const pill of pills) {
    let chosenCard = null;
    let cur = pill.parentElement;

    for (let depth = 0; depth < 8 && cur && cur !== document.body; depth++) {
      const txt = cur.innerText || '';
      const lower = txt.toLowerCase();
      // Never climb into the whole page wrapper holding filter bars / movie title / footer
      if (
        lower.includes('mark favourite cinemas') ||
        lower.includes('unable to find what you are looking') ||
        (lower.includes('preferred time') && lower.includes('sort by')) ||
        cur.querySelector('h1')
      ) {
        break;
      }

      const candidateName = extractCleanVenueName(cur);
      const rect = cur.getBoundingClientRect();
      if (
        candidateName &&
        candidateName.length >= 4 &&
        rect.height <= 460 &&
        txt.length <= 1600
      ) {
        // Also ensure we haven't climbed across TWO sibling theatre cards:
        const timeTextLines = txt.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
        const cancellationCount = timeTextLines.filter((l) => /^cancellation\s+available$/i.test(l) || /^non-?cancellable$/i.test(l)).length;
        if (cancellationCount <= 1) {
          chosenCard = cur;
          break;
        }
        break;
      }
      cur = cur.parentElement;
    }

    if (chosenCard) {
      if (!groups.has(chosenCard)) groups.set(chosenCard, []);
      groups.get(chosenCard).push(pill);
    }
  }

  return groups;
}

/**
 * Also checks BMS colour cues (green = available, orange = fast filling, grey = sold out).
 */
function inspectShowtimeAvailabilityEnhanced(el) {
  const base = inspectShowtimeAvailability(el);
  if (base.soldOut) return base;

  const style = window.getComputedStyle(el);
  const borderColor = (style.borderTopColor || style.color || '').match(/\d+/g);
  if (borderColor && borderColor.length >= 3) {
    const [r, g, b] = borderColor.map(Number);
    // Orange/amber border -> filling fast
    if (r > 190 && g > 100 && g < 185 && b < 80) {
      return { available: true, soldOut: false, fillingFast: true };
    }
    // Very neutral muted grey border AND grey text -> often disabled/sold-out pill
    const txtRgb = (style.color || '').match(/\d+/g);
    if (txtRgb && txtRgb.length >= 3) {
      const [tr, tg, tb] = txtRgb.map(Number);
      const isBorderGrey = Math.abs(r - g) < 12 && Math.abs(g - b) < 12 && r > 150;
      const isTextGrey = Math.abs(tr - tg) < 12 && Math.abs(tg - tb) < 12 && tr > 140;
      if (isBorderGrey && isTextGrey && r < 230) {
        return { available: false, soldOut: true, fillingFast: false };
      }
    }
  }
  return base;
}

/**
 * Clicks BMS / District post-showtime "Accept" / "Agree" T&C popup if visible.
 */
export function acceptTermsModalIfPresent() {
  const btns = [...document.querySelectorAll('button, a, div[role="button"], span')].filter(
    (el) =>
      isVisible(el) &&
      /^(accept|agree|i\s+agree|okay|ok|got\s+it|continue)$/i.test((el.innerText || '').trim())
  );
  // Prefer buttons inside a dialog/modal
  const inModal = btns.find((b) => b.closest('[role="dialog"], [class*="modal" i], #modal-root, [class*="popup" i]')) || btns[0];
  if (inModal && inModal.getBoundingClientRect().width <= 260) {
    inModal.click();
    return true;
  }
  return false;
}

/**
 * Clicks a date tile in the top date strip (e.g. "SAT 26 DEC", "SUN 27 DEC", "tomorrow").
 */
export function selectDateOnPage(dateLabel) {
  if (!dateLabel) return { ok: true, status: 'date_skipped' };
  const lower = String(dateLabel).toLowerCase().trim();
  const now = new Date();
  let targetDate = null;

  if (lower === 'today') targetDate = now;
  else if (lower === 'tomorrow') {
    targetDate = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  } else {
    const dayNames = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
    const dayIdx = dayNames.indexOf(lower);
    if (dayIdx >= 0) {
      const diff = (dayIdx - now.getDay() + 7) % 7;
      targetDate = new Date(now.getTime() + diff * 24 * 60 * 60 * 1000);
    }
  }
  if (!targetDate) return { ok: true, status: 'date_skipped' };

  const dayNum = String(targetDate.getDate()).padStart(2, '0');
  const dayNumShort = String(targetDate.getDate());
  const months = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
  const monStr = months[targetDate.getMonth()];

  const tiles = [...document.querySelectorAll('a, button, li, div[role="button"], div')].filter((el) => {
    if (!isVisible(el)) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 32 || r.width > 95 || r.height < 42 || r.height > 110 || r.top > 360) return false;
    const t = (el.innerText || '').replace(/\s+/g, ' ').trim().toUpperCase();
    return t.includes(monStr) && (t.includes(` ${dayNum} `) || t.includes(` ${dayNumShort} `) || t.startsWith(`${dayNum} `) || new RegExp(`\\b0?${dayNumShort}\\b`).test(t));
  });

  if (tiles.length > 0) {
    // Pick the outermost tile for that date
    const tile = tiles.find((t) => !tiles.some((o) => o !== t && o.contains(t))) || tiles[0];
    tile.click();
    return { ok: true, status: 'date_selected', label: `${dayNum} ${monStr}` };
  }
  return { ok: true, status: 'date_not_found' };
}

/**
 * Extracts current movie title & city from the live page so Resume works even if criteria were incomplete.
 */
export function detectLivePageContext() {
  const h1 = (document.querySelector('h1')?.innerText || '').replace(/\s+/g, ' ').trim();
  const titleMatch = h1.replace(/\s*-\s*\([^)]+\)\s*$/, '').trim();
  const langMatch = extractLanguageFromText(h1);
  const urlCityMatch = location.pathname.match(/\/buytickets\/[^/]+-([a-z-]+)\//i) ||
    location.pathname.match(/\/movies-([a-z-]+)/i);
  return {
    movieTitle: titleMatch || null,
    language: langMatch || null,
    urlCitySlug: urlCityMatch ? urlCityMatch[1] : null
  };
}

/**
 * Extracts theatre listings, inline distance badges, exact availability, BMS popup category prices,
 * recliner pill tags, and per-showtime format/language metadata — works on BOTH legacy <a>/<button>
 * AND modern React/styled-components <div> pill layouts!
 */
export function scrapeTheatres(siteConfig) {
  const pageTitleText = document.querySelector('h1, [class*="movie-name" i], [data-testid*="movie-title"]')?.innerText || '';
  const filterStripText = [...document.querySelectorAll('div, button, span')]
    .filter((el) => {
      if (!isVisible(el)) return false;
      const r = el.getBoundingClientRect();
      return r.top < 360 && (el.innerText || '').length < 30;
    })
    .map((el) => (el.innerText || '').trim())
    .find((t) => /(?:hindi|english|tamil|telugu|kannada|malayalam|punjabi|bengali|marathi)\s*-\s*(?:2d|3d|4dx|imax)/i.test(t)) || '';

  const pageTitleFormat = extractFormatFromText(filterStripText) || extractFormatFromText(pageTitleText);
  const pageTitleLang = extractLanguageFromText(filterStripText) || extractLanguageFromText(pageTitleText);

  let cardToPills = new Map();

  // Strategy 1: Known site-specific venue block selectors
  for (const sel of siteConfig.theatreBlockSelectors) {
    try {
      const raw = [...document.querySelectorAll(sel)].filter((el) => isVisible(el));
      const leaves = filterLeafTheatreBlocks(raw);
      if (leaves.length >= 1) {
        leaves.forEach((leaf) => {
          const pills = findShowtimePillElements(leaf);
          if (pills.length > 0) cardToPills.set(leaf, pills);
        });
        if (cardToPills.size > 0) break;
      }
    } catch {
      // Ignore
    }
  }

  // Strategy 2: Universal pill-first React/styled-components discovery (handles BMS 2025/2026 UI!)
  if (cardToPills.size === 0) {
    const allPills = findShowtimePillElements(document);
    if (allPills.length > 0) {
      cardToPills = groupPillsIntoVenueCards(allPills);
    }
  }

  const results = [];
  const seenVenues = new Set();
  let idx = 0;

  for (const [block, showtimeEls] of cardToPills.entries()) {
    const rawText = (block.innerText || '').replace(/\s+/g, ' ').trim();
    if (rawText.length < 10) continue;

    const name = extractCleanVenueName(block);
    if (!name || name.length < 3) continue;
    const venueKey = name.toLowerCase();
    if (seenVenues.has(venueKey)) continue;
    seenVenues.add(venueKey);

    const distanceKm = parseDistanceKm(rawText);
    const venueFormat = extractFormatFromText(name) || pageTitleFormat || extractFormatFromText(rawText) || null;
    const venueLang = extractLanguageFromText(name) || pageTitleLang || extractLanguageFromText(rawText) || null;

    const priceMatches = [...rawText.matchAll(/(?:₹|rs\.?)\s*(\d{2,4})/gi)].map((m) => parseInt(m[1], 10));
    const fallbackMinPrice = priceMatches.length ? Math.min(...priceMatches) : null;
    const fallbackMaxPrice = priceMatches.length ? Math.max(...priceMatches) : null;

    const showtimes = [];
    const seenShowKeys = new Set();

    showtimeEls.forEach((el, sIdx) => {
      const label = (el.innerText || '').replace(/\s+/g, ' ').trim();
      const timeOnly = normalizeShowTime(label);
      if (!timeOnly) return;

      const attrMeta = [
        el.getAttribute('data-format'),
        el.getAttribute('data-screen'),
        el.getAttribute('data-cat'),
        el.getAttribute('title'),
        el.getAttribute('aria-label'),
        label
      ]
        .filter(Boolean)
        .join(' ');
      const contextFmt = detectContextualFormat(el, block);
      const format = extractFormatFromText(attrMeta) || contextFmt || venueFormat || '2D';
      const language = extractLanguageFromText(attrMeta) || venueLang || null;
      const hasRecliner = /\brecliners?\b/i.test(label) || /\brecliners?\b/i.test(attrMeta);

      const dedupeKey = `${timeOnly}|${format}`;
      if (seenShowKeys.has(dedupeKey)) return;
      seenShowKeys.add(dedupeKey);

      const availInfo = inspectShowtimeAvailabilityEnhanced(el);
      const priceInfo = extractShowtimePrices(el, fallbackMinPrice);

      const showKey = `cp-show-${idx}-${sIdx}`;
      el.setAttribute('data-cp-show-key', showKey);
      showtimes.push({
        showKey,
        time: timeOnly,
        format,
        language,
        label,
        href: el.href || null,
        available: availInfo.available,
        soldOut: availInfo.soldOut,
        fillingFast: availInfo.fillingFast,
        hasRecliner,
        minPrice: priceInfo.minPrice,
        maxPrice: priceInfo.maxPrice,
        categoryPrices: priceInfo.categoryPrices
      });
    });

    if (showtimes.length === 0) continue;
    const allMinPrices = showtimes.map((s) => s.minPrice).filter((p) => typeof p === 'number' && p > 0);
    const allMaxPrices = showtimes.map((s) => s.maxPrice || s.minPrice).filter((p) => typeof p === 'number' && p > 0);

    results.push({
      id: `theatre-${idx}`,
      name,
      distanceKm,
      minPrice: allMinPrices.length ? Math.min(...allMinPrices) : fallbackMinPrice,
      maxPrice: allMaxPrices.length ? Math.max(...allMaxPrices) : fallbackMaxPrice,
      formats: [...new Set(showtimes.map((s) => s.format).filter(Boolean))],
      hasRecliner: showtimes.some((s) => s.hasRecliner),
      language: venueLang,
      showtimes
    });
    idx += 1;
  }

  return results;
}

/**
 * Re-locates a showtime DOM element safely even if React re-rendered and cleared data-cp-show-key.
 */
export function findShowtimeElement(siteConfig, { showKey, theatreName, time, format }) {
  if (showKey) {
    const direct = document.querySelector(`[data-cp-show-key="${showKey}"]`);
    if (direct && isVisible(direct)) return direct;
  }

  // Re-scrape live DOM and match by theatre name + normalized time + format
  const fresh = scrapeTheatres(siteConfig);
  const tTarget = (theatreName || '').toLowerCase();
  const tTokens = tTarget.split(/[^a-z0-9]+/).filter((w) => w.length >= 2);
  const normTime = normalizeShowTime(time || '');
  const fmtTarget = (format || '').toUpperCase();

  let bestTheatre = null;
  let bestScore = -1;
  for (const t of fresh) {
    const nameLow = t.name.toLowerCase();
    let score = 0;
    if (tTarget && nameLow === tTarget) score += 100;
    else if (tTarget && (nameLow.includes(tTarget) || tTarget.includes(nameLow))) score += 60;
    score += tTokens.filter((w) => nameLow.includes(w)).length * 15;
    if (score > bestScore) {
      bestScore = score;
      bestTheatre = t;
    }
  }
  if (!bestTheatre || bestScore < 15) return null;

  const matchingShow =
    bestTheatre.showtimes.find((s) => s.available && s.time === normTime && (!fmtTarget || s.format.toUpperCase() === fmtTarget)) ||
    bestTheatre.showtimes.find((s) => s.available && s.time === normTime) ||
    bestTheatre.showtimes.find((s) => s.time === normTime);

  return matchingShow ? document.querySelector(`[data-cp-show-key="${matchingShow.showKey}"]`) : null;
}

/**
 * Extracts a structured DOM seat map when seats are rendered as HTML elements.
 */
export function scrapeDomSeatMap(siteConfig) {
  let seatEls = [];
  for (const sel of siteConfig.seatElementSelectors) {
    try {
      const found = [...document.querySelectorAll(sel)].filter((el) => isVisible(el));
      if (found.length >= 6) {
        seatEls = found;
        break;
      }
    } catch {
      // Ignore
    }
  }

  if (seatEls.length < 6) return null;

  const parsedSeats = [];
  seatEls.forEach((el, idx) => {
    const rect = el.getBoundingClientRect();
    const idAttr =
      el.getAttribute('data-seat-id') ||
      el.getAttribute('data-seat') ||
      el.getAttribute('aria-label') ||
      el.getAttribute('id') ||
      '';
    const rowAttr = el.getAttribute('data-row') || el.closest('[data-row]')?.getAttribute('data-row') || '';
    const numAttr = el.getAttribute('data-col') || el.getAttribute('data-number') || (el.innerText || '').trim();
    const sectionEl = el.closest('[data-section], [data-category], [data-tier], section, tbody');
    let sectionName =
      el.getAttribute('data-category') ||
      el.getAttribute('data-section') ||
      sectionEl?.getAttribute('data-category') ||
      sectionEl?.getAttribute('data-section') ||
      sectionEl?.querySelector('th, h3, h4, [class*="category" i], [class*="price" i]')?.innerText ||
      '';

    // Look at preceding sibling header row in table-based BMS layouts
    if (!sectionName) {
      let prevTr = el.closest('tr')?.previousElementSibling;
      for (let step = 0; step < 5 && prevTr; step++) {
        const txt = (prevTr.innerText || '').trim();
        if (/(?:₹|rs\.?)\s*\d{2,4}/i.test(txt)) {
          sectionName = txt;
          break;
        }
        prevTr = prevTr.previousElementSibling;
      }
    }
    if (!sectionName) sectionName = 'Executive';

    const priceRaw =
      el.getAttribute('data-price') ||
      el.getAttribute('data-ticket-price') ||
      el.getAttribute('dt-price') ||
      sectionEl?.getAttribute('data-price') ||
      (sectionName.match(/(?:₹|rs\.?)\s*(\d{2,4}(?:\.\d{1,2})?)/i) || [])[1] ||
      '0';
    const price = Math.round(parseFloat(String(priceRaw).replace(/[^\d.]/g, '')) || 0);

    const classStr = `${el.className || ''} ${el.getAttribute('aria-disabled') || ''} ${el.getAttribute('data-status') || ''}`.toLowerCase();
    const disabled =
      el.disabled ||
      el.getAttribute('aria-disabled') === 'true' ||
      /\b(booked|sold|blocked|occupied|reserved|unavailable|_blocked)\b/.test(classStr);

    const cpSeatKey = `cp-seat-${idx}`;
    el.setAttribute('data-cp-seat-key', cpSeatKey);

    let rowLabel = rowAttr;
    if (!rowLabel && idAttr) {
      const m = idAttr.match(/\b([A-Z]{1,2})\s*-?\s*\d{1,2}\b/);
      if (m) rowLabel = m[1];
    }
    if (!rowLabel) rowLabel = `R${Math.round(rect.top / 28)}`;

    const number = parseInt(String(numAttr).replace(/\D+/g, ''), 10) || idx + 1;
    parsedSeats.push({
      id: `${rowLabel}${number}`,
      rowLabel,
      number,
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
      available: !disabled,
      sectionName: sectionName.replace(/\s+/g, ' ').trim().slice(0, 48),
      category: normalizeCategory(sectionName),
      price,
      selectorHint: `[data-cp-seat-key="${cpSeatKey}"]`
    });
  });

  const byRow = new Map();
  for (const s of parsedSeats) {
    if (!byRow.has(s.rowLabel)) byRow.set(s.rowLabel, []);
    byRow.get(s.rowLabel).push(s);
  }

  const rows = [...byRow.entries()]
    .map(([rowLabel, seats]) => {
      seats.sort((a, b) => a.x - b.x || a.number - b.number);
      const gaps = [];
      for (let i = 0; i < seats.length - 1; i++) {
        gaps.push(seats[i + 1].x - seats[i].x);
      }
      gaps.sort((a, b) => a - b);
      const medianGap = gaps.length ? gaps[Math.floor(gaps.length / 2)] : 32;
      seats.forEach((s, i) => {
        s.colIndex = i;
        if (i < seats.length - 1) {
          s.isAisleGapAfter = seats[i + 1].x - s.x > medianGap * 1.45;
        }
      });
      const avgY = seats.reduce((a, b) => a + b.y, 0) / seats.length;
      return {
        rowLabel,
        avgY,
        sectionName: seats[0].sectionName,
        category: seats[0].category,
        price: seats[0].price,
        seats
      };
    })
    .sort((a, b) => a.avgY - b.avgY);

  let screenSide = 'bottom';
  const screenEl = [...document.querySelectorAll('div, span, p')].find(
    (el) => isVisible(el) && /\bscreen(?:\s+this\s+way)?\b/i.test((el.innerText || '').trim()) && (el.innerText || '').length < 40
  );
  if (screenEl && rows.length > 1) {
    const sy = screenEl.getBoundingClientRect().top;
    if (sy < rows[0].avgY) screenSide = 'top';
  }

  return { rows, screenSide };
}
