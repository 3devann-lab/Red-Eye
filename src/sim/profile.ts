import { distanceKm, initialBearing, slerp, type LatLon } from "./geo";

export interface Endpoint extends LatLon {
  elevFt: number;
}

export interface PerfInput {
  cruiseKmh: number;
  cruiseAltFt: number;
  climbMin: number;
  descentMin: number;
  rotateKmh: number;
  approachKmh: number;
}

export interface PlanInput {
  origin: Endpoint;
  destination: Endpoint;
  perf: PerfInput;
  departureUtc: number;
}

export type Phase =
  | "gate"
  | "taxi-out"
  | "takeoff"
  | "climb"
  | "cruise"
  | "descent"
  | "approach"
  | "landing"
  | "taxi-in"
  | "arrived";

export interface StepClimb {
  start: number;
  dur: number;
  deltaFt: number;
}

export interface FlightPlan {
  origin: Endpoint;
  destination: Endpoint;
  perf: PerfInput;
  departureUtc: number;
  distanceKm: number;
  blockSec: number;
  totalSec: number;
  cruiseKmh: number;
  initialCruiseFt: number;
  finalCruiseFt: number;
  steps: StepClimb[];
  dur: { gate: number; taxiOut: number; roll: number; climb: number; cruise: number; descent: number; landing: number; taxiIn: number };
  at: { taxi: number; roll: number; climb: number; cruise: number; descent: number; landing: number; taxiIn: number; end: number };
  dist: { roll: number; climb: number; cruise: number; descent: number; landing: number };
  initialCourse: number;
  finalCourse: number;
}

export interface FlightState {
  t: number;
  utc: number;
  phase: Phase;
  lat: number;
  lon: number;
  altFt: number;
  agl: number;
  groundSpeedKmh: number;
  verticalSpeedFpm: number;
  headingDeg: number;
  pitchDeg: number;
  distanceFlownKm: number;
  distanceRemainingKm: number;
  progress: number;
  timeRemainingSec: number;
  onGround: boolean;
}

export const TAKEOFF_ROLL_SEC = 42;
export const LANDING_ROLL_SEC = 35;
export const TAXI_KMH = 22;
export const BLOCK_OVERHEAD_SEC = 30 * 60;
const MIN_TAXI_OUT = 4 * 60;
const MIN_TAXI_IN = 3 * 60;
const STEP_DUR = 4 * 60;

export function flightTimeSec(distKm: number, cruiseKmh: number): number {
  return (distKm / cruiseKmh) * 3600 + BLOCK_OVERHEAD_SEC;
}

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

function climbDistKm(tSec: number, vR: number, vC: number, u: number): number {
  const integral = u - (1 - (1 - u) ** 3) / 3;
  return (tSec / 3600) * (vR * u + (vC - vR) * integral);
}

function descentDistKm(tSec: number, vC: number, vA: number, u: number): number {
  return (tSec / 3600) * (vC * u - ((vC - vA) * u ** 3) / 3);
}

export function chooseCruiseAltitude(distKm: number, maxAltFt: number): number {
  const byDistance = Math.round((distKm * 70) / 1000) * 1000;
  return clamp(byDistance, 6000, maxAltFt);
}

