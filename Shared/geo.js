/**
 * Geolocation, Haversine distance calculations, distance string parsing,
 * and polite cached geocoding via OpenStreetMap Nominatim.
 */

export function isValidCoords(coords) {
  return (
    coords &&
    typeof coords.lat === 'number' &&
    typeof coords.lng === 'number' &&
    Number.isFinite(coords.lat) &&
    Number.isFinite(coords.lng) &&
    coords.lat >= -90 &&
    coords.lat <= 90 &&
    coords.lng >= -180 &&
    coords.lng <= 180
  );
}

/**
 * Great-circle distance in kilometers between two lat/lng points.
 */
export function haversineKm(lat1, lng1, lat2, lng2) {
  const R = 6371;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 100) / 100;
}

/**
 * Extract distance in km from inline text such as "2.4 km", "2.4km away", "850 m".
 */
export function parseDistanceKm(text) {
  if (!text) return null;
  const str = String(text).toLowerCase();
  const kmMatch = str.match(/(\d+(?:\.\d+)?)\s*(?:km|kms|kilometer|kilometers|kilometre|kilometres)\b/);
  if (kmMatch) {
    const val = parseFloat(kmMatch[1]);
    return Number.isFinite(val) ? val : null;
  }
  const mMatch = str.match(/(\d+(?:\.\d+)?)\s*(?:m|meter|meters|metre|metres)\b/);
  if (mMatch) {
    const val = parseFloat(mMatch[1]);
    return Number.isFinite(val) ? Math.round((val / 1000) * 100) / 100 : null;
  }
  return null;
}

export function formatDistance(km) {
  if (km == null || !Number.isFinite(km)) return 'Distance unknown';
  if (km < 1) return `${Math.round(km * 1000)} m`;
  return `${km.toFixed(1)} km`;
}

/**
 * Optional geocoding fallback using Nominatim when a booking site does not show distance badges.
 * Callers supply cacheGet/cacheSet backed by chrome.storage.local.
 */
export async function geocodePlace(placeName, cityHint, cacheGet, cacheSet) {
  const cleanPlace = (placeName || '').trim();
  if (!cleanPlace) return null;
  const query = cityHint ? `${cleanPlace}, ${cityHint}, India` : `${cleanPlace}, India`;
  const key = query.toLowerCase();

  if (typeof cacheGet === 'function') {
    const cached = await cacheGet(key);
    if (cached && cached.checkedAt && Date.now() - cached.checkedAt < 7 * 24 * 60 * 60 * 1000) {
      return cached.coords || null;
    }
  }

  try {
    const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(query)}`;
    const res = await fetch(url, {
      headers: { Accept: 'application/json' }
    });
    if (!res.ok) return null;
    const data = await res.json();
    const first = Array.isArray(data) ? data[0] : null;
    const coords = first
      ? { lat: parseFloat(first.lat), lng: parseFloat(first.lon), displayName: first.display_name }
      : null;

    if (typeof cacheSet === 'function') {
      await cacheSet(key, { coords, checkedAt: Date.now() });
    }
    return coords;
  } catch {
    return null;
  }
}

/**
 * Request live geolocation from a foreground extension page (side panel / permissions page).
 * Service workers cannot call navigator.geolocation directly.
 */
export function requestCurrentLocation(timeoutMs = 8000) {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new Error('Geolocation API is unavailable in this context.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: Math.round(pos.coords.accuracy || 0),
          label: 'Current Location',
          updatedAt: Date.now()
        });
      },
      (err) => {
        reject(new Error(err?.message || 'Location permission denied.'));
      },
      { enableHighAccuracy: false, timeout: timeoutMs, maximumAge: 5 * 60 * 1000 }
    );
  });
}
