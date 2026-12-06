import { describe, expect, it } from "vitest";
import { SimClock } from "../src/sim/clock";
import { isaTemperatureC } from "../src/sim/atmosphere";
import { subsolarPoint, sunElevation } from "../src/sim/sun";
import { formatDuration, fromLocalInputValue, toLocalInputValue, tzOffsetMinutes, zonedToUtc } from "../src/sim/time";

describe("sim clock", () => {
  it("advances at the selected speed", () => {
    const c = new SimClock(10000, 0, 60);
    c.update(1);
    expect(c.elapsed).toBeCloseTo(60, 6);
  });

  it("eases between speeds and clamps to the end", () => {
    const c = new SimClock(100, 0, 1);
    c.setSpeed(1000);
    c.update(0.1);
    expect(c.current).toBeGreaterThan(1);
    expect(c.current).toBeLessThan(1000);
    for (let i = 0; i < 200; i++) c.update(0.1);
    expect(c.elapsed).toBe(100);
    expect(c.finished).toBe(true);
  });

  it("pauses smoothly", () => {
    const c = new SimClock(1000, 0, 10);
    c.setSpeed(0);
    for (let i = 0; i < 60; i++) c.update(1 / 30);
    expect(c.current).toBe(0);
    const t = c.elapsed;
    c.update(1);
    expect(c.elapsed).toBe(t);
  });
});

describe("atmosphere", () => {
  it("follows the ISA lapse rate", () => {
    expect(isaTemperatureC(0)).toBeCloseTo(15, 6);
    expect(isaTemperatureC(10000)).toBeCloseTo(-4.8, 1);
    expect(isaTemperatureC(38000)).toBeCloseTo(-56.5, 6);
  });
});

describe("sun", () => {
  it("puts the subsolar point near the tropics at solstices", () => {
    expect(subsolarPoint(Date.UTC(2026, 5, 21, 12)).lat).toBeCloseTo(23.44, 0);
    expect(subsolarPoint(Date.UTC(2026, 11, 21, 12)).lat).toBeCloseTo(-23.44, 0);
  });

  it("puts the noon sun over Greenwich around 12:00 UTC", () => {
    const p = subsolarPoint(Date.UTC(2026, 2, 20, 12, 7));
    expect(Math.abs(p.lon)).toBeLessThan(2);
  });

  it("knows day from night", () => {
    const london = { lat: 51.5, lon: 0 };
    expect(sunElevation(london, Date.UTC(2026, 5, 21, 12))).toBeGreaterThan(55);
    expect(sunElevation(london, Date.UTC(2026, 5, 21, 0))).toBeLessThan(0);
  });
});

describe("time zones", () => {
  it("computes offsets including DST", () => {
    expect(tzOffsetMinutes("Asia/Tokyo", Date.UTC(2026, 0, 1))).toBe(540);
    expect(tzOffsetMinutes("America/New_York", Date.UTC(2026, 0, 15))).toBe(-300);
    expect(tzOffsetMinutes("America/New_York", Date.UTC(2026, 6, 15))).toBe(-240);
  });

  it("round-trips local wall time", () => {
    const utc = zonedToUtc("America/New_York", 2026, 12, 6, 23, 30);
    expect(utc).toBe(Date.UTC(2026, 11, 7, 4, 30));
    expect(toLocalInputValue("America/New_York", utc)).toBe("2026-12-06T23:30");
    expect(fromLocalInputValue("Asia/Kolkata", "2026-03-01T08:15")).toBe(Date.UTC(2026, 2, 1, 2, 45));
  });

  it("formats durations", () => {
    expect(formatDuration(3600 * 12 + 60 * 5)).toBe("12h 05m");
    expect(formatDuration(45 * 60, true)).toBe("45 min");
  });
});
