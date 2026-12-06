import { AIRPORT_BY_IATA, nearestAirport, type Airport } from "../data/airports";
import { AIRCRAFT, type Aircraft } from "../data/aircraft";
import { LANDMARKS, type Landmark } from "../data/landmarks";
import { mealKindForHour, mealOptions, MEAL_TITLES, type MealKind } from "../data/meals";
import { SimClock } from "../sim/clock";
import { angleDiff, distanceKm, initialBearing } from "../sim/geo";
import { createFlightPlan, PHASE_LABEL, sampleFlight, type FlightPlan, type FlightState, type Phase } from "../sim/profile";
import { outsideAirTempC } from "../sim/atmosphere";
import { apparentSunElevation, solarHour, sunElevation } from "../sim/sun";
import { sightRangeKm } from "../sim/forecast";
import { waterName } from "../sim/regions";
import { formatClock, formatDuration, wallTimeIn } from "../sim/time";
import { store, type SavedFlight, type Side, type Stamp } from "../state/store";
import { ACHIEVEMENT_BY_ID } from "../state/achievements";
import type { WorldView } from "../view/viewer";
import type { WindowCamera } from "../view/camera";
import type { Cabin } from "../ui/cabin";
import type { Ife } from "../ui/ife";
import type { Controls } from "../ui/controls";
import type { Notifier } from "../ui/notify";
import type { CabinAudio } from "../audio/cabinAudio";
import { countryAt, isLand } from "../ui/mapdata";
import type { ArrivalInfo } from "../ui/overlays";

export interface SessionDeps {
  view: WorldView;
  camera: WindowCamera;
  cabin: Cabin;
  ife: Ife;
  controls: Controls;
  notify: Notifier;
  audio: CabinAudio;
  napLayer: HTMLElement;
  onArrive: (info: ArrivalInfo) => void;
}

interface MealSlot {
  id: string;
  t: number;
  region: string;
}

interface NapState {
  from: number;
  to: number;
  rate: number;
  phase: "falling" | "asleep" | "waking";
  timer: number;
}

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

function partOfDay(utc: number, tz: string): string {
  const hr = wallTimeIn(tz, utc).hour;
  if (hr < 5) return "at night";
  if (hr < 12) return "in the morning";
  if (hr < 17) return "in the afternoon";
  if (hr < 21) return "in the evening";
  return "at night";
}

function friendlyTime(utc: number, tz: string): string {
  const t = formatClock(utc, tz, true).replace(/^0/, "");
  return `${t.replace(/\s?(AM|PM)/i, "")} ${partOfDay(utc, tz)}`;
}

export function describePlace(lat: number, lon: number): string {
  const near = nearestAirport(lat, lon);
  if (near.km < 45) return `Near ${near.airport.city}`;
  if (isLand(lat, lon)) {
    const c = countryAt(lat, lon);
    return c ? `Over ${c}` : `Near ${near.airport.city}`;
  }
  const w = waterName(lat, lon);
  return `Over ${w}`;
}

export class FlightSession {
  readonly saved: SavedFlight;
  readonly plan: FlightPlan;
  readonly origin: Airport;
  readonly dest: Airport;
  readonly aircraft: Aircraft;
  readonly clock: SimClock;
  state: FlightState;
  arrived = false;
  reading = false;

  private prev: FlightState;
  private deps: SessionDeps;
  private mood: [number, number, number] = [236, 236, 246];
  private offsetOrigin = 0;
  private offsetDest = 0;
  private groundH: number | undefined;
  private lastGroundSample = 0;
  private lastSave = 0;
  private lastLandmarkCheck = 0;
  private lastStrip = 0;
  private meals: MealSlot[] = [];
  private landmarkPrompt: { id: string; shownAt: number } | null = null;
  private landmarkQueue: string[] = [];
  private nap: NapState | null = null;
  private cabinLevel = 0.8;
  private frost = 0;
  private trayUntil = 0;
  private sunElev = 0;
  private apparentElev = 0;
  private resumeSpeed = 1;

  constructor(saved: SavedFlight, deps: SessionDeps) {
    this.saved = saved;
    this.deps = deps;
    const o = AIRPORT_BY_IATA.get(saved.originIata);
    const d = AIRPORT_BY_IATA.get(saved.destIata);
    if (!o || !d) throw new Error("Unknown airport in saved flight");
    this.origin = o;
    this.dest = d;
    this.aircraft = AIRCRAFT[saved.aircraftId];
    this.plan = createFlightPlan({
      origin: { lat: o.lat, lon: o.lon, elevFt: o.elev },
      destination: { lat: d.lat, lon: d.lon, elevFt: d.elev },
      perf: this.aircraft,
      departureUtc: saved.departureUtc,
    });
    this.clock = new SimClock(this.plan.totalSec, saved.elapsed, saved.speed);
    if (saved.speed > 0) this.resumeSpeed = saved.speed;
    this.state = sampleFlight(this.plan, this.clock.elapsed);
    this.prev = this.state;
    this.buildMeals();
    this.cabinLevel = this.targetCabinLevel(this.state);
  }

