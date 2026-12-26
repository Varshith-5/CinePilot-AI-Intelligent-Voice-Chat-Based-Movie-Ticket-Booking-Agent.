import { CITY_PRESETS } from '../shared/constants.js';
import { getSettings, saveSettings } from '../shared/storage.js';

const form = document.getElementById('settingsForm');
const statusEl = document.getElementById('saveStatus');

const fields = {
  defaultPlatform: document.getElementById('defaultPlatform'),
  defaultCity: document.getElementById('defaultCity'),
  defaultRadiusKm: document.getElementById('defaultRadiusKm'),
  autopilotMode: document.getElementById('autopilotMode'),
  confirmBeforeShowtime: document.getElementById('confirmBeforeShowtime'),
  voiceLang: document.getElementById('voiceLang'),
  autoSpeakReplies: document.getElementById('autoSpeakReplies'),
  autoSendVoice: document.getElementById('autoSendVoice'),
  llmProvider: document.getElementById('llmProvider'),
  llmModel: document.getElementById('llmModel'),
  llmBaseUrl: document.getElementById('llmBaseUrl'),
  llmApiKey: document.getElementById('llmApiKey')
};

const modelField = document.getElementById('modelField');
const baseUrlField = document.getElementById('baseUrlField');
const apiKeyField = document.getElementById('apiKeyField');

function syncProviderVisibility() {
  const p = fields.llmProvider.value;
  modelField.classList.toggle('hidden', p === 'none');
  apiKeyField.classList.toggle('hidden', p === 'none');
  baseUrlField.classList.toggle('hidden', p !== 'openai');
  if (p === 'gemini' && !fields.llmModel.value) fields.llmModel.value = 'gemini-2.5-flash';
  if (p === 'openai' && (!fields.llmModel.value || fields.llmModel.value.startsWith('gemini'))) {
    fields.llmModel.value = 'gpt-4o-mini';
  }
}

async function init() {
  CITY_PRESETS.forEach((city) => {
    const opt = document.createElement('option');
    opt.value = city.name;
    opt.textContent = city.name;
    fields.defaultCity.appendChild(opt);
  });

  const s = await getSettings();
  fields.defaultPlatform.value = s.defaultPlatform;
  fields.defaultCity.value = s.defaultCity;
  fields.defaultRadiusKm.value = s.defaultRadiusKm;
  fields.autopilotMode.checked = Boolean(s.autopilotMode);
  fields.confirmBeforeShowtime.checked = Boolean(s.confirmBeforeShowtime);
  fields.voiceLang.value = s.voiceLang;
  fields.autoSpeakReplies.checked = Boolean(s.autoSpeakReplies);
  fields.autoSendVoice.checked = Boolean(s.autoSendVoice);
  fields.llmProvider.value = s.llmProvider || 'none';
  fields.llmModel.value = s.llmModel || 'gemini-2.5-flash';
  fields.llmBaseUrl.value = s.llmBaseUrl || '';
  fields.llmApiKey.value = s.llmApiKey || '';

  syncProviderVisibility();
}

fields.llmProvider.addEventListener('change', syncProviderVisibility);

document.getElementById('btnOpenPerms').addEventListener('click', () => {
  chrome.tabs.create({ url: chrome.runtime.getURL('src/permissions/permissions.html') });
});

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  statusEl.textContent = 'Saving…';

  const provider = fields.llmProvider.value;
  // Request optional host permission cleanly when user chooses an external LLM provider
  if (provider === 'gemini' && chrome.permissions?.request) {
    await chrome.permissions.request({ origins: ['https://generativelanguage.googleapis.com/*'] }).catch(() => false);
  } else if (provider === 'openai' && chrome.permissions?.request) {
    let originPattern = 'https://api.openai.com/*';
    try {
      if (fields.llmBaseUrl.value) {
        const u = new URL(fields.llmBaseUrl.value);
        originPattern = `${u.origin}/*`;
      }
    } catch {
      // Keep default
    }
    await chrome.permissions.request({ origins: [originPattern] }).catch(() => false);
  }

  await saveSettings({
    defaultPlatform: fields.defaultPlatform.value,
    defaultCity: fields.defaultCity.value,
    defaultRadiusKm: Math.max(1, Number(fields.defaultRadiusKm.value) || 5),
    autopilotMode: fields.autopilotMode.checked,
    confirmBeforeShowtime: fields.confirmBeforeShowtime.checked,
    voiceLang: fields.voiceLang.value,
    autoSpeakReplies: fields.autoSpeakReplies.checked,
    autoSendVoice: fields.autoSendVoice.checked,
    llmProvider: provider,
    llmModel: fields.llmModel.value.trim(),
    llmBaseUrl: fields.llmBaseUrl.value.trim(),
    llmApiKey: fields.llmApiKey.value.trim()
  });

  statusEl.textContent = 'Settings saved!';
  setTimeout(() => {
    statusEl.textContent = '';
  }, 2500);
});

init();