export function createFlightPlan(input: PlanInput): FlightPlan {
  const { origin, destination, perf } = input;
  const d = Math.max(1, distanceKm(origin, destination));
  const vC = Math.min(perf.cruiseKmh, 380 + d * 1.2);
  const vR = perf.rotateKmh;
  const vA = Math.min(perf.approachKmh, vC);
  const blockSec = flightTimeSec(d, perf.cruiseKmh);

  const rollDist = ((vR / 2) * TAKEOFF_ROLL_SEC) / 3600;
  const landDist = (((vA + 30) / 2) * LANDING_ROLL_SEC) / 3600;
  const airborneDist = Math.max(0.5, d - rollDist - landDist);

  let alt = chooseCruiseAltitude(d, perf.cruiseAltFt);
  const field0 = origin.elevFt;
  const field1 = destination.elevFt;

  const timesFor = (a: number) => {
    const climbFrac = Math.max(0.15, (a - field0) / perf.cruiseAltFt);
    const descFrac = Math.max(0.15, (a - field1) / perf.cruiseAltFt);
    return {
      climb: perf.climbMin * 60 * climbFrac ** 0.85,
      descent: perf.descentMin * 60 * descFrac ** 0.85,
    };
  };

  let t = timesFor(alt);
  let dClimb = climbDistKm(t.climb, vR, vC, 1);
  let dDesc = descentDistKm(t.descent, vC, vA, 1);
  while (dClimb + dDesc > 0.9 * airborneDist && alt > 6000) {
    alt -= 1000;
    t = timesFor(alt);
    dClimb = climbDistKm(t.climb, vR, vC, 1);
    dDesc = descentDistKm(t.descent, vC, vA, 1);
  }
  if (dClimb + dDesc > 0.9 * airborneDist) {
    const r = (0.9 * airborneDist) / (dClimb + dDesc);
    t = { climb: t.climb * r, descent: t.descent * r };
    dClimb *= r;
    dDesc *= r;
  }

  const dCruise = airborneDist - dClimb - dDesc;
  const tCruise = (dCruise / vC) * 3600;

  const steps: StepClimb[] = [];
  let initialCruiseFt = alt;
  if (alt >= 35000) {
    if (tCruise > 6 * 3600) {
      initialCruiseFt = alt - 4000;
      steps.push({ start: tCruise * 0.33, dur: STEP_DUR, deltaFt: 2000 });
      steps.push({ start: tCruise * 0.66, dur: STEP_DUR, deltaFt: 2000 });
    } else if (tCruise > 3.5 * 3600) {
      initialCruiseFt = alt - 2000;
      steps.push({ start: tCruise * 0.5, dur: STEP_DUR, deltaFt: 2000 });
    }
  }
  if (initialCruiseFt !== alt) {
    t.climb = timesFor(initialCruiseFt).climb;
    dClimb = climbDistKm(t.climb, vR, vC, 1);
  }
  const dCruise2 = airborneDist - dClimb - dDesc;
  const tCruise2 = Math.max(0, (dCruise2 / vC) * 3600);
  for (const s of steps) s.start = Math.min(s.start, Math.max(0, tCruise2 - STEP_DUR));

  const flying = TAKEOFF_ROLL_SEC + t.climb + tCruise2 + t.descent + LANDING_ROLL_SEC;
  const taxiTotal = Math.max(MIN_TAXI_OUT + MIN_TAXI_IN, blockSec - flying);
  let taxiIn = Math.max(MIN_TAXI_IN, taxiTotal / 3);
  let taxiOut = taxiTotal - taxiIn;
  if (taxiOut < MIN_TAXI_OUT) {
    taxiOut = MIN_TAXI_OUT;
    taxiIn = Math.max(MIN_TAXI_IN, taxiTotal - taxiOut);
  }
  const gate = Math.min(taxiOut * 0.4, 6 * 60);

  const at = {
    taxi: gate,
    roll: taxiOut,
    climb: 0,
    cruise: 0,
    descent: 0,
    landing: 0,
    taxiIn: 0,
    end: 0,
  };
  at.climb = at.roll + TAKEOFF_ROLL_SEC;
  at.cruise = at.climb + t.climb;
  at.descent = at.cruise + tCruise2;
  at.landing = at.descent + t.descent;
  at.taxiIn = at.landing + LANDING_ROLL_SEC;
  at.end = at.taxiIn + taxiIn;

  const finalCruiseFt = initialCruiseFt + steps.reduce((s, x) => s + x.deltaFt, 0);

  return {
    origin,
    destination,
    perf,
    departureUtc: input.departureUtc,
    distanceKm: d,
    blockSec,
    totalSec: at.end,
    cruiseKmh: vC,
    initialCruiseFt,
    finalCruiseFt,
    steps,
    dur: {
      gate,
      taxiOut,
      roll: TAKEOFF_ROLL_SEC,
      climb: t.climb,
      cruise: tCruise2,
      descent: t.descent,
      landing: LANDING_ROLL_SEC,
      taxiIn,
    },
    at,
    dist: { roll: rollDist, climb: dClimb, cruise: dCruise2, descent: dDesc, landing: landDist },
    initialCourse: initialBearing(origin, destination),
    finalCourse: (initialBearing(destination, origin) + 180) % 360,
  };
}

function cruiseAltAt(plan: FlightPlan, tc: number): number {
  let a = plan.initialCruiseFt;
  for (const s of plan.steps) a += s.deltaFt * smoothstep(s.start, s.start + s.dur, tc);
  return a;
}

export function altitudeAt(plan: FlightPlan, t: number): number {
  const { at, dur, origin, destination } = plan;
  if (t < at.climb) return origin.elevFt;
  if (t < at.cruise) {
    const u = (t - at.climb) / dur.climb;
    return origin.elevFt + (plan.initialCruiseFt - origin.elevFt) * (1 - (1 - u) ** 2);
  }
  if (t < at.descent) return cruiseAltAt(plan, t - at.cruise);
  if (t < at.landing) {
    const u = (t - at.descent) / dur.descent;
    return destination.elevFt + (plan.finalCruiseFt - destination.elevFt) * 0.5 * (1 + Math.cos(Math.PI * u));
  }
  return destination.elevFt;
}

export function distanceAt(plan: FlightPlan, t: number): number {
  const { at, dur, dist, perf } = plan;
  const vC = plan.cruiseKmh;
  const vR = perf.rotateKmh;
  const vA = Math.min(perf.approachKmh, vC);
  if (t <= at.roll) return 0;
  if (t < at.climb) {
    const s = t - at.roll;
    return ((vR / dur.roll) * s * s) / 2 / 3600;
  }
  let acc = dist.roll;
  if (t < at.cruise) return acc + climbDistKm(dur.climb, vR, vC, (t - at.climb) / dur.climb);
  acc += dist.climb;
  if (t < at.descent) return acc + (vC * (t - at.cruise)) / 3600;
  acc += dist.cruise;
  if (t < at.landing) return acc + descentDistKm(dur.descent, vC, vA, (t - at.descent) / dur.descent);
  acc += dist.descent;
  if (t < at.taxiIn) {
    const s = t - at.landing;
    const decel = (vA - 30) / dur.landing;
    return acc + (vA * s - (decel * s * s) / 2) / 3600;
  }
  return plan.distanceKm;
}

