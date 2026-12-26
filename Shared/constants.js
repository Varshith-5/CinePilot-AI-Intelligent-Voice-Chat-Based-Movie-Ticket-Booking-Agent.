/**
 * Shared constants, platform registries, 30+ Indian cities, screen format taxonomies,
 * seat taxonomies, and message protocol.
 */

export const STORAGE_KEYS = {
  SETTINGS: 'cinepilot_settings',
  CHAT_HISTORY: 'cinepilot_chat_history',
  ACTIVE_BOOKING: 'cinepilot_active_booking',
  LAST_CRITERIA: 'cinepilot_last_criteria',
  GEOCODE_CACHE: 'cinepilot_geocode_cache',
  PERMISSIONS_STATUS: 'cinepilot_permissions_status',
  PENDING_VOICE_START: 'cinepilot_pending_voice_start'
};

export const PLATFORMS = {
  bms: {
    id: 'bms',
    name: 'BookMyShow',
    shortName: 'BMS',
    baseUrl: 'https://in.bookmyshow.com',
    exploreUrl: (citySlug) => `https://in.bookmyshow.com/explore/movies-${citySlug}`,
    searchUrl: (query, citySlug) =>
      `https://in.bookmyshow.com/explore/movies-${citySlug}?search=${encodeURIComponent(query)}`,
    hostRegex: /(^|\.)bookmyshow\.com$/i,
    accent: '#f84464'
  },
  district: {
    id: 'district',
    name: 'District (Zomato)',
    shortName: 'District',
    baseUrl: 'https://www.district.in',
    exploreUrl: (citySlug) => `https://www.district.in/movies${citySlug ? `?city=${encodeURIComponent(citySlug)}` : ''}`,
    searchUrl: (query, citySlug) =>
      `https://www.district.in/movies?q=${encodeURIComponent(query)}${citySlug ? `&city=${encodeURIComponent(citySlug)}` : ''}`,
    hostRegex: /(^|\.)district\.in$/i,
    accent: '#8b5cf6'
  },
  pvrinox: {
    id: 'pvrinox',
    name: 'PVR INOX',
    shortName: 'PVR INOX',
    baseUrl: 'https://www.pvrcinemas.com',
    exploreUrl: () => 'https://www.pvrcinemas.com',
    searchUrl: (query) =>
      `https://www.pvrcinemas.com/movies?search=${encodeURIComponent(query)}`,
    hostRegex: /(^|\.)pvrcinemas\.com$/i,
    accent: '#f59e0b'
  },
  cinepolis: {
    id: 'cinepolis',
    name: 'Cinepolis',
    shortName: 'Cinepolis',
    baseUrl: 'https://cinepolisindia.com',
    exploreUrl: () => 'https://cinepolisindia.com',
    searchUrl: (query) =>
      `https://cinepolisindia.com/movies?search=${encodeURIComponent(query)}`,
    hostRegex: /(^|\.)cinepolisindia\.com$/i,
    accent: '#3b82f6'
  },
  demo: {
    id: 'demo',
    name: 'Demo Sandbox',
    shortName: 'Demo',
    baseUrl: 'demo',
    exploreUrl: () => 'src/demo/mock-cinema.html',
    searchUrl: (query) => `src/demo/mock-cinema.html?q=${encodeURIComponent(query)}`,
    hostRegex: /^demo$/i,
    accent: '#14b8a6'
  }
};

