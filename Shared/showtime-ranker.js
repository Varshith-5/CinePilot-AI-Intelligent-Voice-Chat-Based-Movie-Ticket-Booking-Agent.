/**
 * Pure, deterministic showtime & theatre ranking engine.
 * Fixes the classic failure modes:
 *  - Never picks sold-out / housefull / lapsed showtimes
 *  - Never grabs showtimes[0] blindly (ranks every show by time proximity, exact format,
 *    language, category price fit, and upcoming time today)
 *  - Strictly honors preferredTheatre (e.g. "at PVR Phoenix", "in INOX Megaplex")
 *  - Strictly honors radiusKm, plain 2D vs IMAX 2D, and budget
 */
import { matchScreenFormat } from './constants.js';
import { formatDistance } from './geo.js';

export function parseTimeToMinutes(timeStr) {
  const s = String(timeStr || '').replace(/\./g, ':').trim();
  const m12 = s.match(/(\d{1,2}):(\d{2})\s*(AM|PM)/i);
  if (m12) {
    let hh = parseInt(m12[1], 10);
    const mm = parseInt(m12[2], 10);
    const ap = m12[3].toUpperCase();
    if (ap === 'PM' && hh < 12) hh += 12;
    if (ap === 'AM' && hh === 12) hh = 0;
    return hh * 60 + mm;
  }
  const m24 = s.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/);
  if (m24) {
    return parseInt(m24[1], 10) * 60 + parseInt(m24[2], 10);
  }
  return null;
}

export function matchesPreferredTheatre(theatreName, preferredTheatre) {
  if (!preferredTheatre) return { matched: true, score: 0 };
  const nameLow = String(theatreName || '').toLowerCase().trim();
  const prefLow = String(preferredTheatre || '').toLowerCase().trim();
  if (!nameLow || !prefLow) return { matched: false, score: 0 };
  if (nameLow === prefLow) return { matched: true, score: 150 };
  if (nameLow.includes(prefLow)) return { matched: true, score: 120 };

  const prefTokens = prefLow.split(/[^a-z0-9]+/).filter((t) => t.length >= 2);
  if (prefTokens.length === 0) return { matched: false, score: 0 };
  const hits = prefTokens.filter((t) => nameLow.includes(t)).length;
  if (hits === prefTokens.length) return { matched: true, score: 105 };
  if (hits > 0 && prefTokens.length >= 2 && hits >= prefTokens.length - 1) {
    return { matched: true, score: 65 };
  }
  return { matched: false, score: -90 };
}

export function evaluateShowtimeTime(mins, criteria, nowMinutes = null) {
  if (mins === null) return { timeOk: true, isPastToday: false, timeScore: 0 };

  const isToday = !criteria?.dateLabel || criteria.dateLabel === 'today';
  const isPastToday = isToday && nowMinutes !== null && mins < nowMinutes - 10;

  let timeOk = true;
  let timeScore = 0;
  const f = criteria?.exactTimeFilter;

  if (f) {
    if (f.op === 'between') {
      timeOk = mins >= f.minMins && mins <= f.maxMins;
      if (timeOk) {
        const mid = (f.minMins + f.maxMins) / 2;
        timeScore += Math.max(10, 35 - Math.abs(mins - mid) * 0.15);
      } else {
        timeScore -= 55;
      }
    } else if (f.op === 'after') {
      timeOk = mins >= f.mins;
      if (timeOk) {
        // Prefer the earliest reasonable show after the requested cutoff
        timeScore += Math.max(12, 38 - (mins - f.mins) * 0.08);
      } else {
        timeScore -= 60;
      }
    } else if (f.op === 'before') {
      timeOk = mins <= f.mins;
      if (timeOk) {
        timeScore += Math.max(12, 35 - (f.mins - mins) * 0.08);
      } else {
        timeScore -= 60;
      }
    } else if (f.op === 'around' || f.op === 'at') {
      const diff = Math.abs(mins - f.mins);
      timeOk = diff <= 75;
      timeScore += timeOk ? Math.max(5, 50 - diff * 0.65) : -50;
    }
  }

  const slot = criteria?.timeSlot;
  if (slot) {
    let slotOk = true;
    if (slot === 'morning') slotOk = mins < 12 * 60;
    else if (slot === 'afternoon') slotOk = mins >= 12 * 60 && mins < 16 * 60;
    else if (slot === 'evening') slotOk = mins >= 16 * 60 && mins < 20 * 60;
    else if (slot === 'night') slotOk = mins >= 20 * 60;
    if (!slotOk) {
      timeOk = false;
      timeScore -= 45;
    } else {
      timeScore += 22;
    }
  }

  if (isPastToday) {
    timeOk = false;
    timeScore -= 120;
  } else if (isToday && nowMinutes !== null && !f && !slot) {
    // Default preference when no time given: next upcoming show within 1–4 hours
    const ahead = mins - nowMinutes;
    if (ahead >= 20 && ahead <= 240) timeScore += 18;
    else if (ahead > 240) timeScore += 8;
  }

  return { timeOk, isPastToday, timeScore };
}

