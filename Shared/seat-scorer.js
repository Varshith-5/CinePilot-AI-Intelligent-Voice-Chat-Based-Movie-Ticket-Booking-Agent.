/**
 * Pure algorithmic seat-selection and scoring engine.
 * Works identically on BookMyShow, District, PVR INOX, Cinepolis DOM seat maps,
 * and the built-in Demo Sandbox.
 */
import { SEAT_CATEGORIES } from './constants.js';

export function normalizeCategory(rawLabel) {
  const text = (rawLabel || '').toLowerCase();
  for (const cat of SEAT_CATEGORIES) {
    for (const syn of cat.synonyms) {
      if (text.includes(syn)) return cat.id;
    }
  }
  return 'executive';
}

export function getCategoryComfort(categoryId) {
  const found = SEAT_CATEGORIES.find((c) => c.id === categoryId);
  return found ? found.comfort : 4;
}

export function getCategoryLabel(categoryId) {
  const found = SEAT_CATEGORIES.find((c) => c.id === categoryId);
  return found ? found.label : (categoryId || 'Standard');
}

/**
 * Accepts either `{ rows: [...] }` or flat `{ seats: [...] }` and returns normalized rows
 * ordered from closest-to-screen (index 0) to farthest-from-screen (index n-1).
 */
export function normalizeSeatMap(seatMap) {
  if (!seatMap) return [];
  if (Array.isArray(seatMap.rows) && seatMap.rows.length > 0) {
    const rows = seatMap.rows.map((r, rIdx) => {
      const cat = normalizeCategory(r.category || r.sectionName || '');
      const seats = (r.seats || [])
        .map((s, cIdx) => ({
          id: s.id || `${r.rowLabel || rIdx}${s.number || cIdx + 1}`,
          rowLabel: r.rowLabel || s.rowLabel || String.fromCharCode(65 + rIdx),
          number: s.number != null ? Number(s.number) : cIdx + 1,
          colIndex: s.colIndex != null ? Number(s.colIndex) : cIdx,
          available: Boolean(s.available),
          isAisleGapAfter: Boolean(s.isAisleGapAfter),
          sectionName: r.sectionName || s.sectionName || getCategoryLabel(cat),
          category: normalizeCategory(s.category || r.category || r.sectionName || ''),
          price: Number.isFinite(Number(s.price)) ? Number(s.price) : Number(r.price || 0),
          selectorHint: s.selectorHint || null
        }))
        .sort((a, b) => a.colIndex - b.colIndex);

      return {
        rowLabel: r.rowLabel || String.fromCharCode(65 + rIdx),
        sectionName: r.sectionName || getCategoryLabel(cat),
        category: cat,
        price: Number(r.price || seats[0]?.price || 0),
        seats
      };
    });
    return seatMap.screenSide === 'bottom' ? [...rows].reverse() : rows;
  }

  // Group flat seat list by rowLabel
  const groups = new Map();
  for (const s of seatMap.seats || []) {
    const label = s.rowLabel || String(s.id || '').replace(/\d+/g, '') || 'A';
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label).push({
      ...s,
      rowLabel: label,
      number: s.number != null ? Number(s.number) : parseInt(String(s.id).replace(/\D+/g, ''), 10) || 1,
      colIndex: s.colIndex != null ? Number(s.colIndex) : 0,
      available: Boolean(s.available),
      category: normalizeCategory(s.category || s.sectionName || ''),
      price: Number(s.price || 0)
    });
  }

  const rows = [];
  for (const [rowLabel, seats] of groups.entries()) {
    seats.sort((a, b) => a.colIndex - b.colIndex || a.number - b.number);
    const sample = seats[0];
    rows.push({
      rowLabel,
      sectionName: sample?.sectionName || getCategoryLabel(sample?.category),
      category: sample?.category || 'executive',
      price: sample?.price || 0,
      seats
    });
  }
  return rows;
}

/**
 * Generates scored contiguous seat blocks of size `ticketCount`.
 */
