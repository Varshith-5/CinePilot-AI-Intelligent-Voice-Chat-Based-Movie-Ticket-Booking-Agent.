/**
 * High-accuracy natural-language & voice prompt parser for movie ticket booking.
 * Extracts:
 *  - movieQuery (+ actorHint)
 *  - ticketCount
 *  - maxPricePerTicket / minPricePerTicket (handles per-ticket vs total)
 *  - radiusKm
 *  - city + areaHint + useCurrentLocation (supports 36+ Indian cities + arbitrary localities!)
 *  - formats / screen types (2D, 3D, IMAX, IMAX 2D, IMAX 3D, 4DX, 4DX 3D, MX4D, ScreenX, ICE, Dolby Atmos, PXL, EPIQ, Onyx, Laser)
 *  - language
 *  - seatPosition + seatCategories + adjacent
 *  - dateLabel + timeSlot + exactTimeFilter (after/before/around/between)
 *  - platform (BMS, District/"distinct", PVR INOX, Cinepolis, Demo)
 */
import {
  ACTOR_MOVIE_HINTS,
  CITY_PRESETS,
  INVALID_CITY_WORDS,
  PLATFORMS,
  SCREEN_FORMATS,
  SEAT_CATEGORIES,
  SEAT_POSITIONS,
  SUPPORTED_LANGUAGES,
  findCityPreset,
  isValidCityName
} from './constants.js';
import { normalizeVoiceTranscript } from './voice-normalizer.js';

const NUMBER_WORDS = {
  a: 1,
  an: 1,
  single: 1,
  one: 1,
  ek: 1,
  couple: 2,
  two: 2,
  do: 2,
  three: 3,
  teen: 3,
  four: 4,
  char: 4,
  chaar: 4,
  five: 5,
  paanch: 5,
  six: 6,
  chhe: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10
};

function wordToNumber(token) {
  if (!token) return null;
  const clean = token.toLowerCase().trim();
  if (/^\d+$/.test(clean)) return parseInt(clean, 10);
  if (Object.prototype.hasOwnProperty.call(NUMBER_WORDS, clean)) {
    return NUMBER_WORDS[clean];
  }
  return null;
}

function escapeRegExp(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function titleCase(str) {
  return str
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean)
    .map((w) => {
      if (w.length <= 3 && /^[ivx]+$/i.test(w)) return w.toUpperCase();
      if (/^(kgf|rrr|ddlj|srr|ba|bms)$/i.test(w)) return w.toUpperCase();
      return w.charAt(0).toUpperCase() + w.slice(1);
    })
    .join(' ');
}

function detectPlatform(text) {
  const lower = text.toLowerCase();
  if (/\b(demo|sandbox|simulator|test\s*mode|mock)\b/.test(lower)) return 'demo';
  if (/\b(bms|book\s*my\s*show|bookmyshow)\b/.test(lower)) return 'bms';
  // Users frequently write/speak "distinct" when referring to Zomato's "District" app
  if (/\b(district|distinct|zomato\s*movies?)\b/.test(lower)) return 'district';
  // Only switch platform to PVR/Cinepolis when explicitly asked ("on pvr" / "from cinepolis"),
  // NOT when specifying a venue like "on BMS at PVR Phoenix" or "at INOX Inorbit"!
  if (/\b(?:on|from|via|using)\s+(?:pvr\s*inox|pvr|inox)(?:\s+(?:app|site|website|portal))?\b/.test(lower) &&
      !/\b(?:on|from|via)\s+(?:pvr|inox)\s+(?!app\b|site\b|website\b|portal\b|online\b)[a-z]{3,}/.test(lower)) {
    return 'pvrinox';
  }
  if (/\b(?:on|from|via|using)\s+cinepolis(?:\s+(?:app|site|website|portal))?\b/.test(lower) &&
      !/\b(?:on|from|via)\s+cinepolis\s+(?!app\b|site\b|website\b|portal\b|online\b)[a-z]{3,}/.test(lower)) {
    return 'cinepolis';
  }
  return null;
}

const THEATRE_CHAINS = [
  'connplex(?:\\s+signature)?(?:\\s+cinemas?)?',
  'pvr\\s*imax',
  'pvr\\s*luxe',
  'pvr\\s*icon',
  'pvr\\s*director\\s*cut',
  'pvr\\s*inox',
  'pvr',
  'inox\\s*megaplex',
  'inox\\s*insignia',
  'inox',
  'cinepolis',
  'miraj\\s*cinemas?',
  'miraj',
  'amb\\s*cinemas?',
  'asian\\s*cinemas?',
  'prasads?',
  'sathyam',
  'carnival',
  'wave\\s*cinemas?',
  'moviemax',
  'mukta\\s*a2',
  'sterling',
  'imax\\s+wadala'
];

/**
 * Extracts a requested theatre / cinema chain (e.g. "at PVR Phoenix", "in INOX Megaplex", "at Cinepolis Andheri").
 */