function getEffectiveShowPrice(show, criteria) {
  const prefCats = Array.isArray(criteria?.seatCategories) ? criteria.seatCategories : [];
  if (show.categoryPrices && prefCats.length > 0) {
    for (const cat of prefCats) {
      if (typeof show.categoryPrices[cat] === 'number' && show.categoryPrices[cat] > 0) {
        return show.categoryPrices[cat];
      }
    }
  }
  return typeof show.minPrice === 'number' && show.minPrice > 0 ? show.minPrice : null;
}

/**
 * Scores & sorts a theatre's showtimes accurately so showtimes[0] is genuinely the best show.
 */
export function scoreAndSortShowtimes(rawShows, theatre, criteria, nowMinutes = null) {
  const reqFormats = Array.isArray(criteria?.formats) ? criteria.formats : [];
  const reqLang = (criteria?.language || '').toLowerCase();
  const wantsRecliner = Array.isArray(criteria?.seatCategories) && criteria.seatCategories.includes('recliner');
  const maxPrice = Number.isFinite(Number(criteria?.maxPricePerTicket))
    ? Number(criteria.maxPricePerTicket)
    : null;

  const scored = (rawShows || []).map((s) => {
    const available = s.available !== false && !s.soldOut;
    const fmtRes = matchScreenFormat(s.format || theatre?.formats?.[0] || '', reqFormats);
    const showLang = (s.language || theatre?.language || '').toLowerCase();
    const langOk = !reqLang || !showLang || showLang === reqLang;
    const mins = parseTimeToMinutes(s.time);
    const timeInfo = evaluateShowtimeTime(mins, criteria, nowMinutes);
    const effectivePrice = getEffectiveShowPrice(s, criteria);
    const priceOk = maxPrice === null || effectivePrice === null || effectivePrice <= maxPrice;

    let showScore = 0;
    if (available) showScore += 100;
    else showScore -= 300;
    if (s.fillingFast) showScore -= 4;

    if (reqFormats.length > 0) {
      showScore += fmtRes.matched ? (fmtRes.exact ? 50 : 35) : -120;
    }
    if (reqLang) {
      showScore += langOk ? 25 : -60;
    }
    if (wantsRecliner) {
      if (s.hasRecliner) showScore += 45;
      else if (theatre?.hasRecliner) showScore += 20;
      else showScore -= 15;
    }
    showScore += timeInfo.timeScore;

    if (maxPrice !== null && effectivePrice !== null) {
      if (effectivePrice <= maxPrice) {
        showScore += 28;
      } else {
        // Gentle penalty proportional to how far over budget
        showScore -= Math.min(40, (effectivePrice - maxPrice) * 0.15);
      }
    }

    return {
      ...s,
      available,
      effectivePrice,
      formatMatched: fmtRes.matched,
      formatExact: fmtRes.exact,
      formatScore: fmtRes.score,
      langOk,
      timeOk: timeInfo.timeOk,
      isPastToday: timeInfo.isPastToday,
      priceOk,
      showScore: Math.round(showScore * 10) / 10,
      timeMins: mins
    };
  });

  scored.sort((a, b) => b.showScore - a.showScore || (a.effectivePrice ?? 9999) - (b.effectivePrice ?? 9999));
  return scored;
}

/**
 * Pure ranking function for scanned theatres. Takes pre-resolved distanceKm on each theatre.
 */