function buildCandidateBlocks(rows, criteria, ignoreBudget = false) {
  const count = Math.max(1, Number(criteria.ticketCount || 2));
  const maxPrice = ignoreBudget ? Infinity : Number(criteria.maxPricePerTicket || Infinity);
  const minPrice = Number(criteria.minPricePerTicket || 0);
  const prefCats = Array.isArray(criteria.seatCategories) ? criteria.seatCategories : [];
  const prefPos = criteria.seatPosition || 'center';
  const totalRows = Math.max(1, rows.length);

  const candidates = [];

  rows.forEach((row, rowIndex) => {
    const seats = row.seats;
    if (!seats || seats.length < count) return;
    const maxCol = Math.max(...seats.map((s) => s.colIndex), seats.length - 1);
    const rowCenterCol = maxCol / 2;
    const depthRatio = totalRows === 1 ? 0.65 : rowIndex / (totalRows - 1); // 0 = front, 1 = back

    for (let i = 0; i <= seats.length - count; i++) {
      const slice = seats.slice(i, i + count);

      // All seats must be available
      if (!slice.every((s) => s.available)) continue;

      // No aisle gap inside the contiguous block (unless single seat)
      let crossesAisle = false;
      for (let j = 0; j < slice.length - 1; j++) {
        if (slice[j].isAisleGapAfter || slice[j + 1].colIndex - slice[j].colIndex > 1.5) {
          crossesAisle = true;
          break;
        }
      }
      if (crossesAisle) continue;

      // Budget filter
      const maxSeatPrice = Math.max(...slice.map((s) => s.price));
      const minSeatPrice = Math.min(...slice.map((s) => s.price));
      if (maxSeatPrice > maxPrice) continue;
      if (minSeatPrice < minPrice && minPrice > 0) continue;

      const avgPrice = slice.reduce((acc, s) => acc + s.price, 0) / slice.length;
      const totalPrice = slice.reduce((acc, s) => acc + s.price, 0);
      const blockCenterCol = (slice[0].colIndex + slice[slice.length - 1].colIndex) / 2;
      const horizontalOffset = maxCol > 0 ? Math.abs(blockCenterCol - rowCenterCol) / (maxCol / 2) : 0; // 0 = exact center, 1 = edge

      let score = 0;
      const reasons = [];

      // 1. Horizontal position score (0–35 pts)
      if (prefPos === 'center') {
        const horizScore = Math.max(0, 35 * (1 - horizontalOffset * 1.15));
        score += horizScore;
        if (horizontalOffset <= 0.2) reasons.push('Dead-centre view');
        else if (horizontalOffset <= 0.45) reasons.push('Near-centre');
      } else if (prefPos === 'aisle') {
        const touchesAisle = slice.some((s, idx) => {
          const prev = seats[i + idx - 1];
          return (
            s.isAisleGapAfter ||
            (prev && prev.isAisleGapAfter) ||
            idx === 0 && i === 0 ||
            idx === slice.length - 1 && i + count === seats.length
          );
        });
        score += touchesAisle ? 35 : 8;
        if (touchesAisle) reasons.push('Aisle access');
      } else if (prefPos === 'corner') {
        const atEdge = i === 0 || i + count === seats.length;
        score += atEdge ? 35 : Math.min(20, horizontalOffset * 25);
        if (atEdge) reasons.push('Corner block');
      } else {
        // Front / back still appreciate good horizontal centering
        score += Math.max(0, 22 * (1 - horizontalOffset));
      }

      // 2. Vertical depth score (0–25 pts)
      if (prefPos === 'back') {
        score += depthRatio * 25;
        if (depthRatio >= 0.78) reasons.push('Back section');
      } else if (prefPos === 'front') {
        score += (1 - depthRatio) * 25;
        if (depthRatio <= 0.25) reasons.push('Front section');
      } else {
        // Sweet spot ~ 62% back from screen
        const idealDepth = 0.62;
        const depthDist = Math.abs(depthRatio - idealDepth);
        const depthScore = Math.max(0, 25 * (1 - depthDist / 0.65));
        score += depthScore;
        if (depthDist <= 0.16) reasons.push('Prime eye-level row');
      }

      // 3. Category preference score (0–30 pts)
      const blockCategory = slice[0].category;
      const categoryMatched = prefCats.length > 0 && prefCats.includes(blockCategory);
      if (prefCats.length > 0) {
        if (categoryMatched) {
          score += 30;
          reasons.push(`Matches ${getCategoryLabel(blockCategory)}`);
        } else {
          // Soft credit by comfort level
          score += (getCategoryComfort(blockCategory) / 10) * 14;
        }
      } else {
        score += (getCategoryComfort(blockCategory) / 10) * 18;
      }

      // 4. Value / budget fit (0–10 pts)
      if (Number.isFinite(criteria.maxPricePerTicket) && criteria.maxPricePerTicket > 0 && !ignoreBudget) {
        const utilization = avgPrice / criteria.maxPricePerTicket;
        // Prefer comfort close to budget without going over
        score += Math.max(0, 10 - Math.abs(0.85 - utilization) * 12);
        reasons.push(`₹${Math.round(avgPrice)}/ticket (≤ ₹${criteria.maxPricePerTicket})`);
      } else {
        score += Math.max(0, 10 - avgPrice / 150);
      }

      candidates.push({
        rowLabel: row.rowLabel,
        sectionName: slice[0].sectionName || row.sectionName,
        category: blockCategory,
        categoryMatched,
        seats: slice,
        seatLabels: slice.map((s) => `${s.rowLabel}${s.number}`),
        pricePerTicket: Math.round(avgPrice),
        totalPrice: Math.round(totalPrice),
        overBudgetBy:
          Number.isFinite(criteria.maxPricePerTicket) && maxSeatPrice > criteria.maxPricePerTicket
            ? Math.round(maxSeatPrice - criteria.maxPricePerTicket)
            : 0,
        score: Math.round(score * 10) / 10,
        reasons
      });
    }
  });

  candidates.sort((a, b) => b.score - a.score || a.totalPrice - b.totalPrice);
  return candidates;
}