function detectPreferredTheatre(text) {
  const chainPattern = THEATRE_CHAINS.join('|');
  const stopWords = new Set([
    'in', 'on', 'at', 'from', 'for', 'of', 'with', 'near', 'around', 'after', 'before',
    'under', 'below', 'max', 'upto', 'within', 'between', 'and', 'or', 'today', 'tomorrow',
    'tonight', 'weekend', 'morning', 'afternoon', 'evening', 'night', 'bms', 'bookmyshow',
    'district', 'distinct', 'demo', 'app', 'site', 'website', 'portal', 'screen', 'show',
    'ticket', 'tickets', 'seat', 'seats', 'centre', 'center', 'recliner', 'recliners',
    '2d', '3d', '4dx', 'mx4d', 'imax', 'dolby', 'atmos', 'hindi', 'english', 'tamil', 'telugu',
    'rs', 'rupees', 'inr', 'km', 'kms', 'am', 'pm'
  ]);

  const explicitRe = new RegExp(
    `\\b(?:at|in|prefer|theatre|theater|cinema)\\s+((?:${chainPattern})(?:\\s+(?:[-–—]\\s*)?[a-z0-9][a-z0-9&-]{1,18}){0,3})`,
    'i'
  );
  const m = text.match(explicitRe);
  if (m && m[1]) {
    const words = m[1].split(/\s+/);
    const kept = [];
    for (let i = 0; i < words.length; i++) {
      const w = words[i];
      const clean = w.toLowerCase().replace(/[^a-z0-9]/g, '');
      if (i > 0 && (stopWords.has(clean) || /^\d+$/.test(clean) || /^₹/.test(w))) break;
      kept.push(w);
    }
    const cleaned = kept.join(' ').replace(/[-–—,\s]+$/g, '').trim();
    if (cleaned.length >= 3) return titleCase(cleaned);
  }

  // Fallback for local theatres like "at Sri Seshmahal", "at Sri Seshmahal Theatre", "at Lakshmi Talkies"
  const localVenueRe = /\b(?:at|in|prefer)\s+((?:sri|sree|shri|sai|new|royal|grand|laxmi|lakshmi|[a-z][a-z'-]{2,})\s+(?:[a-z][a-z'-]{2,}\s+){0,2}(?:theatre|theater|cinemas?|talkies|multiplex|megaplex|plex|signature|seshmahal|mahal))\b/i;
  const lm = text.match(localVenueRe);
  if (lm && lm[1]) {
    const cleaned = lm[1].replace(/\s+/g, ' ').trim();
    if (cleaned.length >= 5) return titleCase(cleaned);
  }

  return null;
}

function detectAction(text) {
  const lower = text.toLowerCase().trim();
  if (/^(cancel|stop|abort|never\s*mind|quit)\b/.test(lower)) return 'cancel';
  if (/^(resume|continue|carry on|go ahead|proceed)\b/.test(lower)) return 'resume';
  if (/^(help|what can you do|commands|how does this work)\b/.test(lower)) return 'help';
  if (/\b(try demo|open demo|launch demo|run demo|demo mode)\b/.test(lower) && !/\bfor\b|\bof\b/.test(lower)) {
    return 'demo';
  }
  if (/^(status|where are we|progress)\b/.test(lower)) return 'status';
  if (
    /\b(change|update|set|make it|instead|switch to|switch|raise|increase|lower|bump|use)\b/.test(lower) &&
    !/\b(book|find|search|watch)\b/.test(lower)
  ) {
    return 'update';
  }
  if (/\b(search|find|show|check|look\s*for|available)\b/.test(lower) && !/\bbook\b/.test(lower)) {
    return 'search';
  }
  return 'book';
}

function detectTicketCount(text) {
  const lower = text.toLowerCase();

  if (/\bcouple\s+(?:of\s+)?(?:tickets?|seats?)\b/.test(lower)) return 2;

  const numWordPattern = Object.keys(NUMBER_WORDS).join('|');
  const modWords =
    '(?:movie|cinema|imax|4dx|mx4d|3d|2d|screenx|ice|dolby|atmos|pxl|epiq|onyx|laser|centre|center|middle|front|back|recliner|recliners|prime|vip|gold|luxe|executive|classic|royal|silver|normal|balcony|best|standard|hindi|english|tamil|telugu|kannada|malayalam|punjabi|marathi|bengali|gujarati)';
  const directRe = new RegExp(
    `\\b(\\d{1,2}|${numWordPattern})\\s+(?:${modWords}\\s+){0,4}(?:tickets?|seats?|tkts?|passes?)\\b`,
    'i'
  );
  const directMatch = lower.match(directRe);
  if (directMatch) {
    const val = wordToNumber(directMatch[1]);
    if (val && val >= 1 && val <= 10) return val;
  }

  const peopleRe = new RegExp(
    `\\bfor\\s+(\\d{1,2}|${numWordPattern})\\s+(?:people|persons?|friends?|members?|of\\s+us)\\b`,
    'i'
  );
  const peopleMatch = lower.match(peopleRe);
  if (peopleMatch) {
    const val = wordToNumber(peopleMatch[1]);
    if (val && val >= 1 && val <= 10) return val;
  }

  const updateRe = new RegExp(
    `\\b(?:make\\s+it|change\\s+(?:it\\s+|tickets?\\s+)?to|need|want)\\s+(\\d{1,2}|${numWordPattern})(?:\\s+tickets?|\\s+seats?)?\\b`,
    'i'
  );
  const updateMatch = lower.match(updateRe);
  if (updateMatch) {
    const val = wordToNumber(updateMatch[1]);
    if (val && val >= 1 && val <= 10) return val;
  }

  return null;
}

