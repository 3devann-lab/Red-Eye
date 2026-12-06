# Red Eye

A calm overnight flight in your browser. Pick two real airports, settle into a window seat, and watch the real Earth drift by while a seatback screen tracks the flight. There is no failing and nothing to manage: fly in real time all night, or speed it up.

Built with Vite, TypeScript and CesiumJS. Deploys to Vercel as a static site.

## What's in it

- **Booking**: search about 1,200 airports, see the great-circle route on a little globe, the distance and a realistic block time (distance / cruise speed + 30 min). Pick a departure time in the origin's local time, an aircraft (A320, 787 or A380) and a window side.
- **The flight**: the plane follows the great circle with a real profile (pushback, taxi, takeoff roll, climb, step climbs, cruise, descent, approach, landing, taxi in). The Cesium clock runs on simulated time, so the sun, the terminator and the city lights match the real date. Speeds: pause, 1x, 10x, 60x, 300x, 1000x.
- **The window**: Google Photorealistic 3D Tiles by day, a lit globe with Bing aerial imagery and NASA Black Marble city lights by night, Cesium World Terrain underneath. The camera sits at the window, looks slightly down and sways a little. A320 and A380 have a pull-down shade you can drag, the 787 has an electrochromic dimmer.
- **Seatback screen**: map (five zoom levels, flown route, rotated plane, day/night shading), flight info (altitude, ground speed, outside air temperature, distances, times at both ends, ETA, heading) and a route view with the altitude profile. It cycles on its own like a real IFE screen and can be expanded.
- **Light gameplay, all optional**: passport stamps for every arrival, a sightings journal with photos of the landmarks you pass (over 100 of them), 16 achievements, meal service at sensible moments, naps that fast-forward with a fade, crew announcements.
- **Sound**: procedural cabin hum per aircraft (Web Audio, no files), air noise, soft chimes, volume slider.
- **Saved progress**: passport, journal, achievements and the flight in progress are kept in `localStorage`, so you can close the tab mid-flight and resume later.

## Run it locally

Requires Node 20 or newer.

```bash
npm install
```

```bash
cp .env.example .env
```

Put your keys in `.env` (see below), then:

```bash
npm run dev
```

Other scripts:

```bash
npm test
```

```bash
npm run build
```

```bash
npm run preview
```

`npm run build` type-checks, bundles to `dist/` and copies Cesium's static `Workers`, `Assets`, `Widgets` and `ThirdParty` folders to `dist/cesium/`.

The app still runs without any keys: Cesium falls back to its shared demo token (with a warning in the credits) and, if ion is unreachable, to the offline Natural Earth imagery bundled with Cesium. For a real deployment, use your own token.

## Getting the keys

### Cesium ion token (required)

1. Create a free account at <https://ion.cesium.com>.
2. Open **Asset Depot** and add **Google Photorealistic 3D Tiles** (asset 2275207), **Cesium World Terrain**, **Bing Maps Aerial** and **Earth at Night** to your assets if they are not already there.
3. Open **Access Tokens**, create a token with the `assets:read` scope and access to those assets.
4. Set it as `VITE_CESIUM_ION_TOKEN`.

### Google Map Tiles API key (optional)

Only needed if you want to stream Photorealistic 3D Tiles straight from Google instead of through Cesium ion.

1. In the Google Cloud console, create or pick a project and enable billing.
2. Enable the **Map Tiles API**.
3. Under **APIs & Services → Credentials**, create an API key.
4. Set it as `VITE_GOOGLE_MAPS_KEY`.

## Deploying to Vercel

1. Import the repository in Vercel. The framework preset is Vite; `vercel.json` already sets the build command (`npm run build`) and output directory (`dist`), plus long cache headers for `/cesium/*` and `/assets/*`.
2. In **Project → Settings → Environment Variables**, add `VITE_CESIUM_ION_TOKEN` (and `VITE_GOOGLE_MAPS_KEY` if you use it) for Production, Preview and Development.
3. Deploy. Vite inlines `VITE_*` variables at build time, so redeploy after changing them.