/**
 * Main selection API.
 * Returns exact matches, budget-vs-category conflict alternatives, or split-seat fallback.
 */
export function scoreAndSelectSeats(rawSeatMap, criteria) {
  const rows = normalizeSeatMap(rawSeatMap);
  const allSeats = rows.flatMap((r) => r.seats);
  const availableSeats = allSeats.filter((s) => s.available);

  const count = Math.max(1, Number(criteria?.ticketCount || 2));
  const maxPrice = Number.isFinite(Number(criteria?.maxPricePerTicket))
    ? Number(criteria.maxPricePerTicket)
    : null;
  const prefCats = Array.isArray(criteria?.seatCategories) ? criteria.seatCategories : [];

  const withinBudgetBlocks = buildCandidateBlocks(rows, criteria, false);
  const allBlocks = buildCandidateBlocks(rows, criteria, true);

  const stats = {
    totalSeats: allSeats.length,
    availableSeats: availableSeats.length,
    categoriesFound: [...new Set(availableSeats.map((s) => s.category))].map((cat) => {
      const prices = availableSeats.filter((s) => s.category === cat).map((s) => s.price);
      return {
        id: cat,
        label: getCategoryLabel(cat),
        minPrice: Math.min(...prices),
        maxPrice: Math.max(...prices),
        available: prices.length
      };
    })
  };

  if (withinBudgetBlocks.length === 0) {
    if (allBlocks.length > 0) {
      const cheapest = [...allBlocks].sort((a, b) => a.pricePerTicket - b.pricePerTicket)[0];
      return {
        status: 'budget_conflict',
        recommended: null,
        alternatives: allBlocks.slice(0, 3),
        conflict: {
          type: 'no_seats_under_budget',
          message: `No ${count} contiguous seats available under ₹${maxPrice} each. Cheapest available is ${cheapest.sectionName} at ₹${cheapest.pricePerTicket}/ticket.`,
          cheapestOption: cheapest,
          preferredOverBudget: allBlocks[0]
        },
        stats
      };
    }

    // Fallback: check non-contiguous single seats under budget
    const budgetSingles = availableSeats
      .filter((s) => (maxPrice === null ? true : s.price <= maxPrice))
      .sort((a, b) => getCategoryComfort(b.category) - getCategoryComfort(a.category));

    if (budgetSingles.length >= count) {
      const picked = budgetSingles.slice(0, count);
      return {
        status: 'partial_match',
        recommended: {
          rowLabel: [...new Set(picked.map((s) => s.rowLabel))].join('/'),
          sectionName: picked[0].sectionName,
          category: picked[0].category,
          categoryMatched: prefCats.includes(picked[0].category),
          seats: picked,
          seatLabels: picked.map((s) => `${s.rowLabel}${s.number}`),
          pricePerTicket: Math.round(picked.reduce((a, b) => a + b.price, 0) / picked.length),
          totalPrice: Math.round(picked.reduce((a, b) => a + b.price, 0)),
          overBudgetBy: 0,
          score: 50,
          splitSeats: true,
          reasons: ['Non-adjacent fallback (no side-by-side block available)']
        },
        alternatives: [],
        conflict: null,
        stats
      };
    }

    return {
      status: 'no_seats',
      recommended: null,
      alternatives: [],
      conflict: {
        type: 'sold_out',
        message: `Not enough available seats (${availableSeats.length} left) for ${count} tickets.`
      },
      stats
    };
  }

  const bestWithinBudget = withinBudgetBlocks[0];

  // Check if user requested a premium category (e.g. recliner) that exists only over budget
  if (prefCats.length > 0 && !bestWithinBudget.categoryMatched) {
    const preferredOverBudget = allBlocks.find((b) => prefCats.includes(b.category));
    if (preferredOverBudget && preferredOverBudget.overBudgetBy > 0) {
      return {
        status: 'budget_conflict',
        recommended: bestWithinBudget,
        alternatives: [bestWithinBudget, preferredOverBudget],
        conflict: {
          type: 'category_over_budget',
          message: `${getCategoryLabel(preferredOverBudget.category)} seats start at ₹${preferredOverBudget.pricePerTicket}/ticket (₹${preferredOverBudget.overBudgetBy} over your ₹${maxPrice} limit). Best match within budget: ${bestWithinBudget.seatLabels.join(', ')} (${bestWithinBudget.sectionName} · ₹${bestWithinBudget.pricePerTicket}/ticket).`,
          withinBudgetOption: bestWithinBudget,
          preferredOverBudgetOption: preferredOverBudget
        },
        stats
      };
    }
  }

  return {
    status: 'exact_match',
    recommended: bestWithinBudget,
    alternatives: withinBudgetBlocks.slice(1, 4),
    conflict: null,
    stats
  };
}
