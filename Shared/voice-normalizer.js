/**
 * Voice Speech-to-Text (STT) accuracy engine for movie ticket booking.
 * Fixes Chrome Web Speech API errors common with Indian English, Hindi/Hinglish,
 * and regional cinema names:
 *  - Alternative ranking (`pickBestVoiceAlternative`) across maxAlternatives=5
 *  - Phonetic corrections ("i max to d" -> "IMAX 2D", "b m s" -> "BMS", "rick liner" -> "recliner")
 *  - Spoken number words -> digits ("three hundred rupees" -> "300 rupees", "two fifty" -> "250",
 *    "seven thirty p.m." -> "7:30 pm", "five k m" -> "5 km")
 *  - Overlap-safe chunk merging across continuous recognition restarts
 */

const ONES = {
  zero: 0, one: 1, ek: 1, two: 2, do: 2, three: 3, teen: 3, four: 4, char: 4, chaar: 4,
  five: 5, paanch: 5, six: 6, chhe: 6, seven: 7, saat: 7, eight: 8, aath: 8, nine: 9, nau: 9,
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
  seventeen: 17, eighteen: 18, nineteen: 19
};

const TENS = {
  twenty: 20, thirty: 30, forty: 40, fourty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90
};

const DOMAIN_BONUS_REGEXES = [
  /\b(?:book|tickets?|seats?|movie|film|show|shows|under|below|within|radius|near|tomorrow|today|tonight|evening|morning|afternoon|night)\b/i,
  /\b(?:imax\s*2d|imax\s*3d|4dx\s*3d|4dx|mx4d|dolby\s*atmos|screenx)\b/i,
  /\b(?:2d|3d|imax|dolby|atmos|bms|bookmyshow|district|pvr|inox|cinepolis|connplex)\b/i,
  /\b(?:recliner|recliners|centre|center|prime|executive|classic|first\s+class|second\s+class|sofa)\b/i,
  /\b(?:hindi|telugu|tamil|english|kannada|malayalam|marathi|punjabi|bengali)\b/i,
  /\b(?:rupees?|rs|₹|\d+\s*km|\d+\s*(?:am|pm))\b/i
];

/**
 * Picks the highest-scoring hypothesis among SpeechRecognitionResult alternatives.
 */
export function pickBestVoiceAlternative(result) {
  if (!result || result.length === 0) return '';
  if (result.length === 1) return (result[0]?.transcript || '').trim();

  let bestText = (result[0]?.transcript || '').trim();
  let bestScore = -999;

  for (let i = 0; i < result.length; i++) {
    const alt = result[i];
    const raw = (alt?.transcript || '').trim();
    if (!raw) continue;
    const conf = typeof alt.confidence === 'number' && alt.confidence > 0 ? alt.confidence : 0.7 - i * 0.06;
    const normalized = normalizeVoiceTranscript(raw);
    let score = conf * 100 - i * 2;
    for (const rx of DOMAIN_BONUS_REGEXES) {
      if (rx.test(normalized)) score += 9;
    }
    if (score > bestScore) {
      bestScore = score;
      bestText = raw;
    }
  }
  return bestText;
}

/**
 * Converts spoken English/Hinglish rupee amounts into clean numeric strings.
 * Examples:
 *  - "three hundred rupees" -> "300 rupees"
 *  - "two fifty rupees" -> "250 rupees"
 *  - "one eighty each" -> "180 each"
 *  - "four hundred fifty" -> "450"
 *  - "1 thousand" -> "1000"
 */
