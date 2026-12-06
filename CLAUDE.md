Build a chill, realistic flight experience browser game called "Red Eye" using Vite + TypeScript + CesiumJS, deployed to Vercel.

## Concept
The player is a passenger on a long-haul flight between two real airports. They watch the real 3D Earth go by out the cabin window, with a seatback-style in-flight screen showing a live map and flight info. It is relaxing, not stressful: no failing. The flight can run in real time all night, or be sped up.

## Core features

### 1. Flight selection screen
- Searchable airport picker for origin and destination (bundle a JSON of major world airports: IATA code, name, city, country, lat, lon; ~300-500 airports is fine, e.g. from OurAirports public data).
- Show the computed route on a small globe preview, distance (km/mi), and realistic flight time.
- Flight time: great-circle distance / cruise speed (~900 km/h) plus ~30 min for taxi/climb/descent.
- Departure time picker (defaults to now, in the origin's local time). Departure time matters because day/night and sun position must be real.
- Plane choice (start with 2-3, e.g. A320, 787, A380) affecting cruise speed and cabin look.

### 2. Flight simulation
- Plane follows the great-circle path using proper spherical interpolation.
- Realistic flight profile: takeoff, climb to cruise (~35,000-39,000 ft), cruise, descent, landing. Altitude, ground speed, and heading derived from the profile.
- Simulation clock with speed controls: 1x, 10x, 60x, 300x, 1000x, plus pause. Keep it smooth at every speed.
- Cesium clock synced to simulated time so the sun, lighting, and day/night terminator are accurate for the real date and time.

### 3. Window view (main view)
- Cesium viewer with Google Photorealistic 3D Tiles (via Cesium ion asset or Google Map Tiles API) for real terrain and cities, with Cesium World Terrain + Bing/ion imagery as fallback if 3D tiles fail to load.
- Camera placed at the plane's position looking out a side window, slightly downward, turned toward the ground, matching altitude. Small subtle sway/turbulence.
- Cabin window frame overlay (rounded airplane window, drawn in CSS/SVG) around the view, with a pull-down window shade the player can drag.
- Atmosphere, fog, sun lighting enabled. Night side shows dark with lit cities (use a night lights imagery layer blended on the dark side if 3D tiles don't show lights).
- Optional toggle for left/right side window.
- Performance: lower tile detail at high time speeds and use maximumScreenSpaceError tuning so it stays smooth.

### 4. Seatback in-flight screen (overlay panel, toggleable)
- Mini map: 2D map with the full route line, the flown part highlighted, and a plane icon rotated to heading. Zoom levels like real IFE screens.
- Info panel: altitude, ground speed, outside air temp (approximate from altitude), distance flown/remaining, time to destination, local time at origin and destination, ETA.
- Style it like a real seatback IFE screen: dark UI, clean sans-serif, cycling "map / info / route" views.

### 5. Light gameplay (optional, never required)
- Passport: every completed flight stamps the destination airport into a passport book.
- Sightings journal: when the plane passes near notable things (bundle a list of landmarks, e.g. Mt Fuji, Alps, Grand Canyon, Sahara, Greenland ice sheet), show a small "Look outside!" prompt; clicking "Take photo" saves a screenshot thumbnail of the Cesium canvas to the journal.
- Achievements: first flight, crossed the equator, crossed the date line, flew through sunrise, 10,000 km in one flight, all continents.
- Meals and naps: a gentle service cart comes by at realistic points in the flight; picking a meal is cosmetic. "Nap" button fast-forwards with a fade.
- Save all progress (passport, journal, achievements, current in-progress flight) to localStorage so a flight can be resumed after closing the tab.

### 6. Audio
- Looping cabin hum ambience with a volume slider; occasional soft chime. Use royalty-free or procedurally generated audio (Web Audio API brown noise for engine hum is fine).

## API key handling (important)
- Never commit keys. Read VITE_CESIUM_ION_TOKEN (and VITE_GOOGLE_MAPS_KEY if using Map Tiles API directly) from environment variables, set in the Vercel project settings.
- Note in the README that these keys are visible in the browser at runtime by nature of tile streaming, so protection comes from:
  - Cesium ion: restrict the token's allowed URLs to the Vercel production domain and localhost.
  - Google Cloud: restrict the key by HTTP referrer to the Vercel domain and localhost, restrict it to the Map Tiles API only, and set a quota cap plus budget alerts.
- Add .env.example with placeholder names, and .env in .gitignore.

## Project and deployment
- Vite + TypeScript, vite-plugin-cesium (or manual static asset copying for Cesium's Workers/Assets/Widgets).
- Clean folder structure: src/sim (flight math, clock), src/view (Cesium setup, camera), src/ui (screens, IFE panel), src/data (airports, landmarks), src/state (save/load).
- Unit tests (Vitest) for the great-circle math, flight-time calculation, and flight profile.
- vercel.json if needed; confirm `npm run build` output works on Vercel.
- README with: setup, how to get a Cesium ion token and Google Map Tiles key, how to set the env vars in Vercel, and the key restriction steps above.

## Feel
Calm, cozy, late-night vibe. Soft dark UI, smooth transitions, no clutter. It should feel like being on a real overnight flight with your forehead against the window.
Build it all don't deploy feature by feature because that takes time I just want to come back to claude and see it all done 
## performance
Make it work on less powerful browsers like a locked down xbox edge browser to slower chromebooks (but still make it look nice just dont render the things your not looking at)

## effort
take as much time as you need, DO NOT be lazy and take the time to make this game great and really polished. 