  get flightNo(): string {
    return this.saved.flightNo;
  }

  get side(): Side {
    return this.saved.side;
  }

  get napping(): boolean {
    return !!this.nap;
  }

  private flag(k: string): boolean {
    return !!this.saved.flags[k];
  }

  private setFlag(k: string): boolean {
    if (this.saved.flags[k]) return false;
    this.saved.flags[k] = true;
    return true;
  }

  private buildMeals(): void {
    const p = this.plan;
    const hours = p.totalSec / 3600;
    const cruiseLen = p.at.descent - p.at.cruise;
    if (hours < 1.3) {
      if (cruiseLen > 6 * 60) this.meals.push({ id: "m1", t: p.at.cruise + Math.min(5 * 60, cruiseLen * 0.2), region: this.origin.cc });
      else this.meals.push({ id: "m1", t: p.at.cruise - 6 * 60, region: this.origin.cc });
    } else if (hours < 5.5) {
      this.meals.push({ id: "m1", t: p.at.cruise + Math.min(25 * 60, cruiseLen * 0.2), region: this.origin.cc });
    } else {
      this.meals.push({ id: "m1", t: p.at.cruise + 30 * 60, region: this.origin.cc });
      if (hours > 9) this.meals.push({ id: "m2", t: p.at.cruise + cruiseLen * 0.5, region: "" });
      this.meals.push({ id: "m3", t: p.at.descent - 80 * 60, region: this.dest.cc });
    }
  }

  begin(): void {
    const { cabin, camera, ife, audio, view, controls } = this.deps;
    cabin.setAircraft(this.aircraft.id);
    cabin.setSide(this.saved.side);
    camera.setSide(this.saved.side, true);
    if (cabin.dimmable) cabin.setDim(Math.round(this.saved.shade * 4));
    else cabin.setShade(this.saved.shade, false);
    ife.setContext({ plan: this.plan, origin: this.origin, dest: this.dest, aircraftId: this.aircraft.id, flightNo: this.saved.flightNo });
    audio.setAircraft(this.aircraft.hum);
    controls.setSpeed(this.saved.speed);
    controls.setStrip(`${this.saved.flightNo} · ${this.origin.iata} → ${this.dest.iata}`, "");
    view.setTime(this.state.utc);
    this.applyView(0.016, performance.now(), true);

    const offsetFrom = (hgt: number | undefined, elevFt: number) => {
      if (hgt === undefined) return undefined;
      const off = hgt - elevFt * 0.3048;
      return Math.abs(off) < 140 ? off : undefined;
    };
    void view.preciseGroundHeight(this.origin.lat, this.origin.lon).then((hgt) => {
      this.offsetOrigin = offsetFrom(hgt, this.origin.elev) ?? this.offsetOrigin;
    });
    void view.preciseGroundHeight(this.dest.lat, this.dest.lon).then((hgt) => {
      this.offsetDest = offsetFrom(hgt, this.dest.elev) ?? this.offsetDest;
    });
    if (view.preset.tiles3d !== "never") void view.enableTiles();
  }

  welcome(): void {
    if (this.state.t < this.plan.at.roll && this.setFlag("welcome")) {
      this.deps.audio.chime("double");
      this.say(
        `Good ${partOfDay(this.state.utc, this.origin.tz).replace(/^in the |^at /, "")}, and welcome aboard Red Eye flight ${this.saved.flightNo} to ${this.dest.city}. Once we're airborne, our flight time will be ${formatDuration(this.plan.at.taxiIn - this.plan.at.roll, true)}. Please make yourself comfortable.`,
        "Cabin crew",
      );
    } else if (this.state.t >= this.plan.at.roll) {
      this.deps.notify.toast("plane", `Welcome back to ${this.saved.flightNo}`, `${formatDuration(this.state.timeRemainingSec)} to ${this.dest.city}`, "Flight resumed");
    }
  }

  private say(text: string, from = "Captain"): void {
    if (!store.settings.announcements) return;
    this.deps.notify.announce(text, from);
  }

  setSpeed(s: number): void {
    if (this.nap) return;
    if (s > 0) this.resumeSpeed = s;
    this.clock.setSpeed(s);
    this.saved.speed = s;
    this.deps.controls.setSpeed(s);
  }

  togglePause(): void {
    this.setSpeed(this.clock.target === 0 ? this.resumeSpeed : 0);
  }

