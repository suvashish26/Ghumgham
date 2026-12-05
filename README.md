# GhumGham KTM (घुमघाम)

An AI-powered local outing and route planner for Kathmandu Valley that turns a mood, neighborhood, or budget prompt into a sequenced, real-world itinerary—grounded in live Google Search, OpenStreetMap routing, and real-time Kathmandu weather.

---

## What It Does
Instead of spending 30 minutes scrolling through maps and group chats, tell **GhumGham KTM** your vibe (e.g., *"Quiet rooftop cafe in Boudha followed by Thakali dinner under Rs. 1500"*). An autonomous Gemini agent verifies real, open venues, checks live Kathmandu weather and sunset times, calculates actual Valley road distances, and builds a logical 3–4 stop route.

## Key Features
- **Zero-Cost Live Grounding (`googleSearch` + OpenStreetMap):** Verifies real Kathmandu venues, opening hours, and reviews via Gemini Search Grounding, geocodes locations with **Nominatim**, and calculates real road distances/travel times with **OSRM**.
- **Weather & Sunset Aware (`Open-Meteo`):** Checks live Kathmandu precipitation and exact sunset times to prioritize rooftop viewpoints before dusk or indoor/covered spots during rain.
- **Traffic-Conscious Sequencing:** Orders 3–4 stops geographically with Kathmandu rush-hour buffers so you don't zigzag across Valley traffic.
- **Bento Map-First UI:** Features quick neighborhood filters (*Boudha, Jhamsikhel, Lazimpat, Patan, Balaju, Swayambhu*), stop-by-stop cards with NPR cost estimates, interactive map pins, and direct Google Maps navigation links.

## Tech Stack
- **Frontend:** React, TypeScript, Vite, Tailwind CSS, Lucide Icons
- **Backend:** Node.js, Express, TypeScript (`tsx`)
- **AI & Grounding:** Gemini 2.5 Flash (`@google/genai` SDK with Function Calling & Google Search Grounding)
- **Open Location & Weather Data:** OpenStreetMap (Nominatim), OSRM, Open-Meteo

## Quick Start

### Prerequisites
- Node.js 18+
- A free `GEMINI_API_KEY` from [Google AI Studio](https://aistudio.google.com/api-keys)

### 1. Clone & Install
```bash
git clone [https://github.com/](https://github.com/)<your-username>/ghumgham-ktm.git
cd ghumgham-ktm
npm install
cd server && npm install && cd ..