export function groundSpeedAt(plan: FlightPlan, t: number): number {
  const { at, dur, perf } = plan;
  const vC = plan.cruiseKmh;
  const vR = perf.rotateKmh;
  const vA = Math.min(perf.approachKmh, vC);
  if (t < at.taxi) return 0;
  if (t < at.roll) return t > at.roll - 20 ? TAXI_KMH * ((at.roll - t) / 20) : TAXI_KMH;
  if (t < at.climb) return (vR * (t - at.roll)) / dur.roll;
  if (t < at.cruise) {
    const u = (t - at.climb) / dur.climb;
    return vR + (vC - vR) * (1 - (1 - u) ** 2);
  }
  if (t < at.descent) return vC;
  if (t < at.landing) {
    const u = (t - at.descent) / dur.descent;
    return vC - (vC - vA) * u * u;
  }
  if (t < at.taxiIn) return vA - ((vA - 30) * (t - at.landing)) / dur.landing;
  if (t < at.end - 30) return TAXI_KMH;
  if (t < at.end) return TAXI_KMH * ((at.end - t) / 30);
  return 0;
}

export function phaseAt(plan: FlightPlan, t: number): Phase {
  const { at } = plan;
  if (t < at.taxi) return "gate";
  if (t < at.roll) return "taxi-out";
  if (t < at.climb) return "takeoff";
  if (t < at.cruise) return "climb";
  if (t < at.descent) return "cruise";
  if (t < at.landing) {
    return altitudeAt(plan, t) - plan.destination.elevFt < 2500 ? "approach" : "descent";
  }
  if (t < at.taxiIn) return "landing";
  if (t < at.end) return "taxi-in";
  return "arrived";
}

function pitchAt(plan: FlightPlan, t: number): number {
  const { at, dur } = plan;
  if (t < at.roll) return 0;
  if (t < at.climb) return 10 * smoothstep(at.climb - 5, at.climb, t);
  if (t < at.cruise) {
    const u = (t - at.climb) / dur.climb;
    return 2.5 + 8.5 * (1 - u) ** 1.5;
  }
  if (t < at.descent) return 2.5;
  if (t < at.landing) {
    const u = (t - at.descent) / dur.descent;
    return 2.5 - 2 * smoothstep(0, 0.05, u) + 3 * smoothstep(0.75, 0.97, u);
  }
  if (t < at.taxiIn) return 3.5 * (1 - smoothstep(at.landing, at.landing + 6, t));
  return 0;
}

export function sampleFlight(plan: FlightPlan, tRaw: number): FlightState {
  const t = clamp(tRaw, 0, plan.totalSec);
  const flown = distanceAt(plan, t);
  const f = clamp(flown / plan.distanceKm, 0, 1);
  const pos = slerp(plan.origin, plan.destination, f);
  const altFt = altitudeAt(plan, t);
  const dtv = 1;
  const vs = ((altitudeAt(plan, Math.min(plan.totalSec, t + dtv)) - altitudeAt(plan, Math.max(0, t - dtv))) / (2 * dtv)) * 60;
  const remaining = Math.max(0, plan.distanceKm - flown);

  let heading: number;
  if (f <= 0) heading = plan.initialCourse;
  else if (remaining < 0.3) heading = plan.finalCourse;
  else heading = initialBearing(pos, plan.destination);

  const phase = phaseAt(plan, t);
  const onGround = phase === "gate" || phase === "taxi-out" || phase === "takeoff" || phase === "landing" || phase === "taxi-in" || phase === "arrived";
  const fieldElev = f < 0.5 ? plan.origin.elevFt : plan.destination.elevFt;

  return {
    t,
    utc: plan.departureUtc + t * 1000,
    phase,
    lat: pos.lat,
    lon: pos.lon,
    altFt,
    agl: Math.max(0, altFt - fieldElev),
    groundSpeedKmh: groundSpeedAt(plan, t),
    verticalSpeedFpm: Math.abs(vs) < 1 ? 0 : vs,
    headingDeg: heading,
    pitchDeg: pitchAt(plan, t),
    distanceFlownKm: flown,
    distanceRemainingKm: remaining,
    progress: f,
    timeRemainingSec: plan.totalSec - t,
    onGround,
  };
}

export const PHASE_LABEL: Record<Phase, string> = {
  gate: "At the gate",
  "taxi-out": "Taxiing",
  takeoff: "Takeoff",
  climb: "Climbing",
  cruise: "Cruising",
  descent: "Descending",
  approach: "Final approach",
  landing: "Landing",
  "taxi-in": "Taxiing to gate",
  arrived: "Arrived",
};