  toggleSide(): void {
    this.saved.side = this.saved.side === "L" ? "R" : "L";
    this.deps.camera.setSide(this.saved.side);
    this.deps.cabin.setSide(this.saved.side);
    const letters = this.aircraft.seatLetters;
    const row = this.saved.seat.replace(/[A-Z]+$/, "");
    this.saved.seat = `${row}${this.saved.side === "L" ? letters[0] : letters[1]}`;
    this.deps.notify.toast("swap", `Seat ${this.saved.seat}`, `You hop over to the ${this.saved.side === "L" ? "left" : "right"} window.`, "Changed seats");
  }

  tick(realDt: number, now: number): void {
    if (this.nap) this.tickNap(realDt);
    else if (realDt > 1.0) this.clock.jump(realDt * this.clock.target);
    else this.clock.update(realDt);

    const next = sampleFlight(this.plan, this.clock.elapsed);
    this.processInterval(this.prev, next, !!this.nap);
    this.prev = next;
    this.state = next;

    if (!this.nap && this.clock.target === 1 && this.clock.current > 0.9 && !this.deps.cabin.viewBlocked && realDt < 1) {
      this.saved.realtimeSec += realDt;
      store.data.stats.realtimeSec += realDt;
      if (this.saved.realtimeSec >= 3600) this.unlock("nightowl");
    }

    this.applyView(Math.min(realDt, 0.1), now, false);

    if (!this.nap && now - this.lastLandmarkCheck > 400) {
      this.lastLandmarkCheck = now;
      this.checkLandmarks(now);
    }
    if (now - this.lastStrip > 500) {
      this.lastStrip = now;
      const s = this.state;
      this.deps.controls.setStrip(
        `${this.saved.flightNo} · ${this.origin.iata} → ${this.dest.iata}`,
        s.phase === "arrived" ? `Arrived in ${this.dest.city}` : `${PHASE_LABEL[s.phase]} · ${formatDuration(s.timeRemainingSec)} to ${this.dest.city}`,
      );
      if (this.trayUntil && s.t > this.trayUntil) {
        this.trayUntil = 0;
        this.deps.cabin.hud.querySelector(".tray")?.classList.remove("show");
      }
    }
    if (now - this.lastSave > 5000) {
      this.lastSave = now;
      this.persist();
    }
    if (!this.arrived && this.state.phase === "arrived") this.finish();
  }

  private applyView(dt: number, now: number, instant: boolean): void {
    const { view, camera, cabin, ife, audio } = this.deps;
    const s = this.state;
    view.setTime(s.utc);
    view.setSpeed(this.nap ? 1000 : this.clock.current);

    this.sunElev = sunElevation(s, s.utc);
    this.apparentElev = apparentSunElevation(s, s.utc, s.altFt * 0.3048);
    view.chooseMode(this.sunElev, s.altFt, s.onGround);

    const offset = s.progress < 0.5 ? this.offsetOrigin : this.offsetDest;
    if (s.agl < 3000 && now - this.lastGroundSample > 400) {
      this.lastGroundSample = now;
      const g = view.groundHeight(s.lat, s.lon);
      const modelGround = (s.altFt - s.agl) * 0.3048 + offset;
      const tolerance = s.onGround ? 60 : 400;
      if (g !== undefined && Math.abs(g - modelGround) < tolerance) {
        this.groundH = this.groundH === undefined || instant ? g : this.groundH + (g - this.groundH) * 0.5;
      }
    } else if (s.agl >= 3000) {
      this.groundH = undefined;
    }
    camera.update(dt, s, {
      eyeHeightM: this.aircraft.eyeHeightM,
      groundOffsetM: offset,
      groundHeightM: this.groundH,
      speed: this.nap ? 1000 : this.clock.current,
    });

    const target = this.targetCabinLevel(s);
    this.cabinLevel += (target - this.cabinLevel) * (instant ? 1 : 1 - Math.exp(-dt * 0.5));
    const oat = outsideAirTempC(s.altFt, s.lat);
    const frostTarget = s.altFt > 24000 && oat < -35 ? 1 : 0;
    this.frost += (frostTarget - this.frost) * (instant ? 1 : 1 - Math.exp(-dt * 0.02 * Math.max(1, Math.min(60, this.clock.current))));
    const e = this.apparentElev;
    const dayFactor = smoothstep(-7, 6, e);
    const golden = smoothstep(-5, 0, e) * (1 - smoothstep(4, 14, e));
    const night: [number, number, number] = [14, 20, 42];
    const day: [number, number, number] = [205, 222, 250];
    const gold: [number, number, number] = [255, 168, 104];
    const out = night.map((n, i) => {
      const base = n + (day[i] - n) * dayFactor;
      return base + (gold[i] - base) * golden * 0.85;
    }) as [number, number, number];
    const moodTarget = this.moodColor(s);
    const mk = instant ? 1 : 1 - Math.exp(-dt * 0.35);
    for (let i = 0; i < 3; i++) this.mood[i] += (moodTarget[i] - this.mood[i]) * mk;
    cabin.setLighting({ sunElev: e, outside: out, cabinLevel: this.cabinLevel, reading: this.reading, frost: this.frost, dayFactor, mood: this.mood });

    ife.update(s, now);
    audio.update(s.phase, s.groundSpeedKmh, s.altFt, this.clock.current);
  }

