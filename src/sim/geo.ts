export const EARTH_RADIUS_KM = 6371.0088;
export const DEG = Math.PI / 180;
export const RAD = 180 / Math.PI;
export const KM_PER_MILE = 1.609344;
export const KM_PER_NM = 1.852;
export const FT_PER_M = 3.28084;

export interface LatLon {
  lat: number;
  lon: number;
}

export type Vec3 = [number, number, number];

export function toVec(p: LatLon): Vec3 {
  const la = p.lat * DEG;
  const lo = p.lon * DEG;
  const c = Math.cos(la);
  return [c * Math.cos(lo), c * Math.sin(lo), Math.sin(la)];
}

export function fromVec(v: Vec3): LatLon {
  const [x, y, z] = v;
  const lat = Math.atan2(z, Math.hypot(x, y)) * RAD;
  const lon = Math.atan2(y, x) * RAD;
  return { lat, lon };
}

function dot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function norm(a: Vec3): number {
  return Math.hypot(a[0], a[1], a[2]);
}

export function centralAngle(a: LatLon, b: LatLon): number {
  const va = toVec(a);
  const vb = toVec(b);
  return Math.atan2(norm(cross(va, vb)), dot(va, vb));
}

export function distanceKm(a: LatLon, b: LatLon): number {
  return centralAngle(a, b) * EARTH_RADIUS_KM;
}

export function haversineKm(a: LatLon, b: LatLon): number {
  const dLat = (b.lat - a.lat) * DEG;
  const dLon = (b.lon - a.lon) * DEG;
  const s =
    Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * DEG) * Math.cos(b.lat * DEG) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(s)));
}

export function slerp(a: LatLon, b: LatLon, f: number): LatLon {
  const va = toVec(a);
  const vb = toVec(b);
  const omega = Math.atan2(norm(cross(va, vb)), dot(va, vb));
  if (omega < 1e-12) return { lat: a.lat, lon: a.lon };
  const so = Math.sin(omega);
  const k1 = Math.sin((1 - f) * omega) / so;
  const k2 = Math.sin(f * omega) / so;
  return fromVec([k1 * va[0] + k2 * vb[0], k1 * va[1] + k2 * vb[1], k1 * va[2] + k2 * vb[2]]);
}

export function initialBearing(a: LatLon, b: LatLon): number {
  const la1 = a.lat * DEG;
  const la2 = b.lat * DEG;
  const dLon = (b.lon - a.lon) * DEG;
  const y = Math.sin(dLon) * Math.cos(la2);
  const x = Math.cos(la1) * Math.sin(la2) - Math.sin(la1) * Math.cos(la2) * Math.cos(dLon);
  return normalizeDeg(Math.atan2(y, x) * RAD);
}

export function destinationPoint(a: LatLon, bearingDeg: number, distKm: number): LatLon {
  const d = distKm / EARTH_RADIUS_KM;
  const br = bearingDeg * DEG;
  const la1 = a.lat * DEG;
  const lo1 = a.lon * DEG;
  const la2 = Math.asin(Math.sin(la1) * Math.cos(d) + Math.cos(la1) * Math.sin(d) * Math.cos(br));
  const lo2 =
    lo1 + Math.atan2(Math.sin(br) * Math.sin(d) * Math.cos(la1), Math.cos(d) - Math.sin(la1) * Math.sin(la2));
  return { lat: la2 * RAD, lon: normalizeLon(lo2 * RAD) };
}

export function normalizeDeg(d: number): number {
  const r = d % 360;
  return r < 0 ? r + 360 : r;
}

export function normalizeLon(lon: number): number {
  let l = ((lon + 180) % 360 + 360) % 360 - 180;
  if (l === -180 && lon > 0) l = 180;
  return l;
}

export function angleDiff(a: number, b: number): number {
  let d = (b - a) % 360;
  if (d > 180) d -= 360;
  if (d <= -180) d += 360;
  return d;
}

export function greatCirclePoints(a: LatLon, b: LatLon, n: number): LatLon[] {
  const pts: LatLon[] = [];
  for (let i = 0; i <= n; i++) pts.push(slerp(a, b, i / n));
  return pts;
}

export function maxLatitudeOnRoute(a: LatLon, b: LatLon, samples = 128): number {
  let m = 0;
  for (let i = 0; i <= samples; i++) {
    const p = slerp(a, b, i / samples);
    m = Math.max(m, Math.abs(p.lat));
  }
  return m;
}

export function compassPoint(deg: number): string {
  const pts = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
  return pts[Math.round(normalizeDeg(deg) / 22.5) % 16];
}

export function horizonDistanceKm(altM: number): number {
  const r = EARTH_RADIUS_KM * 1000;
  return Math.sqrt(Math.max(0, 2 * r * altM + altM * altM)) / 1000;
}
