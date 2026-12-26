import { MSG } from '../shared/constants.js';
import { requestCurrentLocation } from '../shared/geo.js';
import { savePermissionsStatus, saveSettings } from '../shared/storage.js';

const btnMic = document.getElementById('btnMic');
const btnGeo = document.getElementById('btnGeo');
const micDesc = document.getElementById('micDesc');
const geoDesc = document.getElementById('geoDesc');
const statusEl = document.getElementById('status');

btnMic.addEventListener('click', async () => {
  statusEl.textContent = 'Requesting microphone access…';
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    stream.getTracks().forEach((t) => t.stop());
    btnMic.textContent = 'Allowed';
    btnMic.classList.add('done');
    micDesc.textContent = 'Microphone is ready for voice commands!';
    await savePermissionsStatus({ mic: 'granted' });
    statusEl.textContent = 'Microphone allowed! You can now use the mic button in CinePilot AI.';
  } catch (err) {
    statusEl.textContent = `Microphone denied: ${err?.message || 'Please allow it in Chrome site settings.'}`;
    await savePermissionsStatus({ mic: 'denied' });
  }
});

btnGeo.addEventListener('click', async () => {
  statusEl.textContent = 'Requesting location access…';
  try {
    const coords = await requestCurrentLocation(10000);
    await saveSettings({ savedLocation: coords });
    await savePermissionsStatus({ geo: 'granted' });
    btnGeo.textContent = 'Allowed';
    btnGeo.classList.add('done');
    geoDesc.textContent = `Live GPS captured (${coords.lat.toFixed(3)}, ${coords.lng.toFixed(3)}).`;
    chrome.runtime.sendMessage({ type: MSG.PERMISSIONS_UPDATED }).catch(() => {});
    statusEl.textContent = 'Location allowed! Radius filtering is now live.';
  } catch (err) {
    statusEl.textContent = `Location denied: ${err?.message || 'Check browser location settings.'}`;
    await savePermissionsStatus({ geo: 'denied' });
  }
});