  private moodColor(s: FlightState): [number, number, number] {
    const id = this.aircraft.id;
    const dimmed = this.flag("dimmed") && !this.flag("lightsup");
    const waking = this.flag("lightsup") && (s.phase === "cruise" || s.phase === "descent");
    if (id === "a320") return dimmed ? [255, 196, 140] : [255, 226, 186];
    if (s.phase === "gate" || s.phase === "taxi-out" || s.phase === "arrived" || s.phase === "taxi-in") {
      return id === "b787" ? [214, 152, 255] : [255, 220, 176];
    }
    if (waking) return [255, 178, 112];
    if (dimmed) return id === "b787" ? [70, 92, 230] : [96, 110, 210];
    if (this.apparentElev < -2) return id === "b787" ? [150, 140, 255] : [200, 196, 255];
    return [236, 236, 246];
  }

  private targetCabinLevel(s: FlightState): number {
    const darkOut = this.apparentElev < -2;
    switch (s.phase) {
      case "gate":
      case "arrived":
        return 0.85;
      case "taxi-in":
        return 0.8;
      case "taxi-out":
      case "takeoff":
      case "landing":
      case "approach":
        return darkOut ? 0.22 : 0.6;
      case "climb":
        return this.flag("seatbelt") ? (darkOut ? 0.55 : 0.65) : darkOut ? 0.25 : 0.6;
      case "cruise":
        if (this.flag("dimmed") && !this.flag("lightsup")) return 0.06;
        return darkOut ? 0.55 : 0.6;
      case "descent":
        return this.flag("dimmed") && !this.flag("lightsup") ? 0.06 : 0.6;
    }
    return 0.6;
  }

  private processInterval(a: FlightState, b: FlightState, asleep: boolean): void {
    if (b.t <= a.t) return;
    const span = b.t - a.t;
    const steps = Math.min(600, Math.ceil(span / 60));
    let p = a;
    for (let i = 1; i <= steps; i++) {
      const q = i === steps ? b : sampleFlight(this.plan, a.t + (span * i) / steps);
      this.processStep(p, q, asleep);
      p = q;
    }
  }

  private processStep(a: FlightState, b: FlightState, asleep: boolean): void {
    const airborne = !b.onGround;
    if (airborne && a.lat !== 0 && Math.sign(a.lat) !== Math.sign(b.lat)) {
      this.unlock("equator");
      if (this.setFlag("equator") && !asleep) {
        this.say(`A little note from the flight deck: we've just crossed the equator. Welcome to the ${b.lat < 0 ? "southern" : "northern"} hemisphere.`);
      }
    }
    if (airborne && Math.abs(a.lon - b.lon) > 180) {
      this.unlock("dateline");
      if (this.setFlag("dateline") && !asleep) this.say("We've just crossed the International Date Line. If you're keeping track, the calendar just jumped a day.");
    }
    if (airborne && Math.abs(b.lat) > 66.56 && Math.abs(a.lat) <= 66.56) {
      this.unlock("arctic");
      if (this.setFlag("arctic") && !asleep) this.say(`We're now crossing the ${b.lat > 0 ? "Arctic" : "Antarctic"} Circle. Keep an eye out for ice below.`);
    }
    if (airborne && a.distanceFlownKm < 10000 && b.distanceFlownKm >= 10000) this.unlock("ultra");

    const ea = apparentSunElevation(a, a.utc, a.altFt * 0.3048);
    const eb = apparentSunElevation(b, b.utc, b.altFt * 0.3048);
    if (airborne && b.altFt > 3000) {
      if (ea < 0 && eb >= 0) {
        this.unlock("sunrise");
        if (!asleep) this.sunPrompt("sunrise");
      } else if (ea >= 0 && eb < 0) {
        this.unlock("sunset");
        if (!asleep) this.sunPrompt("sunset");
      }
    }

    if (a.phase !== b.phase) this.onPhase(b.phase, b, asleep);
    if (b.phase === "climb" && b.altFt > 10000 && this.setFlag("seatbelt")) {
      if (!asleep) {
        this.deps.audio.chime("single");
        this.say("The captain has switched off the seatbelt sign. Feel free to move about the cabin, and please keep your belt loosely fastened while seated.", "Cabin crew");
      }
    }
    if (this.plan.totalSec > 2 * 3600 && a.progress < 0.5 && b.progress >= 0.5 && this.setFlag("half") && !asleep) {
      this.say(`We're halfway to ${this.dest.city}. ${formatDuration(b.timeRemainingSec, true)} to go, and the local time there is ${friendlyTime(b.utc, this.dest.tz)}.`);
    }
    if (b.phase === "descent" && b.altFt - this.dest.elev < 10000 && this.setFlag("approach") && !asleep) {
      this.deps.audio.chime("double");
      this.say("Cabin crew, please prepare the cabin for landing.", "Flight deck");
    }

    for (const m of this.meals) {
      if (a.t < m.t && b.t >= m.t && !this.saved.served.includes(m.id)) {
        this.saved.served.push(m.id);
        if (asleep) this.deps.notify.toast("meal", "You slept through a meal", "The crew left a snack box on your tray.", "While you were asleep");
        else this.serveMeal(m, b);
      }
    }

    const hours = this.plan.totalSec / 3600;
    if (hours > 4 && b.phase === "cruise" && this.saved.served.includes("m1") && b.t > (this.meals[0]?.t ?? 0) + 50 * 60 && ea < -2 && this.setFlag("dimmed") && !asleep) {
      this.say("We'll be dimming the cabin lights now so you can get some rest. Your call button is there if you need anything.", "Cabin crew");
    }
    if (this.flag("dimmed") && !this.flag("lightsup") && b.t > this.plan.at.descent - 95 * 60 && this.setFlag("lightsup")) {
      if (!asleep) {
        this.deps.audio.chime("single");
        this.say(eb > -6 ? "Good morning, everyone. We'll be bringing the cabin lights up shortly." : "We'll be bringing the cabin lights up now as we get ready for arrival.", "Cabin crew");
      }
    }
  }

