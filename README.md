# CinePilot-AI-Intelligent-Voice-Chat-Based-Movie-Ticket-Booking-Agent.
CinePilot AI is an intelligent Chrome extension that simplifies movie ticket booking through voice and chat commands, offering smart theatre discovery, budget filtering, distance-based search, and AI-powered seat selection across popular booking platforms.
**CinePilot AI – Intelligent Voice & Chat-Based Movie Ticket Booking Agent**

CinePilot AI is an AI-powered Chrome extension designed to simplify movie ticket booking through natural-language chat and voice commands. It helps users search for movies, find nearby theatres, filter shows based on budget and distance, and intelligently select the best available seats.

The extension supports popular ticket-booking platforms, including BookMyShow, District, PVR INOX, and Cinepolis. It uses natural language processing, geolocation, and a smart seat-selection algorithm to understand user preferences and automate the booking workflow.

**Key Features:**
- Voice-based and text-based movie booking.
- Natural Language Processing (NLP) for understanding user commands.
- Smart theatre discovery using GPS and distance filtering.
- Budget-based ticket filtering.
- Intelligent seat selection based on position, category, and price.
- Optional Gemini and OpenAI API integration.
- Text-to-Speech (TTS) and Speech-to-Text (STT).
- Interactive demo booking environment.
- Secure checkout with manual payment confirmation.

**Technologies Used:** JavaScript, HTML, CSS, Chrome Extension Manifest V3, NLP, Gemini API, OpenAI API, Geolocation API, and Chrome Storage.

**Objective:** To build an intelligent movie ticket booking assistant that reduces manual effort and provides a personalized, convenient booking experience through AI-powered automation.
# CinePilot AI — Voice & Chat Movie Ticket Booking Agent (Chrome Extension MV3)

A zero-build Manifest V3 Chrome extension that lets you book movie tickets on **BookMyShow**, **District (Zomato)**, **PVR INOX**, and **Cinepolis** (plus an included **interactive Demo Sandbox**) using natural-language **chat** or **voice commands** inside the Chrome Side Panel.

---

## Features

- **Side Panel Chatbot + Built-in Voice Control**
  - Click the mic button (or press `Alt+Shift+V`) to speak commands right inside the chatbot.
  - Supports **English (India)** (`en-IN`), **English (US)** (`en-US`), and **Hindi / Hinglish** (`hi-IN`) with live interim transcripts and optional auto-send.
  - **Spoken replies (TTS)** confirm parsed details, budget/seat conflicts, and selected seats (toggleable in the top bar).
- **Offline Natural-Language Parser + Optional AI Mode**
  - Works immediately with **no API key**!
  - Example prompt:
    > `"book two ticket of srk's king movie under 300 rupees in each ticket with in the radius of 5km near me and also select type of seats like centre tickets or recliners etc"`
  - Automatically extracts: movie (`King`), actor hint (`Shah Rukh Khan`), ticket count (`2`), max price/ticket (`₹300`), radius (`5 km`), location (`near me`), seat position (`centre`), seat category (`recliner`), showtime/date, format (`IMAX`, `3D`, etc.), language, and app (`BMS`, `District`, `PVR INOX`, `Cinepolis`, or `Demo`).
  - Optionally connect your own **Gemini** or **OpenAI-compatible** API key in **Settings** (`chrome.storage.local` only) for fuzzy/multi-turn prompts.
- **Radius Filtering (`<= N km`)**
  - Uses browser GPS geolocation + Haversine distance (`src/shared/geo.js`), inline theatre distance badges, and optional cached OpenStreetMap Nominatim geocoding when a site omits distance text.
- **Smart Seat Selection Engine (`src/shared/seat-scorer.js`)**
  - Filters available seats by `price <= maxPricePerTicket`, groups contiguous blocks (respecting aisle gaps and avoiding booked seats), and scores horizontal center alignment + eye-level row depth + category preference + value.
  - **Budget vs Seat Category Conflict Detection**: if you request *Recliners* AND *under ₹300/ticket* when recliners cost ₹520, it pauses and offers one-click choices (*pick best Centre seat under ₹300* OR *raise budget for Recliners*).
