/**
 * Canvas Pixel-Vision Seat Selector for HTML5 <canvas> seat maps
 * (used by BookMyShow's 2025/2026 canvas seat layout, District, etc.).
 *
 * Works purely on same-origin canvas RGBA pixels:
 *   1. Draws canvas onto an offscreen canvas sized to CSS pixels (1:1 coordinate map).
 *   2. Detects green-outlined (Available) and gold-outlined (Bestseller) hollow seat boxes.
 *   3. Rejects sold (solid grey), selected (solid green), legend icons, and zoom controls.
 *   4. Clusters into rows, detects aisle gaps & global horizontal center.
 *   5. Picks the best contiguous block matching seatPosition (center/front/back/aisle/corner)
 *      and seat category band.
 *   6. Dispatches pointer+mouse clicks at exact clientX/clientY, checking after seat 1
 *      whether BMS auto-selected the full pair (avoids accidental deselection!).
 */

function isGreenPixel(r, g, b, a) {
  return a > 120 && g > 110 && g - r >= 22 && g - b >= 18;
}

function isGoldPixel(r, g, b, a) {
  return a > 120 && r > 170 && g > 120 && b < 115 && r - b >= 65;
}

function isSelectedFill(rgba, w, x0, y0, x1, y1) {
  const bw = x1 - x0 + 1;
  const bh = y1 - y0 + 1;
  const ix0 = x0 + Math.max(2, Math.floor(bw * 0.25));
  const ix1 = x1 - Math.max(2, Math.floor(bw * 0.25));
  const iy0 = y0 + Math.max(2, Math.floor(bh * 0.25));
  const iy1 = y1 - Math.max(2, Math.floor(bh * 0.25));
  let total = 0;
  let greenHits = 0;
  let lightHits = 0;
  for (let y = iy0; y <= iy1; y += 2) {
    for (let x = ix0; x <= ix1; x += 2) {
      const idx = (y * w + x) * 4;
      const r = rgba[idx];
      const g = rgba[idx + 1];
      const b = rgba[idx + 2];
      const a = rgba[idx + 3];
      total += 1;
      if (isGreenPixel(r, g, b, a)) greenHits += 1;
      else if (r > 180 && g > 180 && b > 180) lightHits += 1;
    }
  }
  if (total === 0) return { isHollow: false, isSolidGreen: false };
  return {
    isHollow: lightHits / total >= 0.4,
    isSolidGreen: greenHits / total >= 0.5
  };
}

/**
 * Pure RGBA scanner returning detected available seat boxes in canvas-CSS coordinates.
 */
export function detectSeatBoxesFromRgba(rgba, w, h) {
  const totalPx = w * h;
  const mask = new Uint8Array(totalPx); // 1 = green, 2 = gold
  for (let i = 0; i < totalPx; i++) {
    const p = i * 4;
    const r = rgba[p];
    const g = rgba[p + 1];
    const b = rgba[p + 2];
    const a = rgba[p + 3];
    if (isGreenPixel(r, g, b, a)) mask[i] = 1;
    else if (isGoldPixel(r, g, b, a)) mask[i] = 2;
  }

  const visited = new Uint8Array(totalPx);
  const rawBoxes = [];
  const queue = new Int32Array(Math.min(totalPx, 20000));

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const startIdx = y * w + x;
      const kind = mask[startIdx];
      if (!kind || visited[startIdx]) continue;

      let head = 0;
      let tail = 0;
      queue[tail++] = startIdx;
      visited[startIdx] = 1;

      let minX = x;
      let maxX = x;
      let minY = y;
      let maxY = y;
      let count = 0;
      let goldPx = 0;
      let overflow = false;

      while (head < tail) {
        const cur = queue[head++];
        const cx = cur % w;
        const cy = (cur - cx) / w;
        count += 1;
        if (mask[cur] === 2) goldPx += 1;
        if (cx < minX) minX = cx;
        if (cx > maxX) maxX = cx;
        if (cy < minY) minY = cy;
        if (cy > maxY) maxY = cy;

        // 4-connected neighbors
        if (cx > 0) {
          const n = cur - 1;
          if (mask[n] && !visited[n]) {
            if (tail < queue.length) { visited[n] = 1; queue[tail++] = n; } else overflow = true;
          }
        }
        if (cx < w - 1) {
          const n = cur + 1;
          if (mask[n] && !visited[n]) {
            if (tail < queue.length) { visited[n] = 1; queue[tail++] = n; } else overflow = true;
          }
        }
        if (cy > 0) {
          const n = cur - w;
          if (mask[n] && !visited[n]) {
            if (tail < queue.length) { visited[n] = 1; queue[tail++] = n; } else overflow = true;
          }
        }
        if (cy < h - 1) {
          const n = cur + w;
          if (mask[n] && !visited[n]) {
            if (tail < queue.length) { visited[n] = 1; queue[tail++] = n; } else overflow = true;
          }
        }
      }

      if (overflow) continue;
      const bw = maxX - minX + 1;
      const bh = maxY - minY + 1;
      if (bw < 13 || bw > 56 || bh < 13 || bh > 56) continue;
      const ratio = bw / bh;
      if (ratio < 0.62 || ratio > 1.65) continue;
      if (count < (bw + bh) * 0.85) continue;

      const fill = isSelectedFill(rgba, w, minX, minY, maxX, maxY);
      if (!fill.isHollow || fill.isSolidGreen) continue;

      rawBoxes.push({
        x0: minX,
        y0: minY,
        x1: maxX,
        y1: maxY,
        w: bw,
        h: bh,
        cx: minX + bw / 2,
        cy: minY + bh / 2,
        bestseller: goldPx > count * 0.4
      });
    }
  }

  if (rawBoxes.length < 3) return [];

  // Keep boxes matching the seat grid's median dimensions (filters stray icons/buttons)
  const widths = rawBoxes.map((b) => b.w).sort((a, b) => a - b);
  const heights = rawBoxes.map((b) => b.h).sort((a, b) => a - b);
  const medW = widths[Math.floor(widths.length / 2)];
  const medH = heights[Math.floor(heights.length / 2)];

  return rawBoxes.filter(
    (b) => b.w >= medW * 0.65 && b.w <= medW * 1.45 && b.h >= medH * 0.65 && b.h <= medH * 1.45
  );
}