function normalizeSpokenNumbers(text) {
  let s = text;

  const onePat = Object.keys(ONES).join('|');
  const tenPat = Object.keys(TENS).join('|');

  // "one thousand five hundred" / "two thousand"
  s = s.replace(
    new RegExp(`\\b(${onePat}|\\d)\\s+thousand(?:\\s+(${onePat}|\\d)\\s+hundred)?\\b`, 'gi'),
    (_, th, hu) => {
      const tVal = ONES[th.toLowerCase()] ?? parseInt(th, 10);
      const hVal = hu ? (ONES[hu.toLowerCase()] ?? parseInt(hu, 10)) : 0;
      return String(tVal * 1000 + hVal * 100);
    }
  );

  // "three hundred fifty" / "three hundred and fifty" / "four hundred"
  s = s.replace(
    new RegExp(`\\b(${onePat}|\\d)\\s+hundred(?:\\s+(?:and\\s+)?(?:(${tenPat})(?:\\s+(${onePat}))?|(${onePat})))?\\b`, 'gi'),
    (_, h, t, o1, o2) => {
      const hVal = ONES[h.toLowerCase()] ?? parseInt(h, 10);
      const tVal = t ? TENS[t.toLowerCase()] : 0;
      const oVal = o1 ? ONES[o1.toLowerCase()] : o2 ? ONES[o2.toLowerCase()] : 0;
      return String(hVal * 100 + tVal + oVal);
    }
  );

  // Shorthand Indian prices spoken as "two fifty rupees", "three twenty each", "one eighty rs"
  s = s.replace(
    new RegExp(`\\b(one|two|three|four|five|six|seven|eight|nine)\\s+(${tenPat})(?:\\s+(one|two|three|four|five|six|seven|eight|nine))?\\b(?=\\s*(?:rupees?|rs\\.?|inr|bucks|each|per|ticket|budget|only|$))`, 'gi'),
    (_, h, t, o) => {
      const hVal = ONES[h.toLowerCase()];
      const tVal = TENS[t.toLowerCase()];
      const oVal = o ? ONES[o.toLowerCase()] : 0;
      return String(hVal * 100 + tVal + oVal);
    }
  );

  // Spoken ticket quantities & distances & times: "twenty five" -> "25", "two tickets" kept or digitized cleanly
  s = s.replace(
    new RegExp(`\\b(${tenPat})\\s+(one|two|three|four|five|six|seven|eight|nine)\\b`, 'gi'),
    (_, t, o) => String(TENS[t.toLowerCase()] + ONES[o.toLowerCase()])
  );

  // Convert standalone spoken numbers ONLY right before units (km/rupees/tickets/seats/am/pm)
  s = s.replace(
    new RegExp(`\\b(${onePat})\\s+(?=km\\b|kms\\b|kilomet(?:er|re)s?\\b|meters?\\b|rupees?\\b|rs\\.?\\b|inr\\b|tickets?\\b|seats?\\b|p\\.?m\\.?\\b|a\\.?m\\.?\\b|o'?clock\\b)`, 'gi'),
    (_, num) => `${ONES[num.toLowerCase()]} `
  );

  // "p.m." / "p m" / "a.m." / "a m" -> "pm" / "am" FIRST so time-word combo matches cleanly
  s = s.replace(/\bp\s*\.?\s*m\.?(?=\s|$|[,.!?])/gi, 'pm');
  s = s.replace(/\ba\s*\.?\s*m\.?(?=\s|$|[,.!?])/gi, 'am');

  // "seven thirty pm" / "6 thirty pm" / "7 15 pm" -> "7:30 pm" / "6:30 pm" / "7:15 pm"
  s = s.replace(
    new RegExp(`\\b(${onePat}|\\d{1,2})\\s+(thirty|30|fifteen|15|forty\\s*five|45|zero\\s*zero|o'?clock)\\s*(am|pm)\\b`, 'gi'),
    (_, h, mm, ap) => {
      const hVal = ONES[h.toLowerCase()] ?? parseInt(h, 10);
      const minMap = { thirty: '30', fifteen: '15', 'forty five': '45', fortyfive: '45', 'zero zero': '00', oclock: '00', "o'clock": '00' };
      const cleanMin = minMap[mm.toLowerCase().replace(/\s+/g, ' ')] || mm;
      return `${hVal}:${cleanMin} ${ap.toLowerCase()}`;
    }
  );

  return s;
}

/**
 * Normalizes noisy Web Speech transcripts into clean cinema-domain text.
 */