  private onPhase(phase: Phase, s: FlightState, asleep: boolean): void {
    if (asleep) return;
    const audio = this.deps.audio;
    switch (phase) {
      case "taxi-out":
        audio.chime("single");
        this.say("Cabin crew, please arm the doors and cross-check. Prepare for departure.", "Flight deck");
        break;
      case "takeoff":
        this.say("Cabin crew, seats for take-off.", "Flight deck");
        break;
      case "cruise":
        if (this.setFlag("cruise")) {
          audio.chime("double");
          this.say(
            `Good ${partOfDay(s.utc, this.origin.tz).replace(/^in the |^at /, "")} from the flight deck. We've reached our cruising altitude of ${(Math.round(s.altFt / 1000) * 1000).toLocaleString()} feet. Flight time to ${this.dest.city} is ${formatDuration(s.timeRemainingSec, true)}. Sit back, relax, and enjoy the view.`,
          );
        }
        break;
      case "descent":
        if (this.setFlag("descent")) {
          audio.chime("double");
          this.say(`Ladies and gentlemen, we've started our descent into ${this.dest.city}. The local time is ${friendlyTime(s.utc, this.dest.tz)}. We'll have you on the ground in about ${formatDuration(this.plan.at.landing - s.t, true)}.`);
        }
        break;
      case "taxi-in":
        if (this.setFlag("landed")) {
          audio.chime("double");
          this.say(`Welcome to ${this.dest.city}, where the local time is ${friendlyTime(s.utc, this.dest.tz)}. Please stay seated until the seatbelt sign is off. Thank you for flying Red Eye.`, "Cabin crew");
        }
        break;
    }
  }

  private sunPrompt(kind: "sunrise" | "sunset"): void {
    const blocked = this.deps.cabin.openness < 0.3;
    this.deps.notify.prompt({
      id: "sun",
      icon: kind,
      kicker: "Look outside",
      title: kind === "sunrise" ? "The sun is coming up" : "The sun is setting",
      body: blocked ? "Open your shade to catch it." : kind === "sunrise" ? "Watch the horizon turn gold." : "Golden light is spilling across the clouds.",
      timeoutMs: 26000,
      actions: [
        ...(blocked ? [{ label: "Open shade", icon: "window", primary: true, fn: () => this.openWindow() }] : []),
        { label: "Take photo", icon: "camera", primary: !blocked, fn: () => void this.takePhoto(kind === "sunrise" ? "Sunrise" : "Sunset") },
      ],
    });
  }

  openWindow(): void {
    const c = this.deps.cabin;
    if (c.dimmable) c.setDim(0);
    else c.setShade(0);
  }

  private serveMeal(m: MealSlot, s: FlightState): void {
    const long = this.plan.totalSec > 5 * 3600;
    let kind: MealKind = mealKindForHour(solarHour(s.lon, s.utc), long);
    if (m.id === "m2") kind = "snack";
    if (this.plan.totalSec < 1.3 * 3600) kind = "snack";
    const opts = mealOptions(kind, m.region);
    this.deps.audio.chime("single", 0.7);
    this.deps.notify.prompt({
      id: "meal",
      icon: "meal",
      kicker: "The trolley is here",
      title: m.id === "m2" ? "Midnight snacks from the galley" : MEAL_TITLES[kind],
      body: m.id === "m2" ? "A flight attendant whispers by with a basket." : kind === "dinner" ? "Chicken or pasta? Or something else?" : "What can I get for you?",
      timeoutMs: 120000,
      className: "meal-prompt",
      actions: [
        ...opts.map((o) => ({ label: o.name, fn: () => this.eat(o.name, o.desc) })),
        { label: "No thanks", fn: () => this.deps.notify.toast("moon", "No problem", "The crew will let you rest.", "Cabin crew") },
      ],
    });
  }