export const CITY_PRESETS = [
  { name: 'Mumbai', slug: 'mumbai', aliases: ['mumbai', 'bombay', 'navi mumbai', 'thane', 'bandra', 'andheri', 'dadar', 'powai', 'borivali'], lat: 19.076, lng: 72.8777 },
  { name: 'Delhi-NCR', slug: 'national-capital-region-ncr', aliases: ['delhi', 'ncr', 'new delhi', 'delhi-ncr', 'connaught place', 'saket', 'dwarka'], lat: 28.6139, lng: 77.209 },
  { name: 'Noida', slug: 'noida', aliases: ['noida', 'greater noida'], lat: 28.5355, lng: 77.391 },
  { name: 'Gurugram', slug: 'gurgaon', aliases: ['gurugram', 'gurgaon', 'cyberhub'], lat: 28.4595, lng: 77.0266 },
  { name: 'Ghaziabad', slug: 'ghaziabad', aliases: ['ghaziabad', 'indirapuram'], lat: 28.6692, lng: 77.4538 },
  { name: 'Faridabad', slug: 'faridabad', aliases: ['faridabad'], lat: 28.4089, lng: 77.3178 },
  { name: 'Bengaluru', slug: 'bengaluru', aliases: ['bengaluru', 'bangalore', 'blr', 'koramangala', 'indiranagar', 'whitefield', 'jayanagar', 'hsr', 'marathahalli'], lat: 12.9716, lng: 77.5946 },
  { name: 'Hyderabad', slug: 'hyderabad', aliases: ['hyderabad', 'hyd', 'secunderabad', 'banjara hills', 'jubilee hills', 'gachibowli', 'hitech city', 'kukatpally'], lat: 17.385, lng: 78.4867 },
  { name: 'Chennai', slug: 'chennai', aliases: ['chennai', 'madras', 'anna nagar', 't nagar', 'velachery', 'adyar'], lat: 13.0827, lng: 80.2707 },
  { name: 'Kolkata', slug: 'kolkata', aliases: ['kolkata', 'calcutta', 'salt lake', 'howrah', 'park street'], lat: 22.5726, lng: 88.3639 },
  { name: 'Pune', slug: 'pune', aliases: ['pune', 'poona', 'hinjewadi', 'wakad', 'kothrud', 'baner', 'viman nagar', 'hadapsar'], lat: 18.5204, lng: 73.8567 },
  { name: 'Ahmedabad', slug: 'ahmedabad', aliases: ['ahmedabad', 'amdavad', 'sg highway', 'navrangpura'], lat: 23.0225, lng: 72.5714 },
  { name: 'Jaipur', slug: 'jaipur', aliases: ['jaipur', 'malviya nagar jaipur', 'vaishali nagar'], lat: 26.9124, lng: 75.7873 },
  { name: 'Chandigarh', slug: 'chandigarh', aliases: ['chandigarh', 'mohali', 'panchkula', 'elante'], lat: 30.7333, lng: 76.7794 },
  { name: 'Lucknow', slug: 'lucknow', aliases: ['lucknow', 'gomti nagar', 'hazratganj'], lat: 26.8467, lng: 80.9462 },
  { name: 'Indore', slug: 'indore', aliases: ['indore', 'vijay nagar indore'], lat: 22.7196, lng: 75.8577 },
  { name: 'Bhopal', slug: 'bhopal', aliases: ['bhopal'], lat: 23.2599, lng: 77.4126 },
  { name: 'Surat', slug: 'surat', aliases: ['surat', 'vesu'], lat: 21.1702, lng: 72.8311 },
  { name: 'Nagpur', slug: 'nagpur', aliases: ['nagpur'], lat: 21.1458, lng: 79.0882 },
  { name: 'Kochi', slug: 'kochi', aliases: ['kochi', 'cochin', 'ernakulam', 'edappally'], lat: 9.9312, lng: 76.2673 },
  { name: 'Coimbatore', slug: 'coimbatore', aliases: ['coimbatore', 'kovai'], lat: 11.0168, lng: 76.9558 },
  { name: 'Visakhapatnam', slug: 'vizag', aliases: ['visakhapatnam', 'vizag'], lat: 17.6868, lng: 83.2185 },
  { name: 'Vijayawada', slug: 'vijayawada', aliases: ['vijayawada', 'bezawada'], lat: 16.5062, lng: 80.648 },
  { name: 'Patna', slug: 'patna', aliases: ['patna'], lat: 25.5941, lng: 85.1376 },
  { name: 'Vadodara', slug: 'vadodara', aliases: ['vadodara', 'baroda'], lat: 22.3072, lng: 73.1812 },
  { name: 'Kanpur', slug: 'kanpur', aliases: ['kanpur'], lat: 26.4499, lng: 80.3319 },
  { name: 'Nashik', slug: 'nashik', aliases: ['nashik', 'nasik'], lat: 19.9975, lng: 73.7898 },
  { name: 'Ludhiana', slug: 'ludhiana', aliases: ['ludhiana'], lat: 30.901, lng: 75.8573 },
  { name: 'Agra', slug: 'agra', aliases: ['agra'], lat: 27.1767, lng: 78.0081 },
  { name: 'Varanasi', slug: 'varanasi', aliases: ['varanasi', 'banaras', 'benaras'], lat: 25.3176, lng: 82.9739 },
  { name: 'Thiruvananthapuram', slug: 'trivandrum', aliases: ['thiruvananthapuram', 'trivandrum'], lat: 8.5241, lng: 76.9366 },
  { name: 'Mysuru', slug: 'mysuru-mysore', aliases: ['mysuru', 'mysore'], lat: 12.2958, lng: 76.6394 },
  { name: 'Guwahati', slug: 'guwahati', aliases: ['guwahati'], lat: 26.1445, lng: 91.7362 },
  { name: 'Bhubaneswar', slug: 'bhubaneswar', aliases: ['bhubaneswar', 'bbsr'], lat: 20.2961, lng: 85.8245 },
  { name: 'Dehradun', slug: 'dehradun', aliases: ['dehradun'], lat: 30.3165, lng: 78.0322 },
  { name: 'Goa', slug: 'goa', aliases: ['goa', 'panaji', 'margao', 'porvorim'], lat: 15.2993, lng: 74.124 },
  { name: 'Tadepalligudem', slug: 'tadepalligudem', aliases: ['tadepalligudem', 'tpg'], lat: 16.8147, lng: 81.5269 },
  { name: 'Rajahmundry', slug: 'rajahmundry', aliases: ['rajahmundry', 'rajamahendravaram'], lat: 17.0005, lng: 81.804 },
  { name: 'Kakinada', slug: 'kakinada', aliases: ['kakinada'], lat: 16.9891, lng: 82.2475 },
  { name: 'Eluru', slug: 'eluru', aliases: ['eluru'], lat: 16.7107, lng: 81.0952 },
  { name: 'Guntur', slug: 'guntur', aliases: ['guntur'], lat: 16.3067, lng: 80.4365 },
  { name: 'Tirupati', slug: 'tirupati', aliases: ['tirupati'], lat: 13.6288, lng: 79.4192 },
  { name: 'Nellore', slug: 'nellore', aliases: ['nellore'], lat: 14.4426, lng: 79.9865 },
  { name: 'Warangal', slug: 'warangal', aliases: ['warangal', 'hanamkonda'], lat: 17.9689, lng: 79.5941 },
  { name: 'Madurai', slug: 'madurai', aliases: ['madurai'], lat: 9.9252, lng: 78.1198 },
  { name: 'Udaipur', slug: 'udaipur', aliases: ['udaipur'], lat: 24.5854, lng: 73.7125 },
  { name: 'Jodhpur', slug: 'jodhpur', aliases: ['jodhpur'], lat: 26.2389, lng: 73.0243 },
  { name: 'Ranchi', slug: 'ranchi', aliases: ['ranchi'], lat: 23.3441, lng: 85.3096 },
  { name: 'Raipur', slug: 'raipur', aliases: ['raipur'], lat: 21.2514, lng: 81.6296 }
];