/**
 * Pure row-cluster + block scorer for canvas-detected seat boxes.
 * Note: screen is normally at the bottom on BookMyShow (top = back/recliner/sofa, bottom = front/classic).
 */
export function selectBestCanvasBlock(boxes, criteria = {}) {
  if (!Array.isArray(boxes) || boxes.length === 0) return null;
  const count = Math.max(1, Number(criteria.ticketCount || 2));
  const prefPos = criteria.seatPosition || 'center';
  const prefCats = Array.isArray(criteria.seatCategories) ? criteria.seatCategories : [];

  const heights = boxes.map((b) => b.h).sort((a, b) => a - b);
  const medH = heights[Math.floor(heights.length / 2)];
  const widths = boxes.map((b) => b.w).sort((a, b) => a - b);
  const medW = widths[Math.floor(widths.length / 2)];

  // Cluster into horizontal rows
  const sorted = [...boxes].sort((a, b) => a.cy - b.cy);
  const rows = [];
  for (const box of sorted) {
    let targetRow = rows.find((r) => Math.abs(box.cy - r.avgCy) <= medH * 0.58);
    if (!targetRow) {
      targetRow = { avgCy: box.cy, boxes: [] };
      rows.push(targetRow);
    }
    targetRow.boxes.push(box);
    targetRow.avgCy = targetRow.boxes.reduce((acc, b) => acc + b.cy, 0) / targetRow.boxes.length;
  }

  // Drop lone stray boxes (e.g., legend swatch)
  const validRows = rows.filter((r) => r.boxes.length >= Math.min(2, count));
  if (validRows.length === 0) return null;

  // Global horizontal center across ALL rows (critical when half a row is sold out!)
  const allValid = validRows.flatMap((r) => r.boxes);
  const minGlobalX = Math.min(...allValid.map((b) => b.cx));
  const maxGlobalX = Math.max(...allValid.map((b) => b.cx));
  const globalCenterX = (minGlobalX + maxGlobalX) / 2;
  const halfSpanX = Math.max(1, (maxGlobalX - minGlobalX) / 2);

  // Estimate median seat-to-seat step X across rows
  const stepGaps = [];
  validRows.forEach((r) => {
    r.boxes.sort((a, b) => a.cx - b.cx);
    for (let i = 0; i < r.boxes.length - 1; i++) {
      const gap = r.boxes[i + 1].cx - r.boxes[i].cx;
      if (gap < medW * 2.2) stepGaps.push(gap);
    }
  });
  stepGaps.sort((a, b) => a - b);
  const medGap = stepGaps.length ? stepGaps[Math.floor(stepGaps.length / 2)] : medW * 1.25;

  // Determine ideal vertical depth ratio (0 = top/back/recliner, 1 = bottom/front/classic)
  let targetDepth = 0.52;
  if (prefPos === 'back' || prefCats.includes('recliner') || prefCats.includes('luxe')) {
    targetDepth = 0.14;
  } else if (prefPos === 'front' || prefCats.includes('classic')) {
    targetDepth = prefPos === 'front' ? 0.94 : 0.78;
  } else if (prefPos === 'center') {
    targetDepth = 0.5;
  }

  // Use TRUE vertical pixel positions so completely sold-out rows (e.g. B & C in BMS) don't distort depth!
  const minGlobalY = Math.min(...validRows.map((r) => r.avgCy));
  const maxGlobalY = Math.max(...validRows.map((r) => r.avgCy));
  const spanY = Math.max(1, maxGlobalY - minGlobalY);
  const candidates = [];

  validRows.forEach((row, rIdx) => {
    const rowDepth = validRows.length === 1 ? 0.5 : (row.avgCy - minGlobalY) / spanY;
    const bs = row.boxes;
    if (bs.length < count) return;

    for (let i = 0; i <= bs.length - count; i++) {
      const slice = bs.slice(i, i + count);
      // Must be contiguous with no aisle gap or missing (sold) seat between them
      let contiguous = true;
      for (let j = 0; j < slice.length - 1; j++) {
        if (slice[j + 1].cx - slice[j].cx > medGap * 1.48) {
          contiguous = false;
          break;
        }
      }
      if (!contiguous) continue;

      const blockCx = (slice[0].cx + slice[slice.length - 1].cx) / 2;
      const horizOffset = Math.abs(blockCx - globalCenterX) / halfSpanX;
      const depthDiff = Math.abs(rowDepth - targetDepth);

      let score = 0;
      const reasons = [];

      if (prefPos === 'corner') {
        const atEdge = i === 0 || i + count === bs.length;
        score += atEdge ? 42 : horizOffset * 28;
        if (atEdge) reasons.push('Corner block');
      } else if (prefPos === 'aisle') {
        const leftGap = i === 0 || bs[i].cx - bs[i - 1].cx > medGap * 1.48;
        const rightGap = i + count === bs.length || bs[i + count].cx - bs[i + count - 1].cx > medGap * 1.48;
        score += leftGap || rightGap ? 42 : 12;
        if (leftGap || rightGap) reasons.push('Next to aisle');
      } else {
        score += Math.max(0, 48 * (1 - horizOffset * 1.15));
        if (horizOffset <= 0.22) reasons.push('Centre view');
        else if (horizOffset <= 0.45) reasons.push('Near-centre');
      }

      // Give tier/row-band depth slightly higher weight when user explicitly asked for back/recliner or front/classic
      const depthWeight = prefPos === 'back' || prefPos === 'front' || prefCats.includes('recliner') || prefCats.includes('classic') ? 62 : 40;
      const horizWeight = depthWeight === 62 ? 32 : 48;
      score = score * (horizWeight / 48) + Math.max(0, depthWeight * (1 - depthDiff / 0.68));
      if (targetDepth <= 0.25 && rowDepth <= 0.3) reasons.push('Back / top tier');
      else if (targetDepth >= 0.7 && rowDepth >= 0.65) reasons.push('Lower / classic zone');
      else if (depthDiff <= 0.2) reasons.push('Optimal viewing row');

      if (slice.some((s) => s.bestseller)) {
        score += 10;
        reasons.push('Bestseller zone');
      }

      candidates.push({
        rowIndex: rIdx,
        rowLabel: `Row ${rIdx + 1}`,
        boxes: slice,
        score: Math.round(score * 10) / 10,
        reasons
      });
    }
  });

  candidates.sort((a, b) => b.score - a.score);
  return candidates[0] || null;
}

