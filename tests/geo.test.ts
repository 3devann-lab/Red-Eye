import { describe, expect, it } from "vitest";
import {
  angleDiff,
  destinationPoint,
  distanceKm,
  haversineKm,
  initialBearing,
  normalizeLon,
  slerp,
  maxLatitudeOnRoute,
} from "../src/sim/geo";

const JFK = { lat: 40.6394, lon: -73.7793 };
const LHR = { lat: 51.4707, lon: -0.4599 };
const NRT = { lat: 35.7686, lon: 140.3887 };
const SYD = { lat: -33.9461, lon: 151.177 };

describe("great-circle distance", () => {
  it("matches known route lengths", () => {
    expect(distanceKm(JFK, LHR)).toBeGreaterThan(5520);
    expect(distanceKm(JFK, LHR)).toBeLessThan(5570);
    expect(distanceKm(JFK, NRT)).toBeGreaterThan(10800);
    expect(distanceKm(JFK, NRT)).toBeLessThan(10900);
  });

  it("agrees with haversine", () => {
    for (const [a, b] of [
      [JFK, LHR],
      [LHR, SYD],
      [NRT, JFK],
    ]) {
      expect(distanceKm(a, b)).toBeCloseTo(haversineKm(a, b), 3);
    }
  });

  it("is zero for identical points and symmetric", () => {
    expect(distanceKm(JFK, JFK)).toBeCloseTo(0, 9);
    expect(distanceKm(SYD, NRT)).toBeCloseTo(distanceKm(NRT, SYD), 9);
  });

  it("handles near-antipodal points", () => {
    const a = { lat: 10, lon: 20 };
    const b = { lat: -10, lon: -160 + 1e-6 };
    expect(distanceKm(a, b)).toBeCloseTo(Math.PI * 6371.0088, 0);
  });
});

describe("spherical interpolation", () => {
  it("returns the endpoints at f=0 and f=1", () => {
    const p0 = slerp(JFK, NRT, 0);
    const p1 = slerp(JFK, NRT, 1);
    expect(p0.lat).toBeCloseTo(JFK.lat, 6);
    expect(p0.lon).toBeCloseTo(JFK.lon, 6);
    expect(p1.lat).toBeCloseTo(NRT.lat, 6);
    expect(p1.lon).toBeCloseTo(NRT.lon, 6);
  });

  it("splits distance proportionally along the great circle", () => {
    const total = distanceKm(LHR, SYD);
    for (const f of [0.1, 0.25, 0.5, 0.8]) {
      const p = slerp(LHR, SYD, f);
      expect(distanceKm(LHR, p)).toBeCloseTo(total * f, 3);
      expect(distanceKm(p, SYD)).toBeCloseTo(total * (1 - f), 3);
    }
  });

  it("follows the polar great circle on JFK-NRT", () => {
    expect(maxLatitudeOnRoute(JFK, NRT)).toBeGreaterThan(64);
    const mid = slerp(JFK, NRT, 0.5);
    expect(mid.lat).toBeGreaterThan(60);
  });

  it("crosses the antimeridian cleanly", () => {
    const a = { lat: 21.3, lon: -157.9 };
    const pts = [0.2, 0.4, 0.6].map((f) => slerp(a, NRT, f));
    for (const p of pts) expect(Math.abs(p.lon)).toBeLessThanOrEqual(180);
  });
});

describe("bearing helpers", () => {
  it("computes initial bearings", () => {
    expect(initialBearing({ lat: 0, lon: 0 }, { lat: 10, lon: 0 })).toBeCloseTo(0, 6);
    expect(initialBearing({ lat: 0, lon: 0 }, { lat: 0, lon: 10 })).toBeCloseTo(90, 6);
    const b = initialBearing(JFK, LHR);
    expect(b).toBeGreaterThan(45);
    expect(b).toBeLessThan(55);
  });

  it("destinationPoint inverts distance and bearing", () => {
    const b = initialBearing(LHR, NRT);
    const d = distanceKm(LHR, NRT);
    const p = destinationPoint(LHR, b, d);
    expect(p.lat).toBeCloseTo(NRT.lat, 4);
    expect(p.lon).toBeCloseTo(NRT.lon, 4);
  });

  it("normalizes longitudes and angle differences", () => {
    expect(normalizeLon(190)).toBeCloseTo(-170, 9);
    expect(normalizeLon(-190)).toBeCloseTo(170, 9);
    expect(angleDiff(350, 10)).toBeCloseTo(20, 9);
    expect(angleDiff(10, 350)).toBeCloseTo(-20, 9);
  });
});