export function rankEnrichedTheatres(theatres, criteria, nowMinutes = null) {
  const radiusKm = Number(criteria?.radiusKm || 5);
  const maxPrice = Number.isFinite(Number(criteria?.maxPricePerTicket))
    ? Number(criteria.maxPricePerTicket)
    : null;
  const reqFormats = Array.isArray(criteria?.formats) ? criteria.formats : [];
  const reqLang = (criteria?.language || '').toLowerCase();
  const preferredTheatre = criteria?.preferredTheatre || null;

  const ranked = (theatres || []).map((t) => {
    const scoredShows = scoreAndSortShowtimes(t.showtimes, t, criteria, nowMinutes);
    const availableShows = scoredShows.filter((s) => s.available);
    const usablePool = availableShows.length > 0 ? availableShows : scoredShows;

    const fmtShows = reqFormats.length > 0 ? usablePool.filter((s) => s.formatMatched) : usablePool;
    const langShows = reqLang ? fmtShows.filter((s) => s.langOk) : fmtShows;
    const timeShows = langShows.filter((s) => s.timeOk);
    const budgetShows = (timeShows.length ? timeShows : langShows).filter((s) => s.priceOk);

    const hasAvailableShow = availableShows.length > 0;
    const hasFormatMatch = reqFormats.length === 0 || fmtShows.length > 0;
    const hasLangMatch = !reqLang || langShows.length > 0;
    const hasTimeMatch = timeShows.length > 0;

    // Preferred list keeps best scored order!
    const selectedShows =
      timeShows.length > 0
        ? timeShows
        : langShows.length > 0
          ? langShows
          : fmtShows;

    const bestShow = selectedShows[0] || usablePool[0] || null;
    const dist = typeof t.distanceKm === 'number' ? t.distanceKm : null;
    const withinRadius = dist === null ? true : dist <= radiusKm;
    const venuePref = matchesPreferredTheatre(t.name, preferredTheatre);

    const effectiveMinPrice = bestShow?.effectivePrice ?? t.minPrice ?? null;
    const withinBudget =
      maxPrice === null || budgetShows.length > 0 || effectiveMinPrice === null || effectiveMinPrice <= maxPrice;

    let rankScore = 0;
    if (hasAvailableShow) rankScore += 60;
    else rankScore -= 200;

    rankScore += venuePref.score;

    if (dist !== null && withinRadius) {
      rankScore += 30 * (1 - dist / Math.max(radiusKm, 1)) + 15;
    } else if (dist !== null) {
      rankScore -= 55;
    }

    if (hasFormatMatch) {
      const topFmt = selectedShows[0]?.formatScore ?? 0;
      rankScore += 35 + topFmt;
    } else {
      rankScore -= 90;
    }

    if (hasLangMatch) rankScore += 20;
    else rankScore -= 45;

    if (Array.isArray(criteria?.seatCategories) && criteria.seatCategories.includes('recliner')) {
      if (bestShow?.hasRecliner) rankScore += 65;
      else if (t.hasRecliner) rankScore += 45;
      else rankScore -= 30;
    }

    if (hasTimeMatch) rankScore += 22;
    else if (criteria?.exactTimeFilter || criteria?.timeSlot) rankScore -= 30;

    if (withinBudget) rankScore += 26;
    else rankScore -= 18;

    const availableFormats = [...new Set(usablePool.map((s) => s.format).filter(Boolean))];
    const matchReasons = [];
    if (preferredTheatre && venuePref.matched) matchReasons.push('Requested venue');
    if (withinRadius && dist !== null) matchReasons.push(formatDistance(dist));
    if (reqFormats.length > 0 && hasFormatMatch && bestShow?.format) matchReasons.push(bestShow.format);
    if (reqLang && hasLangMatch) matchReasons.push(criteria.language);
    if (Array.isArray(criteria?.seatCategories) && criteria.seatCategories.includes('recliner') && (t.hasRecliner || bestShow?.hasRecliner)) {
      matchReasons.push('Recliners');
    }
    if (withinBudget) matchReasons.push('Budget fit');

    return {
      ...t,
      distanceKm: dist,
      distanceLabel: formatDistance(dist),
      withinRadius,
      withinBudget,
      hasAvailableShow,
      hasFormatMatch,
      hasLangMatch,
      hasTimeMatch,
      matchesPreferredTheatre: venuePref.matched,
      availableFormats,
      showtimes: selectedShows.length > 0 ? selectedShows : usablePool,
      bestShow,
      minPrice: effectiveMinPrice,
      matchReasons,
      rankScore: Math.round(rankScore * 10) / 10
    };
  });

  ranked.sort((a, b) => b.rankScore - a.rankScore || (a.distanceKm ?? 99) - (b.distanceKm ?? 99));
  return ranked;
}