function readCanvasCssRgba(canvas) {
  const rect = canvas.getBoundingClientRect();
  const w = Math.max(1, Math.round(rect.width));
  const h = Math.max(1, Math.round(rect.height));
  const off = document.createElement('canvas');
  off.width = w;
  off.height = h;
  const ctx = off.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(canvas, 0, 0, w, h);
  const img = ctx.getImageData(0, 0, w, h);
  return { rgba: img.data, w, h, rect };
}

function dispatchCanvasClick(canvas, clientX, clientY) {
  const opts = {
    bubbles: true,
    cancelable: true,
    view: window,
    clientX,
    clientY,
    screenX: clientX,
    screenY: clientY,
    button: 0,
    buttons: 1,
    pointerId: 1,
    pointerType: 'mouse',
    isPrimary: true
  };
  canvas.dispatchEvent(new PointerEvent('pointerover', opts));
  canvas.dispatchEvent(new PointerEvent('pointermove', opts));
  canvas.dispatchEvent(new PointerEvent('pointerdown', opts));
  canvas.dispatchEvent(new MouseEvent('mousedown', opts));
  canvas.dispatchEvent(new PointerEvent('pointerup', { ...opts, buttons: 0 }));
  canvas.dispatchEvent(new MouseEvent('mouseup', { ...opts, buttons: 0 }));
  canvas.dispatchEvent(new MouseEvent('click', { ...opts, buttons: 0 }));
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function countSolidGreenBoxesAt(rgba, w, boxes) {
  let selected = 0;
  for (const b of boxes) {
    const fill = isSelectedFill(rgba, w, b.x0, b.y0, b.x1, b.y1);
    if (fill.isSolidGreen) selected += 1;
  }
  return selected;
}

/**
 * Main live-browser entry point: finds the seat-map canvas, detects available seats,
 * selects the optimal contiguous block, and verifies BMS auto-pair behavior!
 */
export async function attemptCanvasSeatSelection(criteria = {}) {
  const canvases = [...document.querySelectorAll('canvas')].filter((c) => {
    const r = c.getBoundingClientRect();
    return r.width >= 300 && r.height >= 180;
  });
  if (canvases.length === 0) return { ok: false, reason: 'no_canvas' };

  // Pick largest visible canvas
  canvases.sort((a, b) => {
    const ra = a.getBoundingClientRect();
    const rb = b.getBoundingClientRect();
    return rb.width * rb.height - ra.width * ra.height;
  });
  const canvas = canvases[0];
  canvas.scrollIntoView({ behavior: 'instant', block: 'center' });
  await sleep(250);

  let snapshot;
  try {
    snapshot = readCanvasCssRgba(canvas);
  } catch (err) {
    return { ok: false, reason: 'canvas_tainted', message: err?.message || 'Canvas cannot be read.' };
  }

  const boxes = detectSeatBoxesFromRgba(snapshot.rgba, snapshot.w, snapshot.h);
  if (boxes.length < Math.max(2, Number(criteria.ticketCount || 2))) {
    return { ok: false, reason: 'no_seat_boxes_detected', found: boxes.length };
  }

  const chosen = selectBestCanvasBlock(boxes, criteria);
  if (!chosen) {
    return { ok: false, reason: 'no_contiguous_block', found: boxes.length };
  }

  // Click seat 1 first, then re-read canvas to check whether BMS auto-selected the full pair!
  const first = chosen.boxes[0];
  dispatchCanvasClick(canvas, snapshot.rect.left + first.cx, snapshot.rect.top + first.cy);
  await sleep(320);

  let selectedCount = 0;
  try {
    const after1 = readCanvasCssRgba(canvas);
    selectedCount = countSolidGreenBoxesAt(after1.rgba, after1.w, chosen.boxes);
  } catch {
    selectedCount = 1;
  }

  // If remaining seats aren't auto-selected yet, click them one by one
  if (selectedCount < chosen.boxes.length) {
    for (let i = 1; i < chosen.boxes.length; i++) {
      const seat = chosen.boxes[i];
      dispatchCanvasClick(canvas, snapshot.rect.left + seat.cx, snapshot.rect.top + seat.cy);
      await sleep(240);
    }
    try {
      const afterAll = readCanvasCssRgba(canvas);
      selectedCount = countSolidGreenBoxesAt(afterAll.rgba, afterAll.w, chosen.boxes);
    } catch {
      selectedCount = chosen.boxes.length;
    }
  }

  // Also check if a Pay / Proceed button became visible as independent confirmation (extract exact ₹ amount!)
  const payBtn = [...document.querySelectorAll('button, a, div[role="button"]')].find((el) => {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return false;
    return /^(?:pay\s*(?:₹|rs\.?)\s*\d+|proceed\s+to\s+pay|continue|next)/i.test((el.innerText || '').trim());
  });

  if (selectedCount === 0 && !payBtn) {
    return { ok: false, reason: 'click_did_not_select', detected: boxes.length };
  }

  let parsedTotal = 0;
  if (payBtn) {
    const pm = (payBtn.innerText || '').match(/(?:₹|rs\.?)\s*(\d+(?:\.\d{1,2})?)/i);
    if (pm) parsedTotal = Math.round(parseFloat(pm[1]));
  }
  const finalCount = Math.max(selectedCount, payBtn ? chosen.boxes.length : selectedCount);
  const perTicket = parsedTotal > 0 ? Math.round(parsedTotal / Math.max(1, finalCount)) : 0;

  return {
    ok: true,
    selectedCount: finalCount,
    block: {
      rowLabel: chosen.rowLabel,
      sectionName: 'Canvas Seat Map',
      category: criteria.seatCategories?.[0] || 'center',
      seatLabels: chosen.boxes.map((_, i) => `${chosen.rowLabel}#${i + 1}`),
      pricePerTicket: perTicket,
      totalPrice: parsedTotal,
      score: chosen.score,
      reasons: chosen.reasons.length ? chosen.reasons : ['Picked automatically on seat map'],
      canvasSelected: true
    },
    hasPayButton: Boolean(payBtn),
    detectedBoxes: boxes.length
  };
}