export const INVALID_CITY_WORDS = new Set([
  'today', 'tonight', 'tomorrow', 'tmrw', 'yesterday', 'weekend', 'weekday',
  'morning', 'afternoon', 'evening', 'night', 'noon', 'eve', 'midnight',
  'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday',
  'each', 'total', 'radius', 'the', 'a', 'an', 'my', 'this', 'that', 'other', 'another',
  'same', 'here', 'there', 'near', 'nearby', 'around', 'closest', 'nearest', 'me', 'india',
  'now', 'later', 'please', 'just', 'only', 'any', 'all', 'best', 'good', 'cheap', 'nice',
  'available', 'fast', 'movie', 'film', 'show', 'shows', 'time', 'times', 'slot',
  '2d', '3d', '4dx', 'mx4d', 'imax', 'dolby', 'atmos', 'screenx', 'ice', 'pxl', 'epiq', 'onyx', 'laser', 'standard', 'normal',
  'hindi', 'english', 'tamil', 'telugu', 'kannada', 'malayalam', 'punjabi', 'bengali', 'marathi', 'gujarati',
  'bms', 'bookmyshow', 'district', 'distinct', 'pvr', 'inox', 'cinepolis', 'demo', 'miraj', 'connplex',
  'amb', 'asian', 'prasads', 'sathyam', 'carnival', 'moviemax', 'sterling', 'mukta', 'wave',
  'recliner', 'recliners', 'centre', 'center', 'middle', 'front', 'back', 'prime', 'executive', 'classic', 'gold', 'luxe', 'vip',
  'tickets', 'ticket', 'seats', 'seat', 'rupees', 'rs', 'inr', 'km', 'kms', 'minutes', 'mins', 'hours', 'format', 'screen', 'cinema', 'cinemas', 'theatre', 'theatres', 'theater', 'theaters'
]);

