import raw from "./airports.json";
import { distanceKm } from "../sim/geo";

export interface Airport {
  iata: string;
  icao: string;
  name: string;
  city: string;
  country: string;
  cc: string;
  continent: string;
  lat: number;
  lon: number;
  elev: number;
  tz: string;
}

export const AIRPORTS: Airport[] = raw as Airport[];
export const AIRPORT_BY_IATA = new Map<string, Airport>(AIRPORTS.map((a) => [a.iata, a]));

export const CONTINENT_NAMES: Record<string, string> = {
  AF: "Africa",
  AN: "Antarctica",
  AS: "Asia",
  EU: "Europe",
  NA: "North America",
  OC: "Oceania",
  SA: "South America",
};

export const MAJOR_HUBS = (
  "ATL PEK PKX DXB LAX ORD LHR HND HKG PVG CDG AMS DFW CAN FRA IST DEL CGK SIN ICN DEN BKK JFK KUL SFO MAD " +
  "BCN BOM YYZ SEA MEX MUC MIA SYD EWR MNL FCO IAH NRT KIX DOH ZRH CPH OSL ARN HEL VIE BRU DUB LIS GRU EZE SCL " +
  "BOG LIM JNB CAI ADD NBO AKL MEL BNE PER YVR YUL BOS IAD HNL ANC KEF TLV AUH RUH CMB MLE KTM TPE " +
  "HAN SGN DPS CTS OKA FUK CPT LOS ACC CMN ATH WAW PRG BER GVA NCE MAN EDI LAS PHX MSP DTW CLT MCO " +
  "GIG CUN HAV PTY SJO USH PPT NAN GUM IPC UIO LYR"
).split(" ");

const MAJOR_SET = new Set(MAJOR_HUBS);
export const isMajor = (iata: string) => MAJOR_SET.has(iata);

const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

interface Indexed {
  a: Airport;
  city: string;
  name: string;
  country: string;
  words: string[];
}

let index: Indexed[] | null = null;
function getIndex(): Indexed[] {
  if (!index) {
    index = AIRPORTS.map((a) => {
      const city = norm(a.city);
      const name = norm(a.name);
      return { a, city, name, country: norm(a.country), words: `${city} ${name}`.split(/[\s\-/().,']+/).filter(Boolean) };
    });
  }
  return index;
}

export function searchAirports(query: string, limit = 8): Airport[] {
  const q = norm(query.trim());
  if (!q) return MAJOR_HUBS.slice(0, limit).map((c) => AIRPORT_BY_IATA.get(c)!).filter(Boolean);
  const scored: { a: Airport; s: number }[] = [];
  for (const it of getIndex()) {
    const iata = it.a.iata.toLowerCase();
    let s = 0;
    if (iata === q) s = 1000;
    else if (it.a.icao.toLowerCase() === q) s = 900;
    else if (q.length <= 3 && iata.startsWith(q)) s = 400;
    if (it.city === q) s = Math.max(s, 700);
    else if (it.city.startsWith(q)) s = Math.max(s, 450);
    else if (it.words.some((w) => w.startsWith(q))) s = Math.max(s, 250);
    else if (it.name.includes(q) || it.city.includes(q)) s = Math.max(s, 120);
    else if (it.country.startsWith(q)) s = Math.max(s, 80);
    if (s > 0) {
      if (MAJOR_SET.has(it.a.iata)) s += 60;
      scored.push({ a: it.a, s });
    }
  }
  scored.sort((x, y) => y.s - x.s || x.a.city.localeCompare(y.a.city));
  return scored.slice(0, limit).map((x) => x.a);
}

export function nearestAirport(lat: number, lon: number, pool: Airport[] = AIRPORTS): { airport: Airport; km: number } {
  let best = pool[0];
  let bestD = Infinity;
  const p = { lat, lon };
  for (const a of pool) {
    if (Math.abs(a.lat - lat) > 25) continue;
    const d = distanceKm(p, a);
    if (d < bestD) {
      bestD = d;
      best = a;
    }
  }
  if (!isFinite(bestD)) {
    for (const a of pool) {
      const d = distanceKm(p, a);
      if (d < bestD) {
        bestD = d;
        best = a;
      }
    }
  }
  return { airport: best, km: bestD };
}

export function randomRoute(originIata?: string): [Airport, Airport] {
  const hubs = MAJOR_HUBS.map((c) => AIRPORT_BY_IATA.get(c)).filter((a): a is Airport => !!a);
  const origin = (originIata && AIRPORT_BY_IATA.get(originIata)) || hubs[Math.floor(Math.random() * hubs.length)];
  const candidates = hubs.filter((h) => {
    const d = distanceKm(origin, h);
    return h.iata !== origin.iata && d > 3500 && d < 14500;
  });
  const pool = candidates.length ? candidates : hubs.filter((h) => h.iata !== origin.iata);
  return [origin, pool[Math.floor(Math.random() * pool.length)]];
}