function detectPrice(text, ticketCount) {
  const lower = text.toLowerCase();
  let maxPricePerTicket = null;
  let minPricePerTicket = null;

  // Guard against matching times ("5 to 9 pm") or dimensions ("2 to 3d")
  const rangeMatch = lower.match(
    /(?:between|from)?\s*(?:₹|rs\.?|inr)?\s*(\d{2,4})\s*(?:to|and|-)\s*(?:₹|rs\.?|inr)?\s*(\d{2,4})\s*(?:rupees?|rs\.?|inr|bucks|\/-)?/i
  );
  if (rangeMatch && !/\b(?:pm|am|km|meter|m|days?|hrs?|hours?)\b/.test(rangeMatch[0])) {
    const a = parseInt(rangeMatch[1], 10);
    const b = parseInt(rangeMatch[2], 10);
    if (a >= 50 && b >= 50 && b >= a && b <= 5000) {
      minPricePerTicket = a;
      maxPricePerTicket = b;
    }
  }

  if (maxPricePerTicket === null) {
    const maxPatterns = [
      /(?:under|below|less\s+than|max(?:imum)?|up\s*to|upto|not\s+more\s+than|within|budget\s+(?:of|is|to)?|raise\s+budget\s+to|change\s+budget\s+to|price\s+(?:of|under|below))\s*(?:₹|rs\.?|inr)?\s*(\d{2,4})\s*(?:rupees?|rs\.?|inr|bucks|\/-)?(?:\s*(?:in\s+)?(?:each|per)(?:\s+ticket|\s+seat)?|\s*total|\s*all)?/i,
      /(?:₹|rs\.?|inr)\s*(\d{2,4})\s*(?:max|or\s+less|each|per\s+ticket|per\s+seat|total)?/i,
      /(\d{2,4})\s*(?:rupees?|rs\.?|inr|bucks|\/-)\s*(?:(?:in\s+)?each(?:\s+ticket|\s+seat)?|per\s+ticket|per\s+seat|or\s+less|max|total)?/i
    ];

    for (const pat of maxPatterns) {
      const m = lower.match(pat);
      if (m) {
        const val = parseInt(m[1], 10);
        if (val >= 50 && val <= 10000) {
          const full = m[0];
          const isTotal = /\btotal\b|\ball\b/.test(full) && !/\beach\b|\bper\b/.test(full);
          if (isTotal && ticketCount && ticketCount > 1) {
            maxPricePerTicket = Math.floor(val / ticketCount);
          } else {
            maxPricePerTicket = val;
          }
          break;
        }
      }
    }
  }

  return { maxPricePerTicket, minPricePerTicket };
}

function detectRadiusKm(text) {
  const lower = text.toLowerCase();
  const kmPatterns = [
    /(?:with\s*in|within|inside|under|radius\s+of|around|near)\s+(?:the\s+)?(?:radius\s+of\s+)?(\d+(?:\.\d+)?)\s*(?:km|kms|kilometer|kilometers|kilometre|kilometres)\b/i,
    /(\d+(?:\.\d+)?)\s*(?:km|kms|kilometer|kilometers|kilometre|kilometres)\s*(?:radius|away|near|around|range)?/i
  ];
  for (const pat of kmPatterns) {
    const m = lower.match(pat);
    if (m) {
      const val = parseFloat(m[1]);
      if (Number.isFinite(val) && val > 0 && val <= 100) return val;
    }
  }

  const mPatterns = [
    /(?:with\s*in|within|inside|under|radius\s+of)\s+(\d{3,4})\s*(?:m|meter|meters|metre|metres)\b/i
  ];
  for (const pat of mPatterns) {
    const m = lower.match(pat);
    if (m) {
      const val = parseFloat(m[1]);
      if (Number.isFinite(val) && val >= 100) return Math.round((val / 1000) * 100) / 100;
    }
  }

  return null;
}

/**
 * Extracts city, locality/areaHint, and whether the user asked for "near me".
 * Works across 36+ Indian city presets AND arbitrary Indian cities/localities!
 */
