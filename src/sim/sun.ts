import { DEG, RAD, normalizeLon, toVec, type LatLon } from "./geo";
import { EARTH_RADIUS_KM } from "./geo";

export function subsolarPoint(utcMs: number): LatLon {
  const d = utcMs / 86400000 + 2440587.5 - 2451545.0;
  const g = (357.529 + 0.98560028 * d) * DEG;
  const q = 280.459 + 0.98564736 * d;
  const L = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * DEG;
  const e = (23.439 - 0.00000036 * d) * DEG;
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)) * RAD;
  const dec = Math.asin(Math.sin(e) * Math.sin(L)) * RAD;
  const gmst = (18.697374558 + 24.06570982441908 * d) % 24;
  return { lat: dec, lon: normalizeLon(ra - gmst * 15) };
}

export function sunElevation(p: LatLon, utcMs: number): number {
  const s = toVec(subsolarPoint(utcMs));
  const v = toVec(p);
  const dp = s[0] * v[0] + s[1] * v[1] + s[2] * v[2];
  return Math.asin(Math.max(-1, Math.min(1, dp))) * RAD;
}

export function horizonDipDeg(altM: number): number {
  const r = EARTH_RADIUS_KM * 1000;
  return Math.acos(r / (r + Math.max(0, altM))) * RAD;
}

export function apparentSunElevation(p: LatLon, utcMs: number, altM: number): number {
  return sunElevation(p, utcMs) + horizonDipDeg(altM) + 0.833;
}

export type Daylight = "day" | "golden" | "twilight" | "night";

export function daylightAt(elev: number): Daylight {
  if (elev > 6) return "day";
  if (elev > -1) return "golden";
  if (elev > -10) return "twilight";
  return "night";
}

export function solarHour(lon: number, utcMs: number): number {
  const sub = subsolarPoint(utcMs);
  const h = 12 + (normalizeLon(lon - sub.lon) / 15);
  return ((h % 24) + 24) % 24;
}