- **Interactive Demo Sandbox**
  - Click **Demo** in the side panel header to launch a local mock cinema portal (`src/demo/mock-cinema.html`) with *King (SRK)*, *War 2*, *Pushpa 2*, and *Interstellar*, 5 theatres from `2.1 km` to `9.2 km`, and an interactive multi-tier seat map.
- **Safe Checkout & Real-World Guardrails**
  - **Always pauses before real payment** (UPI / card / netbanking) so you review seats and pay yourself.
  - **Pauses immediately on CAPTCHAs, Cloudflare checks, or OTP/login prompts** with a **Resume** button.
  - **Canvas seat-map fallback**: if a site draws seats on an HTML5 `<canvas>` instead of DOM buttons, CinePilot overlays your exact target criteria and lets you click those seats manually.

---

## Install in Chrome (Unpacked)

1. Open Chrome and go to `chrome://extensions`.
2. Toggle **Developer mode** ON (top-right).
3. Click **Load unpacked**.
4. Select this folder: `c:\Users\bhema\OneDrive\Desktop\basics\movie agnet`.
5. Pin **CinePilot AI** from the puzzle-piece Extensions menu and click it to open the Side Panel.

*(No `npm install` or build step required — pure Manifest V3 ES modules.)*

---

## Keyboard Shortcuts

| Shortcut | Action |
| --- | --- |
| `Alt+Shift+M` | Open CinePilot AI Side Panel |
| `Alt+Shift+V` | Open Side Panel and start listening for a voice command |

---

## Enable Microphone & GPS Permissions

Chrome Side Panels sometimes suppress permission dialogs. Click **Permissions** right above the message box (or open `Settings → Manage Mic & GPS Permissions`) to grant Microphone and Location access once in a regular tab.

---

## Quick Test (Demo Mode)

1. Open the **CinePilot AI** Side Panel.
2. Click the **Demo** pill button in the top-right header (or select the **Demo** tab).
3. Type or speak:
   `Book two tickets of SRK's King movie under 300 rupees each within 5km near me and select centre seats or recliners`
4. Watch CinePilot:
   - Search and open **King (Shah Rukh Khan)**
   - Filter out theatres beyond `5 km` (keeps `2.1 km`, `3.8 km`, `4.6 km`; drops `7.4 km`, `9.2 km`)
   - Open the showtime seat map and detect that **Recliners (₹520)** exceed **₹300/ea**
   - Offer you **Centre seats under ₹300** vs **Recliners at ₹520**
   - Select and highlight the winning seats and stop safely at the Booking Summary screen!

---

## Project Structure

```text
manifest.json
icons/
  icon16.png, icon48.png, icon128.png
src/
  shared/
    constants.js       # Platforms, seat taxonomies, city presets, message protocol
    geo.js             # Haversine distance, inline parser, cached Nominatim geocoder
    intent-parser.js   # Offline NLP parser + optional Gemini/OpenAI LLM refinement
    seat-scorer.js     # Contiguous block seat scorer & budget-conflict detector
    storage.js         # Async chrome.storage.local wrapper
  background/
    service-worker.js  # Booking orchestrator state machine (always pauses before pay)
  content/
    site-adapters.js   # Selectors & heuristics for BMS, District, PVR INOX, Cinepolis
    content-script.js  # Page execution + floating agent HUD + seat highlights
  sidepanel/
    sidepanel.html/css/js  # Chat + voice (STT/TTS) UI
  options/
    options.html/css/js    # Defaults, voice prefs, optional BYO API key
  permissions/
    permissions.html/js    # One-click mic & GPS permission helper tab
  demo/
    mock-cinema.html/css/js # Interactive local cinema booking sandbox
```

## Customizing Live Site Selectors

BookMyShow, District (Zomato), PVR INOX, and Cinepolis update their React/Next.js DOM structures regularly. If an automated step pauses with *"Could not locate..."* or *"No showtime listings detected yet"*, update the selector lists in `src/content/site-adapters.js` and reload the extension in `chrome://extensions`.