function detectLocation(text) {
  const lower = text.toLowerCase();
  const nearMe = /\b(near\s*me|nearby|around\s*me|closest|nearest|my\s+location|gps)\b/.test(lower);
  let city = null;
  let areaHint = null;

  // 1. Check all preset cities & neighborhood aliases
  const matchedPreset = findCityPreset(lower);
  if (matchedPreset) {
    city = matchedPreset.name;
    // Detect if user named a specific locality inside that city (e.g. "Koramangala", "Andheri")
    for (const alias of matchedPreset.aliases) {
      if (alias === matchedPreset.name.toLowerCase() || alias === 'bombay' || alias === 'madras' || alias === 'calcutta' || alias === 'poona' || alias === 'blr' || alias === 'hyd' || alias === 'bangalore' || alias === 'ncr' || alias === 'new delhi' || alias === 'gurgaon') {
        continue;
      }
      const re = new RegExp(`\\b${escapeRegExp(alias)}\\b`, 'i');
      if (re.test(lower)) {
        areaHint = titleCase(alias);
        break;
      }
    }
  }

  // 2. Fallback: explicit "location: Nagpur", "change location to Bhopal", "in <Place>"
  const nonLocations = INVALID_CITY_WORDS;

  if (!city) {
    const locPatterns = [
      /\b(?:location|city)\s*(?:is|to|:)?\s+([a-z][a-z-]{2,22}(?:\s+[a-z][a-z-]{2,15})??)(?=\s+(?:within|under|below|near|for|on|from|at|today|tomorrow|tonight|morning|afternoon|evening|night|and|with|in\s+2d|in\s+3d|in\s+imax|₹|rs\b|\d)|[,.!?]|$)/gi,
      /\b(?:in|at|near)\s+([a-z][a-z-]{2,20}(?:\s+[a-z][a-z-]{2,15})??)(?=\s+(?:within|under|below|for|on\s+(?:bms|district|distinct|pvr|inox|cinepolis|demo)|in\s+(?:2d|3d|4dx|imax|dolby|hindi|english|tamil|telugu)|today|tomorrow|tonight|weekend|morning|afternoon|evening|night|and\s+select|select|with\s+centre|₹|rs\b|\d+\s*(?:km|rupees|rs|am|pm))|[,.!?]|$)/gi
    ];
    for (const pat of locPatterns) {
      for (const m of text.matchAll(pat)) {
        if (!m || !m[1]) continue;
        const candidate = m[1].trim();
        const words = candidate.toLowerCase().split(/\s+/);
        if (
          words.every((w) => !nonLocations.has(w)) &&
          isValidCityName(candidate)
        ) {
          city = titleCase(candidate);
          break;
        }
      }
      if (city) break;
    }
  }

  // If user explicitly names a city (e.g. "in Hyderabad") without saying "near me", prefer that city!
  const useCurrentLocation = nearMe ? true : city ? false : null;
  return { useCurrentLocation, city, areaHint };
}

/**
 * Extracts screen/projection formats accurately (handles compound formats like IMAX 3D, IMAX 2D, 4DX 3D, Dolby Atmos).
 * Avoids double-counting base "3D" inside "IMAX 3D" or "2D" inside "IMAX 2D".
 */
function detectFormats(text) {
  const lower = text.toLowerCase();
  const matched = [];
  let masked = lower;

  // Allow explicit reset to "any format" / "any screen"
  if (/\b(?:any|all)\s+(?:format|formats|screen|screens)\b/.test(lower)) {
    return { formats: [], clearFormats: true };
  }

  // Scan SCREEN_FORMATS in priority order (compound formats first!)
  for (const fmt of SCREEN_FORMATS) {
    if (fmt.pattern.test(masked)) {
      if (!matched.includes(fmt.id)) matched.push(fmt.id);
      // Mask out matched span so "IMAX 3D" doesn't also emit standalone "IMAX" and "3D"
      masked = masked.replace(new RegExp(fmt.pattern.source, 'gi'), ' ');
    }
  }

  // Normalize standalone "normal screen" / "regular screen" -> 2D if nothing else matched
  if (matched.length === 0 && /\b(?:normal|regular|standard)\s+(?:screen|show|format)\b/.test(lower)) {
    matched.push('2D');
  }

  return { formats: matched, clearFormats: false };
}

function detectLanguage(text) {
  for (const lang of SUPPORTED_LANGUAGES) {
    const re = new RegExp(`\\b${lang}\\b`, 'i');
    if (re.test(text)) return lang;
  }
  return null;
}

function detectSeatPreferences(text) {
  const lower = text.toLowerCase();
  const seatCategories = [];
  for (const cat of SEAT_CATEGORIES) {
    for (const syn of cat.synonyms) {
      const re = new RegExp(`\\b${escapeRegExp(syn)}\\b`, 'i');
      if (re.test(lower)) {
        if (!seatCategories.includes(cat.id)) seatCategories.push(cat.id);
        break;
      }
    }
  }

  let seatPosition = null;
  for (const pos of SEAT_POSITIONS) {
    for (const syn of pos.synonyms) {
      const re = new RegExp(`\\b${escapeRegExp(syn)}\\b`, 'i');
      if (re.test(lower)) {
        seatPosition = pos.id;
        break;
      }
    }
    if (seatPosition) break;
  }

  const adjacent = !/\b(separate|split|not\s+together|anywhere)\b/.test(lower);
  return { seatCategories, seatPosition, adjacent };
}