export function isValidCityName(name) {
  const clean = String(name || '').trim();
  if (clean.length < 3 || clean.length > 40) return false;
  if (/^\d+$/.test(clean)) return false;
  const words = clean.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return false;
  if (words.every((w) => INVALID_CITY_WORDS.has(w))) return false;
  // Also reject single temporal/filler words even if capitalized
  if (words.length === 1 && INVALID_CITY_WORDS.has(words[0])) return false;
  return true;
}

export function slugifyCity(name) {
  return String(name || 'mumbai')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'mumbai';
}

export function findCityPreset(input) {
  const target = String(input || '').toLowerCase().trim();
  if (!target) return null;
  // Exact name or alias first
  for (const c of CITY_PRESETS) {
    if (c.name.toLowerCase() === target || c.slug.toLowerCase() === target) return c;
    if (c.aliases.some((a) => a === target)) return c;
  }
  // Substring match for longer phrases (longest alias wins)
  let best = null;
  let bestLen = 0;
  for (const c of CITY_PRESETS) {
    for (const alias of [c.name.toLowerCase(), ...c.aliases]) {
      const re = new RegExp(`\\b${alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
      if (re.test(target) && alias.length > bestLen) {
        best = c;
        bestLen = alias.length;
      }
    }
  }
  return best;
}

/**
 * Screen / Projection Format taxonomy (ordered from most specific compound formats to base formats).
 */
export const SCREEN_FORMATS = [
  { id: 'IMAX 3D', label: 'IMAX 3D', family: 'IMAX', dimension: '3D', pattern: /\bimax\s*[-/]?\s*3\s*d\b/i },
  { id: 'IMAX 2D', label: 'IMAX 2D', family: 'IMAX', dimension: '2D', pattern: /\bimax\s*[-/]?\s*2\s*d\b/i },
  { id: '4DX 3D', label: '4DX 3D', family: '4DX', dimension: '3D', pattern: /\b4\s*dx\s*[-/]?\s*3\s*d\b/i },
  { id: '4DX 2D', label: '4DX 2D', family: '4DX', dimension: '2D', pattern: /\b4\s*dx\s*[-/]?\s*2\s*d\b/i },
  { id: 'ICE 3D', label: 'ICE 3D', family: 'ICE', dimension: '3D', pattern: /\bice\s*[-/]?\s*3\s*d\b/i },
  { id: 'SCREENX 3D', label: 'ScreenX 3D', family: 'SCREENX', dimension: '3D', pattern: /\bscreen\s*x\s*[-/]?\s*3\s*d\b/i },
  { id: 'MX4D 3D', label: 'MX4D 3D', family: 'MX4D', dimension: '3D', pattern: /\bmx\s*4\s*d\s*[-/]?\s*3\s*d\b/i },
  { id: 'IMAX', label: 'IMAX', family: 'IMAX', dimension: null, pattern: /\bimax\b/i },
  { id: '4DX', label: '4DX', family: '4DX', dimension: null, pattern: /\b4\s*dx\b|\b4\s*d\s+screen\b/i },
  { id: 'MX4D', label: 'MX4D', family: 'MX4D', dimension: null, pattern: /\bmx\s*4\s*d\b/i },
  { id: 'SCREENX', label: 'ScreenX', family: 'SCREENX', dimension: null, pattern: /\bscreen\s*x\b|\b270\s*(?:deg|degree)/i },
  { id: 'ICE', label: 'ICE', family: 'ICE', dimension: null, pattern: /\bice\s*(?:screen|format|experience)\b|\bice\b(?=\s*(?:2d|3d|theatre|theater|ticket|show|screen))/i },
  { id: 'DOLBY ATMOS', label: 'Dolby Atmos', family: 'DOLBY', dimension: null, pattern: /\bdolby\s*(?:atmos|cinema)?\b|\batmos\b/i },
  { id: 'PXL', label: 'PVR PXL', family: 'PXL', dimension: null, pattern: /\b(?:pvr\s*)?pxl\b/i },
  { id: 'EPIQ', label: 'EPIQ', family: 'EPIQ', dimension: null, pattern: /\bepiq\b/i },
  { id: 'ONYX', label: 'Onyx LED', family: 'ONYX', dimension: null, pattern: /\bonyx(?:\s*led)?\b/i },
  { id: 'LASER', label: 'Laser', family: 'LASER', dimension: null, pattern: /\blaser(?:\s*projection|\s*screen)?\b/i },
  { id: '3D', label: '3D', family: '3D', dimension: '3D', pattern: /\b3\s*d\b|\breal\s*d\b/i },
  { id: '2D', label: '2D', family: '2D', dimension: '2D', pattern: /\b2\s*d\b|\bstandard\s+2d\b/i }
];

export const QUICK_FORMAT_OPTIONS = ['ANY', '2D', '3D', 'IMAX', 'IMAX 2D', 'IMAX 3D', '4DX', 'DOLBY ATMOS'];

/**
 * Checks whether an available showtime/format label matches a list of requested formats.
 * Returns { matched: boolean, exact: boolean, score: number }.
 */
export function matchScreenFormat(availableLabel, requestedFormats) {
  if (!Array.isArray(requestedFormats) || requestedFormats.length === 0) {
    return { matched: true, exact: true, score: 0 };
  }
  const avail = String(availableLabel || '').toUpperCase().replace(/\s+/g, ' ').trim();
  if (!avail) return { matched: false, exact: false, score: -10 };

  let best = { matched: false, exact: false, score: -10 };
  for (const rawReq of requestedFormats) {
    const req = String(rawReq || '').toUpperCase().replace(/\s+/g, ' ').trim();
    if (!req || req === 'ANY') return { matched: true, exact: true, score: 0 };

    // Exact match (e.g. "IMAX 3D" === "IMAX 3D", "2D" === "2D")
    if (avail === req) {
      return { matched: true, exact: true, score: 35 };
    }
    // Compound match when user said "IMAX" and show is "IMAX 2D" or "IMAX 3D"
    if (req === 'IMAX' && avail.includes('IMAX')) {
      best = best.score < 30 ? { matched: true, exact: false, score: 30 } : best;
      continue;
    }
    if (req === '4DX' && (avail.includes('4DX') || avail.includes('MX4D'))) {
      best = best.score < 30 ? { matched: true, exact: false, score: 30 } : best;
      continue;
    }
    if ((req === 'DOLBY ATMOS' || req === 'DOLBY') && (avail.includes('DOLBY') || avail.includes('ATMOS'))) {
      best = best.score < 28 ? { matched: true, exact: false, score: 28 } : best;
      continue;
    }
    if (req === '3D' && /\b3\s*D\b/.test(avail) && !avail.includes('IMAX') && !avail.includes('4DX') && !avail.includes('MX4D') && !avail.includes('SCREENX')) {
      best = best.score < 40 ? { matched: true, exact: true, score: 40 } : best;
      continue;
    }
    if (req === '2D' && /\b2\s*D\b/.test(avail) && !avail.includes('IMAX') && !avail.includes('4DX') && !avail.includes('MX4D') && !avail.includes('SCREENX')) {
      best = best.score < 40 ? { matched: true, exact: true, score: 40 } : best;
      continue;
    }
    // Never silently substitute specialty screens (IMAX 2D / 4DX 3D) when plain 2D/3D was requested
    if ((req === '2D' && /\b2\s*D\b/.test(avail)) || (req === '3D' && /\b3\s*D\b/.test(avail))) {
      best = best.score < 0 ? { matched: false, exact: false, fallbackOnly: true, score: 0 } : best;
      continue;
    }
    // Direct word boundary fallback (e.g. "SCREENX", "ICE", "PXL", "EPIQ", "ONYX", "LASER")
    if (avail.includes(req)) {
      best = best.score < 28 ? { matched: true, exact: true, score: 28 } : best;
    }
  }
  return best;
}

export const SUPPORTED_LANGUAGES = [
  'Hindi',
  'English',
  'Tamil',
  'Telugu',
  'Kannada',
  'Malayalam',
  'Punjabi',
  'Bengali',
  'Marathi',
  'Gujarati'
];

export const SEAT_CATEGORIES = [
  { id: 'recliner', label: 'Recliner', comfort: 10, synonyms: ['recliner', 'recliners', 'lounger', 'loungers', 'lazyboy', 'la-z-boy'] },
  { id: 'luxe', label: 'Luxe / Insignia', comfort: 9, synonyms: ['luxe', 'insignia', 'director', 'directors cut', 'gold class', 'vip', 'bed', 'sofa'] },
  { id: 'gold', label: 'Gold / Platinum', comfort: 8, synonyms: ['gold', 'platinum', 'club', 'royal club', 'elite', 'diamond'] },
  { id: 'prime', label: 'Prime / First Class', comfort: 7, synonyms: ['prime', 'royal', 'premium', 'first class', 'balcony', 'dress circle'] },
  { id: 'executive', label: 'Executive / Silver', comfort: 5, synonyms: ['executive', 'silver', 'stalls', 'standard', 'regular'] },
  { id: 'classic', label: 'Classic / Second Class', comfort: 3, synonyms: ['classic', 'second class', 'normal', 'economy', 'budget', 'basic'] }
];

export const SEAT_POSITIONS = [
  { id: 'center', label: 'Centre', synonyms: ['centre', 'center', 'middle', 'mid', 'sweet spot', 'best view'] },
  { id: 'back', label: 'Back', synonyms: ['back', 'rear', 'last row', 'top row', 'upper'] },
  { id: 'front', label: 'Front', synonyms: ['front', 'near screen', 'lower'] },
  { id: 'aisle', label: 'Aisle', synonyms: ['aisle', 'side', 'walkway', 'easy exit'] },
  { id: 'corner', label: 'Corner', synonyms: ['corner', 'end seat', 'edge'] }
];

export const ACTOR_MOVIE_HINTS = {
  srk: 'Shah Rukh Khan',
  'shah rukh': 'Shah Rukh Khan',
  'shah rukh khan': 'Shah Rukh Khan',
  shahrukh: 'Shah Rukh Khan',
  salman: 'Salman Khan',
  'salman khan': 'Salman Khan',
  aamir: 'Aamir Khan',
  'aamir khan': 'Aamir Khan',
  hrithik: 'Hrithik Roshan',
  ranbir: 'Ranbir Kapoor',
  ranveer: 'Ranveer Singh',
  prabhas: 'Prabhas',
  'allu arjun': 'Allu Arjun',
  vijay: 'Vijay',
  thalapathy: 'Vijay',
  rajinikanth: 'Rajinikanth',
  akshay: 'Akshay Kumar',
  ajay: 'Ajay Devgn',
  yash: 'Yash'
};

export const DEFAULT_SETTINGS = {
  defaultPlatform: 'bms',
  defaultCity: 'Mumbai',
  defaultRadiusKm: 5,
  autopilotMode: true,
  confirmBeforeShowtime: false,
  pauseBeforePayment: true, // Always enforced by background orchestrator for safety
  savedLocation: null, // { lat, lng, label, updatedAt }
  voiceLang: 'en-IN',
  autoSpeakReplies: true,
  autoSendVoice: false,
  llmProvider: 'none', // 'none' | 'gemini' | 'openai'
  llmApiKey: '',
  llmModel: 'gemini-2.5-flash',
  llmBaseUrl: ''
};

export const MSG = {
  // Side panel -> Background
  START_BOOKING: 'CP_START_BOOKING',
  RESUME_BOOKING: 'CP_RESUME_BOOKING',
  CANCEL_BOOKING: 'CP_CANCEL_BOOKING',
  SELECT_THEATRE_SHOW: 'CP_SELECT_THEATRE_SHOW',
  RESOLVE_CONFLICT: 'CP_RESOLVE_CONFLICT',
  RESOLVE_FORMAT: 'CP_RESOLVE_FORMAT',
  GET_ACTIVE_STATE: 'CP_GET_ACTIVE_STATE',
  OPEN_PLATFORM_TAB: 'CP_OPEN_PLATFORM_TAB',

  // Background -> Content script / Demo page
  CS_PING: 'CP_CS_PING',
  CS_EXECUTE_STEP: 'CP_CS_EXECUTE_STEP',
  CS_SHOW_STATUS: 'CP_CS_SHOW_STATUS',
  CS_CLEAR_OVERLAY: 'CP_CS_CLEAR_OVERLAY',

  // Background -> Side panel
  BOOKING_EVENT: 'CP_BOOKING_EVENT',
  VOICE_TRIGGER: 'CP_VOICE_TRIGGER',

  // Permissions page -> Side panel
  PERMISSIONS_UPDATED: 'CP_PERMISSIONS_UPDATED'
};

export const BOOKING_STAGES = {
  IDLE: 'idle',
  OPENING_SITE: 'opening_site',
  SETTING_LOCATION: 'setting_location',
  SEARCHING_MOVIE: 'searching_movie',
  SELECTING_FORMAT: 'selecting_format',
  AWAITING_FORMAT_CHOICE: 'awaiting_format_choice',
  SCANNING_THEATRES: 'scanning_theatres',
  AWAITING_SHOWTIME_CHOICE: 'awaiting_showtime_choice',
  OPENING_SEAT_MAP: 'opening_seat_map',
  SELECTING_SEATS: 'selecting_seats',
  AWAITING_CONFLICT_CHOICE: 'awaiting_conflict_choice',
  AWAITING_MANUAL_ACTION: 'awaiting_manual_action',
  AWAITING_PAYMENT_REVIEW: 'awaiting_payment_review',
  CANCELLED: 'cancelled',
  ERROR: 'error'
};

export const SAMPLE_PROMPTS = [
  "Book two tickets of SRK's King movie in IMAX 2D under 500 rupees each within 5km near me and select centre seats",
  'Find 2 tickets for Pushpa 2 in 3D Hindi under ₹350 per ticket in Bengaluru within 5km',
  'Book 2 recliner seats for War 2 in 4DX tomorrow evening on District in Mumbai',
  'Two centre 2D tickets for King under 300 rupees each within 5 km near me'
];