  private eat(name: string, desc: string): void {
    this.saved.meals.push(name);
    store.data.stats.meals++;
    if (store.data.stats.meals >= 5) this.unlock("foodie");
    this.trayUntil = this.state.t + 40 * 60;
    let tray = this.deps.cabin.hud.querySelector<HTMLElement>(".tray");
    if (!tray) {
      tray = document.createElement("div");
      tray.className = "tray";
      this.deps.cabin.hud.appendChild(tray);
    }
    tray.innerHTML = `<div class="tray-plate"></div><div class="tray-cup"></div><div class="tray-text"><small>On your tray</small><b></b><span></span></div>`;
    tray.querySelector("b")!.textContent = name;
    tray.querySelector("span")!.textContent = desc;
    requestAnimationFrame(() => tray!.classList.add("show"));
    this.deps.notify.toast("meal", `Enjoy your ${name.toLowerCase().replace(/\.\.\./g, "").trim()}`, desc, "Bon appétit");
    store.save();
  }

  private checkLandmarks(now: number): void {
    const s = this.state;
    const active = this.landmarkPrompt;
    if (active) {
      const l = LANDMARKS.find((x) => x.id === active.id)!;
      const d = distanceKm(s, l);
      const range = l.radiusKm + sightRangeKm(s.altFt);
      if (d > range * 1.08 && now - active.shownAt > 9000) {
        this.deps.notify.close(`lm`);
        this.landmarkPrompt = null;
      } else {
        this.updateLandmarkBody(l, s);
      }
    }
    if (s.onGround || s.altFt < 2500) return;
    const range = sightRangeKm(s.altFt);
    for (const l of LANDMARKS) {
      if (this.saved.sighted.includes(l.id) || this.landmarkQueue.includes(l.id)) continue;
      if (l.kind !== "city" && s.altFt < 6000) continue;
      const d = distanceKm(s, l);
      if (d > l.radiusKm + range) continue;
      const lightElev = sunElevation(l, s.utc);
      if (lightElev < -4 && !l.night) continue;
      this.landmarkQueue.push(l.id);
    }
    if (!this.landmarkPrompt && this.landmarkQueue.length) {
      const id = this.landmarkQueue.shift()!;
      const l = LANDMARKS.find((x) => x.id === id)!;
      this.sight(l, now);
    }
  }

  private sideOf(l: Landmark, s: FlightState): "L" | "R" | "below" {
    const d = distanceKm(s, l);
    if (d < Math.max(8, l.radiusKm * 0.75)) return "below";
    const rel = angleDiff(s.headingDeg, initialBearing(s, l));
    return rel < 0 ? "L" : "R";
  }

  private landmarkText(l: Landmark, s: FlightState): string {
    const side = this.sideOf(l, s);
    const d = distanceKm(s, l);
    const dark = sunElevation(l, s.utc) < -4;
    const where =
      side === "below"
        ? "right below you, on both sides"
        : `${Math.round(Math.max(0, d - l.radiusKm * 0.6))} km off the ${side === "L" ? "left" : "right"} side`;
    return `${l.blurb}${dark ? " Glittering in the dark." : ""} It's ${where}.`;
  }

  private updateLandmarkBody(l: Landmark, s: FlightState): void {
    const h = this.deps.notify;
    if (!h.isOpen("lm")) return;
    const el = document.querySelector(".prompt.lm-prompt p");
    if (el) {
      const t = this.landmarkText(l, s);
      if (el.textContent !== t) el.textContent = t;
    }
  }

  private sight(l: Landmark, now: number): void {
    const s = this.state;
    this.saved.sighted.push(l.id);
    const stats = store.data.stats;
    if (!stats.sighted.includes(l.id)) {
      stats.sighted.push(l.id);
      if (stats.sighted.length >= 25) this.unlock("sightseer");
    }
    const side = this.sideOf(l, s);
    const wrongSide = side !== "below" && side !== this.saved.side;
    const blocked = this.deps.cabin.openness < 0.3;
    this.landmarkPrompt = { id: l.id, shownAt: now };
    this.deps.audio.chime("single", 0.45);
    this.deps.notify.prompt({
      id: "lm",
      icon: "eye",
      kicker: "Look outside!",
      title: l.name,
      body: this.landmarkText(l, s),
      className: "lm-prompt",
      actions: [
        ...(blocked ? [{ label: "Open shade", icon: "window", primary: true, keepOpen: true, fn: () => this.openWindow() }] : []),
        ...(wrongSide ? [{ label: `Look ${side === "L" ? "left" : "right"}`, icon: "swap", keepOpen: true, fn: () => this.toggleSide() }] : []),
        { label: "Take photo", icon: "camera", primary: !blocked && !wrongSide, keepOpen: true, fn: () => void this.takePhoto(l.name, l.id) },
      ],
    });
  }