function toMinutes(h, m, ap) {
  let hh = parseInt(h, 10);
  const mm = parseInt(m || '0', 10);
  const mer = ap.toLowerCase();
  if (mer === 'pm' && hh < 12) hh += 12;
  if (mer === 'am' && hh === 12) hh = 0;
  return hh * 60 + mm;
}

function detectShowtime(text) {
  const lower = text.toLowerCase();
  let dateLabel = null;
  if (/\b(?:today|tonight)\b/.test(lower)) dateLabel = 'today';
  else if (/\b(?:tomorrow|tmrw)\b/.test(lower)) dateLabel = 'tomorrow';
  else if (/\b(?:this\s+weekend|weekend)\b/.test(lower)) dateLabel = 'weekend';
  else {
    const dayMatch = lower.match(/\b(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/);
    if (dayMatch) dateLabel = dayMatch[1];
  }

  let timeSlot = null;
  if (/\bmorning\b/.test(lower)) timeSlot = 'morning';
  else if (/\b(?:afternoon|matinee)\b/.test(lower)) timeSlot = 'afternoon';
  else if (/\bevening\b/.test(lower)) timeSlot = 'evening';
  else if (/\b(?:night|late\s+show|tonight)\b/.test(lower)) timeSlot = 'night';

  let exactTime = null;
  let exactTimeFilter = null;

  const betweenMatch = lower.match(
    /\bbetween\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)\s+(?:and|to|-)\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/
  );
  if (betweenMatch) {
    exactTime = betweenMatch[0].trim();
    exactTimeFilter = {
      op: 'between',
      minMins: toMinutes(betweenMatch[1], betweenMatch[2], betweenMatch[3]),
      maxMins: toMinutes(betweenMatch[4], betweenMatch[5], betweenMatch[6])
    };
  } else {
    const singleMatch = lower.match(/\b(after|before|around|at)\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/);
    if (singleMatch) {
      exactTime = singleMatch[0].trim();
      exactTimeFilter = {
        op: singleMatch[1],
        mins: toMinutes(singleMatch[2], singleMatch[3], singleMatch[4])
      };
    } else {
      const bareMatch = lower.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/);
      if (bareMatch) {
        exactTime = bareMatch[0].trim();
        exactTimeFilter = {
          op: 'around',
          mins: toMinutes(bareMatch[1], bareMatch[2], bareMatch[3])
        };
      }
    }
  }

  return { dateLabel, timeSlot, exactTime, exactTimeFilter };
}

