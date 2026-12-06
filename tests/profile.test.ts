import { describe, expect, it } from "vitest";
import { AIRCRAFT } from "../src/data/aircraft";
import { distanceKm } from "../src/sim/geo";
import {
  createFlightPlan,
  flightTimeSec,
  sampleFlight,
  altitudeAt,
  distanceAt,
  type Endpoint,
  type FlightPlan,
} from "../src/sim/profile";

const JFK: Endpoint = { lat: 40.6394, lon: -73.7793, elevFt: 13 };
const NRT: Endpoint = { lat: 35.7686, lon: 140.3887, elevFt: 141 };
const LHR: Endpoint = { lat: 51.4707, lon: -0.4599, elevFt: 83 };
const AMS: Endpoint = { lat: 52.3086, lon: 4.7639, elevFt: -11 };
const SIN: Endpoint = { lat: 1.3502, lon: 103.994, elevFt: 22 };
const DEN: Endpoint = { lat: 39.8617, lon: -104.6732, elevFt: 5434 };

const plan = (a: Endpoint, b: Endpoint, ac = AIRCRAFT.b787): FlightPlan =>
  createFlightPlan({ origin: a, destination: b, perf: ac, departureUtc: Date.UTC(2026, 11, 6, 3, 0) });

describe("flight time", () => {
  it("is distance over cruise speed plus 30 minutes", () => {
    expect(flightTimeSec(900, 900)).toBeCloseTo(3600 + 1800, 6);
    expect(flightTimeSec(0, 900)).toBeCloseTo(1800, 6);
    const d = distanceKm(JFK, NRT);
    expect(flightTimeSec(d, 903) / 3600).toBeCloseTo(d / 903 + 0.5, 6);
  });

  it("plans long-haul flights to exactly the block time", () => {
    for (const [a, b] of [
      [JFK, NRT],
      [LHR, SIN],
      [JFK, LHR],
    ] as const) {
      const p = plan(a, b);
      expect(p.totalSec).toBeCloseTo(p.blockSec, 3);
    }
  });

  it("gives a realistic duration for JFK to NRT on a 787", () => {
    const p = plan(JFK, NRT);
    const hours = p.totalSec / 3600;
    expect(hours).toBeGreaterThan(12.2);
    expect(hours).toBeLessThan(12.7);
  });

  it("keeps taxi phases positive on short hops", () => {
    const p = plan(LHR, AMS, AIRCRAFT.a320);
    expect(p.dur.taxiOut).toBeGreaterThan(0);
    expect(p.dur.taxiIn).toBeGreaterThan(0);
    expect(p.totalSec).toBeGreaterThanOrEqual(p.blockSec - 1);
    expect(p.totalSec / 60).toBeLessThan(80);
  });
});

describe("flight profile", () => {
  it("climbs to a realistic cruise altitude on long flights", () => {
    const p = plan(JFK, NRT);
    expect(p.initialCruiseFt).toBeGreaterThanOrEqual(33000);
    expect(p.finalCruiseFt).toBeGreaterThanOrEqual(35000);
    expect(p.finalCruiseFt).toBeLessThanOrEqual(41000);
    const mid = sampleFlight(p, p.totalSec / 2);
    expect(mid.phase).toBe("cruise");
    expect(mid.altFt).toBeGreaterThanOrEqual(35000);
    expect(mid.altFt).toBeLessThanOrEqual(39000);
  });

  it("uses a lower cruise level on short flights", () => {
    const p = plan(LHR, AMS, AIRCRAFT.a320);
    expect(p.finalCruiseFt).toBeLessThan(30000);
    expect(p.finalCruiseFt).toBeGreaterThan(10000);
  });

  it("starts and ends on the ground at field elevation", () => {
    const p = plan(DEN, JFK);
    const s0 = sampleFlight(p, 0);
    const s1 = sampleFlight(p, p.totalSec);
    expect(s0.altFt).toBe(DEN.elevFt);
    expect(s0.onGround).toBe(true);
    expect(s0.phase).toBe("gate");
    expect(s1.altFt).toBe(JFK.elevFt);
    expect(s1.phase).toBe("arrived");
    expect(s1.distanceRemainingKm).toBeCloseTo(0, 6);
    expect(s1.lat).toBeCloseTo(JFK.lat, 4);
    expect(s1.lon).toBeCloseTo(JFK.lon, 4);
  });

  it("passes through every phase in order", () => {
    const p = plan(JFK, LHR);
    const order = ["gate", "taxi-out", "takeoff", "climb", "cruise", "descent", "approach", "landing", "taxi-in", "arrived"];
    const seen: string[] = [];
    const times: number[] = [];
    for (let t = 0; t < p.totalSec; t += 5) times.push(t);
    times.push(p.totalSec);
    for (const t of times) {
      const ph = sampleFlight(p, t).phase;
      if (seen[seen.length - 1] !== ph) seen.push(ph);
    }
    expect(seen).toEqual(order);
  });

  it("has continuous, monotonic distance and continuous altitude", () => {
    const p = plan(LHR, SIN);
    let prevD = 0;
    let prevA = altitudeAt(p, 0);
    for (let t = 0; t <= p.totalSec; t += 2) {
      const d = distanceAt(p, t);
      const a = altitudeAt(p, t);
      expect(d).toBeGreaterThanOrEqual(prevD - 1e-9);
      expect(d - prevD).toBeLessThan(1);
      expect(Math.abs(a - prevA)).toBeLessThan(150);
      prevD = d;
      prevA = a;
    }
    expect(distanceAt(p, p.totalSec)).toBeCloseTo(p.distanceKm, 6);
  });

  it("matches distance at phase boundaries", () => {
    const p = plan(JFK, NRT);
    const eps = 1e-6;
    for (const b of [p.at.climb, p.at.cruise, p.at.descent, p.at.landing, p.at.taxiIn]) {
      expect(distanceAt(p, b - eps)).toBeCloseTo(distanceAt(p, b + eps), 3);
    }
  });

  it("derives sensible speeds and vertical rates", () => {
    const p = plan(JFK, NRT);
    const cruise = sampleFlight(p, p.at.cruise + 3600);
    expect(cruise.groundSpeedKmh).toBeCloseTo(903, 0);
    expect(Math.abs(cruise.verticalSpeedFpm)).toBeLessThan(50);
    const climb = sampleFlight(p, p.at.climb + 60);
    expect(climb.verticalSpeedFpm).toBeGreaterThan(1500);
    expect(climb.verticalSpeedFpm).toBeLessThan(4500);
    const desc = sampleFlight(p, (p.at.descent + p.at.landing) / 2);
    expect(desc.verticalSpeedFpm).toBeLessThan(-1000);
    expect(desc.verticalSpeedFpm).toBeGreaterThan(-3500);
    const gate = sampleFlight(p, 10);
    expect(gate.groundSpeedKmh).toBe(0);
  });

  it("heads toward the destination", () => {
    const p = plan(JFK, LHR);
    const s = sampleFlight(p, p.at.cruise + 600);
    expect(s.headingDeg).toBeGreaterThan(40);
    expect(s.headingDeg).toBeLessThan(90);
  });

  it("reports progress from 0 to 1", () => {
    const p = plan(JFK, NRT);
    expect(sampleFlight(p, 0).progress).toBe(0);
    expect(sampleFlight(p, p.totalSec).progress).toBeCloseTo(1, 9);
    const half = sampleFlight(p, p.totalSec / 2).progress;
    expect(half).toBeGreaterThan(0.4);
    expect(half).toBeLessThan(0.6);
  });
});