## Protecting the keys

Never commit keys. `.env` is in `.gitignore`; `.env.example` only has placeholder names.

Be aware that these keys **are visible in the browser at runtime**. That is unavoidable: the browser streams tiles directly from Cesium ion and Google, so it has to send the key with each request. Anyone can open the network tab and copy it. Protection comes from restricting what the key can do and where it works:

**Cesium ion token**

- In ion, edit the token and set **Allowed URLs** to your Vercel production domain (for example `https://red-eye.vercel.app`) and `http://localhost:5173` / `http://localhost:4173` for development.
- Give the token only the `assets:read` scope and only the assets listed above.

**Google Cloud API key**

- **Application restrictions**: choose **HTTP referrers** and add your Vercel domain (for example `https://red-eye.vercel.app/*`) plus `http://localhost:5173/*` and `http://localhost:4173/*`.
- **API restrictions**: restrict the key to the **Map Tiles API** only.
- Set a **quota cap** on the Map Tiles API (APIs & Services → Map Tiles API → Quotas), for example a daily limit on root tileset requests.
- Create a **budget with alerts** in Billing so you hear about unexpected usage early.

## Performance and older devices

Red Eye picks a graphics tier on startup and you can override it in Settings:

| Tier | Used on | What changes |
| --- | --- | --- |
| Lite | Xbox and TV browsers, Chromebooks, low-memory or software-rendered GPUs | No 3D city tiles (terrain + imagery only), 30 fps cap, reduced render resolution, no anti-aliasing |
| Balanced | Most laptops | 3D tiles near the ground only, 45 fps cap, FXAA |
| High | Desktops and strong GPUs | 3D tiles all the way up, 60 fps, MSAA + FXAA |

On every tier:

- Only the window aperture is rendered, not the whole screen.
- Rendering stops when the shade is closed, a dialog is open, you're asleep or the tab is hidden.
- Resolution adapts to the frame time, and tile detail (`maximumScreenSpaceError`) drops at high time speeds.
- The seatback map redraws at a low frame rate, and the detailed coastline only loads when you zoom in.

## Controls

| Key | Action |
| --- | --- |
| Space | Pause / resume |
| 1 – 5 | Time speed 1x to 1000x |
| S | Switch window side |
| W | Shade or dimmer |
| I | Seatback screen |
| P | Take a photo |
| N | Nap |
| L | Lean in (also double-click the window) |
| R | Reading light |
| H | Hide the interface |
| Arrows | Look around |

Move the mouse around the window, or drag on touch screens, to look around.

## Project layout

```
src/
  sim/      great-circle math, flight profile, sim clock, sun position, time zones, forecasts
  view/     Cesium setup, quality tiers, window camera rig
  ui/       booking screen, cabin, seatback screen, controls, dialogs, map rendering
  game/     the flight session: events, meals, landmarks, naps, achievements
  audio/    procedural cabin sound
  data/     airports, landmarks, aircraft, meals
  state/    save/load and achievements
tests/      Vitest tests for the geo math, flight time and flight profile
scripts/    build-airports.py, which regenerates src/data/airports.json
```

## Data and credits

- Airports: [OurAirports](https://ourairports.com/data/) (public domain), time zones from [mwgg/Airports](https://github.com/mwgg/Airports) (MIT).
- Coastlines and borders: [Natural Earth](https://www.naturalearthdata.com/) via `world-atlas`.
- Imagery and terrain: Cesium ion, Bing Maps, Google Photorealistic 3D Tiles, NASA Black Marble.

To regenerate the airport list, download `airports.csv` and `countries.csv` from OurAirports and `airports.json` from mwgg/Airports, then run:

```bash
python3 scripts/build-airports.py airports.csv countries.csv mwgg.json src/data/airports.json
```