function cleanCandidateTitle(raw, actorKeys, cityName, areaHint) {
  let s = (raw || '').trim();
  if (!s) return '';

  // Remove possessive actor prefixes like "srk's "
  for (const key of actorKeys) {
    s = s.replace(new RegExp(`\\b${escapeRegExp(key)}(?:'s|’s)\\s*`, 'i'), ' ');
  }

  // Strip formats & languages that leaked next to the title
  for (const fmt of SCREEN_FORMATS) {
    s = s.replace(new RegExp(fmt.pattern.source, 'gi'), ' ');
  }
  for (const lang of SUPPORTED_LANGUAGES) {
    s = s.replace(new RegExp(`\\b${lang}\\b`, 'gi'), ' ');
  }

  // Strip city / locality names
  if (cityName) {
    s = s.replace(new RegExp(`\\b(?:in|at|near)?\\s*${escapeRegExp(cityName)}\\b`, 'gi'), ' ');
  }
  if (areaHint) {
    s = s.replace(new RegExp(`\\b(?:in|at|near)?\\s*${escapeRegExp(areaHint)}\\b`, 'gi'), ' ');
  }

  // Strip leading/trailing filler & command words (preserve numbers like "2" in "War 2" / "Pushpa 2"!)
  s = s
    .replace(/^(?:please|hey|hi|can you|could you|i want to|i'd like to|book|find|search|get|buy|watch|show|check|me|tickets?|seats?|passes?|booking|of|for|the|movie|film|show|a|an)\b\s*/gi, '')
    .replace(/\b(?:movie|film|show|screen|format|tickets?|seats?|passes?|on|from|at|in|near|under|below|within|with|and|or|also|select|prefer)\s*$/gi, '')
    .replace(/^(?:one|two|three|four|five|six|ek|do|teen|char|\d+)\s+(?:tickets?|seats?)\s+(?:of|for)\s+/i, '')
    .replace(/^(?:of|for|the|movie|film|in|on|at)\s+/i, '')
    .replace(/[,.!?;:"“”]+$/g, '')
    .replace(/^[,.!?;:"“”]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  // Reject pure noise words
  if (
    s.length < 2 ||
    /^(?:bms|bookmyshow|district|distinct|pvr|inox|cinepolis|demo|it|that|this|centre|center|middle|front|back|recliner|recliners|prime|executive|classic|gold|luxe|vip|location|city|format|screen|any|tickets?|seats?)$/i.test(s)
  ) {
    return '';
  }
  return titleCase(s);
}

function extractActorAndMovie(text, cityName, areaHint, action) {
  const working = text.trim();
  let actorHint = null;

  const actorKeys = Object.keys(ACTOR_MOVIE_HINTS).sort((a, b) => b.length - a.length);
  for (const key of actorKeys) {
    const possessiveRe = new RegExp(`\\b${escapeRegExp(key)}(?:'s|’s|s)?\\b`, 'i');
    if (possessiveRe.test(working)) {
      actorHint = ACTOR_MOVIE_HINTS[key];
      break;
    }
  }

  // Never hallucinate a movie title on pure update commands ("change format to 3D", "change location to Pune")
  if (action === 'update' && !/\b(?:movie|film)\b/i.test(working)) {
    return { movieQuery: null, actorHint };
  }

  // 1. Quoted movie title (apostrophe-safe!)
  const quoted = working.match(/(?:^|\s)["“']([^"”']{2,50})["”'](?:\s|$|[,.!?])/);
  if (quoted && !/^(s|t)$/i.test(quoted[1].trim())) {
    const candidate = quoted[1].trim();
    if (!actorKeys.includes(candidate.toLowerCase())) {
      return { movieQuery: titleCase(candidate), actorHint };
    }
  }

  // 2. Clause after anchor words up to constraint boundaries
  const stopWords =
    '(?:movie|film|under|below|less\\s+than|max|upto|up\\s*to|within|with\\s*in|in\\s+radius|radius|near|nearby|around|from|on\\s+(?:bms|bookmyshow|district|distinct|pvr|inox|cinepolis|demo)|in\\s+(?:2d|3d|4dx|mx4d|imax|dolby|atmos|screenx|ice|hindi|english|tamil|telugu|kannada|malayalam|punjabi|bengali|marathi|gujarati)|at\\s+\\d|after\\s+\\d|before\\s+\\d|tomorrow|today|tonight|weekend|morning|afternoon|evening|night|and\\s+also|also\\s+select|select|with\\s+(?:centre|center|middle|recliner|prime|vip|gold|front|back)|₹|rs\\.?|\\d+\\s*(?:rupees?|rs|inr|km|am|pm))';

  const anchorPatterns = [
    new RegExp(`(?:tickets?|seats?|passes?|booking)\\s+(?:of|for)\\s+(.+?)(?=\\s+${stopWords}\\b|$)`, 'i'),
    new RegExp(`\\b(?:book|find|search|watch|show|check)\\s+(?:me\\s+)?(?:(?:\\d+|one|two|three|four|five|couple\\s+of)\\s+)?(?:(?:imax|4dx|3d|2d|hindi|english|tamil|telugu|centre|center|recliner|prime|vip|gold)\\s+){0,4}(?:(?:tickets?|seats?)\\s+)?(?:(?:of|for)\\s+)?(.+?)(?=\\s+${stopWords}\\b|$)`, 'i'),
    new RegExp(`(.+?)\\s+(?:movie|film)\\b`, 'i')
  ];

  let bestMovie = '';
  for (const pat of anchorPatterns) {
    const m = working.match(pat);
    if (m && m[1]) {
      const cleaned = cleanCandidateTitle(m[1], actorKeys, cityName, areaHint);
      if (cleaned) {
        bestMovie = cleaned;
        break;
      }
    }
  }

  // Also ensure we didn't keep trailing preposition like "in" before a city ("King In" -> "King")
  bestMovie = bestMovie.replace(/\s+\b(?:in|on|at|for|of|from|with|by)$/i, '').trim();

  return { movieQuery: bestMovie || null, actorHint };
}

/**
 * Main deterministic parser entry point.
 */
export function parseBookingPrompt(rawText, existingCriteria = null, defaults = {}) {
  const text = normalizeVoiceTranscript((rawText || '').trim());
  const action = detectAction(text);
  const platform = detectPlatform(text);
  const preferredTheatre = detectPreferredTheatre(text);
  const ticketCount = detectTicketCount(text);
  const { maxPricePerTicket, minPricePerTicket } = detectPrice(
    text,
    ticketCount || existingCriteria?.ticketCount || 2
  );
  const radiusKm = detectRadiusKm(text);
  const { useCurrentLocation, city, areaHint } = detectLocation(text);
  const { formats, clearFormats } = detectFormats(text);
  const language = detectLanguage(text);
  const { seatCategories, seatPosition, adjacent } = detectSeatPreferences(text);
  const { dateLabel, timeSlot, exactTime, exactTimeFilter } = detectShowtime(text);
  const { movieQuery, actorHint } = extractActorAndMovie(text, city, areaHint, action);

  const patch = {
    rawPrompt: text,
    action
  };
  if (platform) patch.platform = platform;
  if (preferredTheatre) patch.preferredTheatre = preferredTheatre;
  if (movieQuery) patch.movieQuery = movieQuery;
  if (actorHint) patch.actorHint = actorHint;
  if (ticketCount) patch.ticketCount = ticketCount;
  if (maxPricePerTicket !== null) patch.maxPricePerTicket = maxPricePerTicket;
  if (minPricePerTicket !== null) patch.minPricePerTicket = minPricePerTicket;
  if (radiusKm !== null) patch.radiusKm = radiusKm;
  if (useCurrentLocation !== null) patch.useCurrentLocation = useCurrentLocation;
  if (city) patch.city = city;
  if (areaHint) patch.areaHint = areaHint;
  if (clearFormats) patch.formats = [];
  else if (formats.length > 0) patch.formats = formats;
  if (language) patch.language = language;
  if (seatCategories.length > 0) patch.seatCategories = seatCategories;
  if (seatPosition) patch.seatPosition = seatPosition;
  if (/\b(separate|split|not\s+together|anywhere)\b/i.test(text)) patch.adjacent = false;
  else if (adjacent && (ticketCount || seatPosition || seatCategories.length)) patch.adjacent = true;
  if (dateLabel) patch.dateLabel = dateLabel;
  if (timeSlot) patch.timeSlot = timeSlot;
  if (exactTime) patch.exactTime = exactTime;
  if (exactTimeFilter) patch.exactTimeFilter = exactTimeFilter;

  const isFreshBooking = (action === 'book' || action === 'search' || action === 'demo') && Boolean(movieQuery);
  const base = isFreshBooking ? null : existingCriteria;

  // Track which requirements were EXPLICITLY provided by the user so intake asks for missing ones!
  const explicit = new Set(isFreshBooking ? [] : (existingCriteria?.providedFields || []));
  if (movieQuery) explicit.add('movie');
  if (city || useCurrentLocation === true) explicit.add('location');
  if (platform) explicit.add('platform');
  if (dateLabel || timeSlot || exactTime || exactTimeFilter) explicit.add('datetime');
  if (clearFormats || formats.length > 0 || language || /\b(?:any|all)\s+(?:format|screen|lang|language)\b/i.test(text)) {
    explicit.add('formatLang');
  }
  if (ticketCount) explicit.add('tickets');
  if (maxPricePerTicket !== null || minPricePerTicket !== null || /\b(?:any|no\s+limit|no\s+budget)\s*(?:budget|price)?\b/i.test(text)) {
    explicit.add('budget');
  }
  if (seatCategories.length > 0 || seatPosition || /\b(?:any|normal)\s+seats?\b/i.test(text)) {
    explicit.add('seats');
  }

  const merged = mergeCriteria(base, patch, defaults, { allowEmptyFormats: clearFormats });
  merged.providedFields = [...explicit];

  const missingFields = [];
  if (!merged.movieQuery && ['book', 'search'].includes(action)) {
    missingFields.push('movieQuery');
  }

  const missingRequirements = getMissingRequirements(merged);

  return {
    action,
    patch,
    criteria: merged,
    missingFields,
    missingRequirements,
    confidence: merged.movieQuery ? 0.9 : 0.45
  };
}

/**
 * Returns the list of booking requirements NOT yet explicitly specified by the user.
 */
export function getMissingRequirements(criteria) {
  const provided = new Set(criteria?.providedFields || []);
  const reqs = [
    { id: 'movie', label: 'Movie name' },
    { id: 'location', label: 'City / location (or near me)' },
    { id: 'platform', label: 'App (BMS / District / PVR / Cinepolis)' },
    { id: 'datetime', label: 'Date & showtime' },
    { id: 'formatLang', label: 'Screen type (2D/3D/IMAX) & language' },
    { id: 'tickets', label: 'Number of tickets' },
    { id: 'budget', label: 'Max budget per ticket' },
    { id: 'seats', label: 'Seat position & type (centre/recliner/etc.)' }
  ];
  return reqs.filter((r) => !provided.has(r.id));
}

export function mergeCriteria(base, patch, defaults = {}, options = {}) {
  const result = {
    movieQuery: null,
    actorHint: null,
    ticketCount: 2,
    maxPricePerTicket: null,
    minPricePerTicket: null,
    radiusKm: defaults.defaultRadiusKm || 5,
    useCurrentLocation: true,
    city: defaults.defaultCity || 'Mumbai',
    areaHint: null,
    preferredTheatre: null,
    seatCategories: [],
    seatPosition: 'center',
    adjacent: true,
    dateLabel: 'today',
    timeSlot: null,
    exactTime: null,
    exactTimeFilter: null,
    formats: [],
    language: null,
    platform: defaults.defaultPlatform || 'bms',
    providedFields: [],
    rawPrompt: '',
    ...(base || {})
  };

  if (!patch) return result;
  for (const [k, v] of Object.entries(patch)) {
    if (k === 'action') continue;
    if (v === undefined || v === null) continue;
    if (k === 'formats' && Array.isArray(v) && v.length === 0 && !options.allowEmptyFormats) continue;
    if (k !== 'formats' && Array.isArray(v) && v.length === 0) continue;
    result[k] = v;
  }
  return result;
}

/**
 * Optional LLM refinement using user's own API key (Gemini or OpenAI-compatible).
 */
export async function refineIntentWithLLM(rawText, localParsed, settings) {
  if (!settings || settings.llmProvider === 'none' || !settings.llmApiKey) {
    return localParsed;
  }

  const systemPrompt = [
    'You extract structured movie ticket booking parameters from a user message (English/Hinglish).',
    'Respond ONLY with a valid JSON object matching this schema (use null for unspecified fields):',
    '{',
    '  "movieQuery": string | null,',
    '  "actorHint": string | null,',
    '  "ticketCount": number | null,',
    '  "maxPricePerTicket": number | null,',
    '  "radiusKm": number | null,',
    '  "city": string | null,',
    '  "areaHint": string | null,',
    '  "useCurrentLocation": boolean | null,',
    '  "seatCategories": string[], // subset of ["recliner","luxe","gold","prime","executive","classic"]',
    '  "seatPosition": "center"|"front"|"back"|"aisle"|"corner"|null,',
    '  "dateLabel": string | null,',
    '  "timeSlot": "morning"|"afternoon"|"evening"|"night"|null,',
    '  "formats": string[], // e.g. ["2D"], ["3D"], ["IMAX 2D"], ["IMAX 3D"], ["4DX"], ["DOLBY ATMOS"], ["SCREENX"]',
    '  "language": string | null,',
    '  "platform": "bms"|"district"|"pvrinox"|"cinepolis"|"demo"|null',
    '}',
    'Note: "distinct" means "district" (District by Zomato).'
  ].join('\n');

  try {
    let jsonText = '';
    if (settings.llmProvider === 'gemini') {
      const model = settings.llmModel || 'gemini-2.5-flash';
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(settings.llmApiKey)}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            { role: 'user', parts: [{ text: `${systemPrompt}\n\nUser message: ${rawText}` }] }
          ],
          generationConfig: { temperature: 0, responseMimeType: 'application/json' }
        })
      });
      if (!res.ok) return localParsed;
      const data = await res.json();
      jsonText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    } else if (settings.llmProvider === 'openai') {
      const baseUrl = (settings.llmBaseUrl || 'https://api.openai.com/v1').replace(/\/$/, '');
      const model = settings.llmModel || 'gpt-4o-mini';
      const res = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${settings.llmApiKey}`
        },
        body: JSON.stringify({
          model,
          temperature: 0,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: rawText }
          ]
        })
      });
      if (!res.ok) return localParsed;
      const data = await res.json();
      jsonText = data?.choices?.[0]?.message?.content || '';
    } else {
      return localParsed;
    }

    const cleaned = jsonText.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
    const llmPatch = JSON.parse(cleaned);
    if (!llmPatch || typeof llmPatch !== 'object') return localParsed;
    if (llmPatch.platform && !PLATFORMS[llmPatch.platform]) delete llmPatch.platform;

    const merged = mergeCriteria(localParsed.criteria, llmPatch, {
      defaultPlatform: settings.defaultPlatform,
      defaultCity: settings.defaultCity,
      defaultRadiusKm: settings.defaultRadiusKm
    });
    const missingFields = [];
    if (!merged.movieQuery && ['book', 'search'].includes(localParsed.action)) {
      missingFields.push('movieQuery');
    }
    return {
      ...localParsed,
      criteria: merged,
      missingFields,
      confidence: merged.movieQuery ? 0.96 : 0.5,
      usedLLM: true
    };
  } catch {
    return localParsed;
  }
}

export function formatCriteriaSummary(c) {
  if (!c) return '';
  const parts = [];
  const platformName = PLATFORMS[c.platform]?.shortName || 'BMS';
  if (c.ticketCount) parts.push(`${c.ticketCount} ${c.ticketCount === 1 ? 'ticket' : 'tickets'}`);
  if (c.movieQuery) {
    parts.push(c.actorHint ? `${c.movieQuery} (${c.actorHint})` : c.movieQuery);
  }
  if (Array.isArray(c.formats) && c.formats.length) parts.push(c.formats.join(' / '));
  if (c.language) parts.push(c.language);
  if (c.preferredTheatre) parts.push(`@ ${c.preferredTheatre}`);
  if (c.maxPricePerTicket) parts.push(`under ₹${c.maxPricePerTicket} each`);
  const locStr = c.areaHint
    ? `${c.areaHint}, ${c.city}`
    : c.useCurrentLocation
      ? `near you (${c.city})`
      : c.city;
  if (c.radiusKm) parts.push(`within ${c.radiusKm} km of ${locStr}`);
  else if (locStr) parts.push(`in ${locStr}`);
  const seatDesc = [];
  if (c.seatPosition) seatDesc.push(c.seatPosition);
  if (Array.isArray(c.seatCategories) && c.seatCategories.length) {
    seatDesc.push(c.seatCategories.join(' / '));
  }
  if (seatDesc.length) parts.push(`${seatDesc.join(' · ')} seats`);
  if (c.dateLabel) parts.push(c.dateLabel);
  if (c.exactTime) parts.push(c.exactTime);
  else if (c.timeSlot) parts.push(c.timeSlot);
  parts.push(`on ${platformName}`);
  return parts.join(' • ');
}

export { CITY_PRESETS };