  async takePhoto(title?: string, landmarkId?: string): Promise<void> {
    const { view, cabin, notify, audio } = this.deps;
    if (cabin.viewBlocked) {
      notify.toast("window", "The shade is down", "Slide it up to take a photo.", "Camera");
      return;
    }
    const wasVisible = view.visible;
    view.visible = true;
    const src = await view.capture();
    view.visible = wasVisible;
    const flash = document.createElement("div");
    flash.className = "photo-flash";
    cabin.aperture.appendChild(flash);
    setTimeout(() => flash.remove(), 700);
    audio.chime("single", 0.25);

    const tw = 300;
    const th = Math.round((tw * src.height) / Math.max(1, src.width));
    const c = document.createElement("canvas");
    c.width = tw;
    c.height = Math.min(th, 440);
    const ctx = c.getContext("2d")!;
    const sy = th > 440 ? ((th - 440) / th) * src.height * 0.5 : 0;
    ctx.drawImage(src, 0, sy, src.width, src.height - sy * 2, 0, 0, c.width, c.height);
    const dimAmt = cabin.dimmable ? 1 - cabin.openness : 0;
    if (dimAmt > 0) {
      ctx.fillStyle = `rgba(16, 40, 90, ${dimAmt * 0.85})`;
      ctx.fillRect(0, 0, c.width, c.height);
    }
    const g = ctx.createRadialGradient(c.width / 2, c.height / 2, c.width * 0.35, c.width / 2, c.height / 2, c.width * 0.85);
    g.addColorStop(0, "rgba(0,0,0,0)");
    g.addColorStop(1, "rgba(0,0,0,0.35)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, c.width, c.height);
    let img = "";
    try {
      img = c.toDataURL("image/jpeg", 0.72);
    } catch {
      notify.toast("camera", "Couldn't save that photo", "The browser blocked reading the view.", "Camera");
      return;
    }
    const s = this.state;
    const place = describePlace(s.lat, s.lon);
    const ok = store.addPhoto({
      id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
      title: title ?? place,
      subtitle: title ? place : `${Math.round(s.altFt).toLocaleString()} ft`,
      takenAt: Date.now(),
      route: `${this.origin.iata} → ${this.dest.iata}`,
      img,
      landmarkId,
    });
    this.saved.photos++;
    store.data.stats.photos++;
    if (store.data.stats.photos >= 10) this.unlock("photographer");
    store.save();
    notify.toast("camera", title ?? place, ok ? "Saved to your journal." : "Journal is full, oldest photos were removed.", "Photo taken");
  }

  offerNap(): void {
    const s = this.state;
    if (s.phase === "arrived") return;
    const p = this.plan;
    const opts: { label: string; to: number }[] = [];
    const add = (label: string, to: number) => {
      if (to > s.t + 10 * 60 && to < p.totalSec - 60) opts.push({ label, to });
    };
    add("45 minutes", s.t + 45 * 60);
    add("2 hours", s.t + 2 * 3600);
    const nextMeal = this.meals.find((m) => !this.saved.served.includes(m.id) && m.t > s.t + 20 * 60);
    if (nextMeal) add("Until the next meal", nextMeal.t - 3 * 60);
    add("Wake me for landing", Math.max(s.t, p.at.descent - 8 * 60));
    if (!opts.length) {
      this.deps.notify.toast("moon", "Not long now", "We're almost there, too close for a nap.", "Nap");
      return;
    }
    this.deps.notify.prompt({
      id: "nap",
      icon: "moon",
      kicker: "Nap",
      title: "Close your eyes for a while?",
      body: "Pull up the blanket. Time will slip by.",
      timeoutMs: 30000,
      actions: opts.slice(0, 4).map((o, i) => ({ label: o.label, primary: i === opts.length - 1, fn: () => this.startNap(o.to) })),
    });
  }

  startNap(to: number): void {
    if (this.nap) return;
    const { napLayer, audio, notify } = this.deps;
    notify.closeAll();
    const from = this.state.t;
    this.nap = { from, to, rate: (to - from) / 7, phase: "falling", timer: 0 };
    napLayer.classList.add("show");
    audio.setMuffle(0.85);
    store.data.stats.naps++;
    this.unlock("nap");
    this.updateNapText();
  }

  wake(): void {
    if (!this.nap || this.nap.phase === "waking") return;
    this.nap.phase = "waking";
    this.nap.timer = 0;
  }

  private updateNapText(): void {
    const n = this.nap;
    if (!n) return;
    const el = this.deps.napLayer.querySelector(".nap-time");
    if (el) el.textContent = `${formatClock(this.state.utc, this.dest.tz, store.settings.hour12)} in ${this.dest.city}`;
  }

  private tickNap(dt: number): void {
    const n = this.nap!;
    n.timer += dt;
    const { view, napLayer, audio } = this.deps;
    if (n.phase === "falling") {
      if (n.timer > 2.2) {
        n.phase = "asleep";
        n.timer = 0;
        view.visible = false;
      }
      this.clock.update(dt);
    } else if (n.phase === "asleep") {
      const left = n.to - this.clock.elapsed;
      this.clock.jump(Math.min(left, n.rate * dt));
      this.updateNapText();
      if (left <= 1) {
        n.phase = "waking";
        n.timer = 0;
      }
    } else {
      view.visible = !this.deps.cabin.viewBlocked;
      if (n.timer > 1.6 && napLayer.classList.contains("show")) {
        napLayer.classList.remove("show");
        audio.setMuffle(0);
      }
      if (n.timer > 3.6) {
        this.nap = null;
        const s = this.state;
        this.deps.notify.toast("sunrise", "You wake up", `${describePlace(s.lat, s.lon)} · ${formatDuration(s.timeRemainingSec)} to ${this.dest.city}`, "Good nap");
      }
    }
  }

  unlock(id: string): boolean {
    if (!store.unlock(id)) return false;
    this.saved.unlocked.push(id);
    const def = ACHIEVEMENT_BY_ID[id];
    if (def) {
      this.deps.notify.toast(def.icon, def.title, def.desc);
      this.deps.audio.chime("triple", 0.5);
    }
    return true;
  }

  persist(): void {
    if (this.arrived) return;
    this.saved.elapsed = this.clock.elapsed;
    this.saved.speed = this.clock.target;
    this.saved.shade = this.deps.cabin.dimmable ? this.deps.cabin.dim / 4 : this.deps.cabin.shade;
    this.saved.savedAt = Date.now();
    store.data.current = this.saved;
    store.save();
  }

  private finish(): void {
    this.arrived = true;
    this.deps.notify.closePrompts();
    const d = store.data;
    const s = this.state;
    const stamp: Stamp = {
      id: `${Date.now().toString(36)}`,
      iata: this.dest.iata,
      city: this.dest.city,
      country: this.dest.country,
      cc: this.dest.cc,
      continent: this.dest.continent,
      from: this.origin.iata,
      fromCity: this.origin.city,
      date: s.utc,
      tz: this.dest.tz,
      aircraft: this.aircraft.id,
      distanceKm: this.plan.distanceKm,
      durationSec: this.plan.totalSec,
      flightNo: this.saved.flightNo,
      ink: Math.floor(Math.random() * 5),
      rot: Math.round((Math.random() * 2 - 1) * 14),
      shape: Math.floor(Math.random() * 4),
    };
    d.stamps.push(stamp);
    d.stats.flights++;
    d.stats.km += this.plan.distanceKm;
    d.stats.sec += this.plan.at.taxiIn - this.plan.at.climb;
    for (const code of [this.origin.iata, this.dest.iata]) if (!d.stats.visited.includes(code)) d.stats.visited.push(code);
    if (!d.stats.aircraft.includes(this.aircraft.id)) d.stats.aircraft.push(this.aircraft.id);
    d.current = null;
    d.lastOrigin = this.dest.iata;
    store.save();

    this.unlock("first-flight");
    if (d.stats.flights >= 10) this.unlock("frequent");
    if (this.plan.distanceKm >= 10000) this.unlock("ultra");
    if (d.stats.aircraft.length >= 3) this.unlock("fleet");
    const continents = new Set(d.stats.visited.map((c) => AIRPORT_BY_IATA.get(c)?.continent).filter(Boolean));
    if (["NA", "SA", "EU", "AF", "AS", "OC"].every((c) => continents.has(c))) this.unlock("continents");
    const depH = wallTimeIn(this.origin.tz, this.plan.departureUtc).hour;
    const arrH = wallTimeIn(this.dest.tz, s.utc).hour;
    if ((depH >= 21 || depH < 2) && arrH >= 5 && arrH < 11) this.unlock("redeye");

    const local = formatClock(s.utc, this.dest.tz, store.settings.hour12);
    const day = new Intl.DateTimeFormat("en-GB", { timeZone: this.dest.tz, weekday: "long", day: "numeric", month: "long" }).format(new Date(s.utc));
    setTimeout(
      () =>
        this.deps.onArrive({
          stamp,
          distanceKm: this.plan.distanceKm,
          durationSec: this.plan.totalSec,
          photos: this.saved.photos,
          sighted: this.saved.sighted.length,
          meals: this.saved.meals.length,
          unlocked: this.saved.unlocked.slice(),
          localTime: local,
          localDay: day,
        }),
      1800,
    );
  }

  toggleReading(): boolean {
    this.reading = !this.reading;
    return this.reading;
  }
}