export function normalizeVoiceTranscript(raw) {
  if (!raw) return '';
  let s = String(raw).replace(/\s+/g, ' ').trim();

  // Strip polite wake/filler prefixes that confuse title extraction
  s = s.replace(/^(?:hey|ok|okay|hi|hello)\s+(?:cine\s*pilot|cinepilot|agent|assistant|buddy)[,.]?\s*/i, '');

  // Phonetic fixes for common booking apps
  const replacements = [
    [/\bbook\s*my\s*show\b/gi, 'BookMyShow'],
    [/\bb\s*\.?\s*m\s*\.?\s*s\.?\b/gi, 'BMS'],
    [/\b(?:d|p)\s*m\s*s\b/gi, 'BMS'],
    [/\b(?:the\s+strict|de\s*strict|distinct\s+app|district\s+app)\b/gi, 'District'],
    [/\bp\s*\.?\s*v\s*\.?\s*r\.?\b/gi, 'PVR'],
    [/\b(?:i\s*nox|in\s*ox|eye\s*nox)\b/gi, 'INOX'],
    [/\b(?:cine\s*polish|sini\s*polis|cine\s*police|sine\s*polis)\b/gi, 'Cinepolis'],
    [/\b(?:con\s*plex|corn\s*plex|conn\s*plex|konplex)\b/gi, 'CONNPLEX'],
    [/\bs\s*\.?\s*r\s*\.?\s*k\.?(?:'s|s)?\b/gi, "SRK's"],
    [/\b(?:shah\s*rukh|sha\s*rukh|sharukh|saruk)\s*(?:khan)?(?:'s)?\b/gi, 'Shah Rukh Khan'],

    // Phonetic fixes for screen formats
    [/\b(?:i\s*max|eye\s*max|hi\s*max|i\s*mex|imex|i\s+am\s+x|i\s+marks)\b/gi, 'IMAX'],
    [/\b(?:four|for|4)\s*d\s*x\b/gi, '4DX'],
    [/\bm\s*x\s*(?:four|for|4)\s*d\b/gi, 'MX4D'],
    [/\b(?:screen\s+ex|screen\s+x)\b/gi, 'SCREENX'],
    [/\b(?:dolby\s+at\s*most|dolby\s+almost|doll\s*be\s+atmos|dolby\s+atoms?)\b/gi, 'Dolby Atmos'],
    [/\b(?:two|too|to|2)\s*(?:-\s*)?(?:d|dee)(?=\b|\s|$)/gi, '2D'],
    [/\b(?:three|tree|free|3)\s*(?:-\s*)?(?:d|dee)(?=\b|\s|$)/gi, '3D'],

    // Homophones for ticket counts (guarded so "search for tickets" stays "for tickets"!)
    [/\b(?:to|too)\s+(?=(?:movie\s+|2d\s+|3d\s+|imax\s+|centre\s+|center\s+|recliner\s+)?(?:tickets?|seats?)\b)/gi, 'two '],
    [/(?<!\b(?:search|find|look|looking|check|checking|pay|paying|ask|asking|wait|waiting|booked|buy|want)\s+)\bfor\s+(?=(?:2d\s+|3d\s+|imax\s+|centre\s+|center\s+|recliner\s+)?(?:tickets?|seats?)\b)/gi, 'four '],
    [/\bfree\s+(?=(?:2d\s+|3d\s+|imax\s+|centre\s+|center\s+|recliner\s+)?(?:tickets?|seats?)\b)/gi, 'three '],
    [/\bwon\s+(?=(?:ticket|seat)\b)/gi, 'one '],

    // Seat terms
    [/\b(?:rick\s*liner|re\s*cliner|recline\s*her|decliner|reklainer|reclainer)s?\b/gi, 'recliner'],
    [/\b(?:senter|sentre|center)\b/gi, 'centre'],
    [/\bfirst\s*-\s*class\b/gi, 'first class'],
    [/\bsecond\s*-\s*class\b/gi, 'second class'],

    // Units & distances (never swallow trailing space after "km"!)
    [/\bk\.?\s*m\.?s?(?=\s|$|[,.!?])/gi, 'km'],
    [/\b(?:rupee|rupes|rupees|rupis|rupya|r\.?\s*s\.?)(?=\s|$|[,.!?])/gi, 'rupees'],
    [/\bwith\s+in\b/gi, 'within'],

    // Split Indian city names commonly broken by Web Speech
    [/\btade\s*palli\s*gudem\b/gi, 'Tadepalligudem'],
    [/\btadepalli\s+gudem\b/gi, 'Tadepalligudem'],
    [/\bhyder\s+abad\b/gi, 'Hyderabad'],
    [/\bvijaya\s+wada\b/gi, 'Vijayawada'],
    [/\braja\s+mundry\b/gi, 'Rajahmundry'],
    [/\bbenga\s+luru\b/gi, 'Bengaluru'],
    [/\bbanga\s+lore\b/gi, 'Bengaluru'],
    [/\bvisakha\s+patnam\b/gi, 'Visakhapatnam'],
    [/\bkora\s+mangala\b/gi, 'Koramangala'],
    [/\bgu\s+ru\s+gram\b/gi, 'Gurugram'],
    [/\bcoimba\s+tore\b/gi, 'Coimbatore'],
    [/\bsri\s*sesh\s*mahal\b/gi, 'Sri Seshmahal']
  ];

  for (const [pat, rep] of replacements) {
    s = s.replace(pat, rep);
  }

  // Run spoken-number conversion AFTER phonetic word fixes
  s = normalizeSpokenNumbers(s);

  // Clean accidental duplicate "IMAX IMAX", "BMS BMS", "2D 2D"
  s = s.replace(/\b(IMAX|2D|3D|4DX|BMS|PVR|INOX|recliner|tickets?)\s+\1\b/gi, '$1');

  return s.replace(/\s+/g, ' ').trim();
}

/**
 * Merges a new speech chunk onto an existing committed transcript while removing
 * boundary word overlaps caused by Chrome continuous-mode restarts.
 */
export function mergeTranscriptChunks(prevText, nextText) {
  const a = String(prevText || '').trim();
  const b = String(nextText || '').trim();
  if (!a) return b;
  if (!b) return a;

  const aw = a.split(/\s+/);
  const bw = b.split(/\s+/);
  const maxOverlap = Math.min(6, aw.length, bw.length);

  for (let len = maxOverlap; len >= 1; len--) {
    const tail = aw.slice(aw.length - len).join(' ').toLowerCase();
    const head = bw.slice(0, len).join(' ').toLowerCase();
    if (tail === head) {
      return [...aw, ...bw.slice(len)].join(' ');
    }
  }
  return `${a} ${b}`;
}
