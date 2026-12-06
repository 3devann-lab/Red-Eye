import { distanceKm, horizonDistanceKm, type LatLon } from "./geo";
import { sampleFlight, type FlightPlan } from "./profile";
import { apparentSunElevation } from "./sun";

export interface SunEvent {
  t: number;
  lat: number;
  lon: number;
}

export interface Forecast {
  sunrise: SunEvent | null;
  sunset: SunEvent | null;
  equator: boolean;
  dateline: boolean;
  arctic: boolean;
  maxLat: number;
  darkFraction: number;
  landmarks: string[];
}

export interface LandmarkLike extends LatLon {
  id: string;
  radiusKm: number;
}

export function sightRangeKm(altFt: number): number {
  const h = horizonDistanceKm(altFt * 0.3048);
  return Math.min(170, Math.max(18, h * 0.36));
}

export function forecastFlight(plan: FlightPlan, landmarks: LandmarkLike[], step = 120): Forecast {
  const out: Forecast = {
    sunrise: null,
    sunset: null,
    equator: false,
    dateline: false,
    arctic: false,
    maxLat: 0,
    darkFraction: 0,
    landmarks: [],
  };
  const seen = new Set<string>();
  let prev = sampleFlight(plan, plan.at.climb);
  let prevElev = apparentSunElevation(prev, prev.utc, prev.altFt * 0.3048);
  let dark = 0;
  let n = 0;
  for (let t = plan.at.climb + step; t <= plan.at.landing; t += step) {
    const s = sampleFlight(plan, t);
    const elev = apparentSunElevation(s, s.utc, s.altFt * 0.3048);
    if (prevElev < 0 && elev >= 0 && !out.sunrise) out.sunrise = { t, lat: s.lat, lon: s.lon };
    if (prevElev >= 0 && elev < 0 && !out.sunset) out.sunset = { t, lat: s.lat, lon: s.lon };
    if (Math.sign(prev.lat) !== Math.sign(s.lat) && prev.lat !== 0) out.equator = true;
    if (Math.abs(prev.lon - s.lon) > 180) out.dateline = true;
    out.maxLat = Math.max(out.maxLat, Math.abs(s.lat));
    if (elev < -4) dark++;
    n++;
    if (s.altFt > 8000) {
      const range = sightRangeKm(s.altFt);
      for (const l of landmarks) {
        if (seen.has(l.id)) continue;
        if (distanceKm(s, l) < l.radiusKm + range) {
          seen.add(l.id);
          out.landmarks.push(l.id);
        }
      }
    }
    prev = s;
    prevElev = elev;
  }
  out.arctic = out.maxLat > 66.56;
  out.darkFraction = n ? dark / n : 0;
  return out;
}
