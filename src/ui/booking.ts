import { AIRPORT_BY_IATA, randomRoute, type Airport } from "../data/airports";
import { AIRCRAFT, AIRCRAFT_LIST, type AircraftId } from "../data/aircraft";
import { LANDMARKS, LANDMARK_BY_ID } from "../data/landmarks";
import { KM_PER_MILE } from "../sim/geo";
import { createFlightPlan, type FlightPlan } from "../sim/profile";
import { forecastFlight, type Forecast } from "../sim/forecast";
import { sunElevation } from "../sim/sun";
import { waterName } from "../sim/regions";
import { dayDelta, formatClock, formatDay, formatDuration, fromLocalInputValue, toLocalInputValue, tzAbbrev, wallTimeIn, zonedToUtc } from "../sim/time";
import { store, type Side } from "../state/store";
import { AirportPicker } from "./airportPicker";
import { GlobePreview } from "./globePreview";
import { countryAt, isLand } from "./mapdata";
import { h, clear } from "./dom";
import { icon, iconSvg } from "./icons";

export interface BookingResult {
  origin: Airport;
  dest: Airport;
  aircraftId: AircraftId;
  departureUtc: number;
  side: Side;
}

export interface NavHandlers {
  passport: () => void;
  journal: () => void;
  achievements: () => void;
  settings: () => void;
}

const SILHOUETTES: Record<AircraftId, string> = {
  a320: `<svg viewBox="0 0 120 60" class="silhouette"><path d="M60 4c2.6 0 3.6 3 3.6 7v14l26 12v4l-26-6v12l7 5v3l-10.6-2.4L60 56l-.6-3.4L48.8 55v-3l7-5V35l-26 6v-4l26-12V11c0-4 1.4-7 4-7z"/><rect x="40" y="31" width="5" height="9" rx="2.5"/><rect x="75" y="31" width="5" height="9" rx="2.5"/></svg>`,
  b787: `<svg viewBox="0 0 120 60" class="silhouette"><path d="M60 2c3 0 4 3.4 4 8v15l34 13.5v4.5l-34-6.5v13l8 5.5v3l-11.3-2.4L60 58l-.7-3.9L48 56.5v-3l8-5.5v-13L22 42v-4.5L56 25V10c0-4.6 1-8 4-8z"/><rect x="36" y="31" width="6" height="11" rx="3"/><rect x="78" y="31" width="6" height="11" rx="3"/></svg>`,
  a380: `<svg viewBox="0 0 120 60" class="silhouette"><path d="M60 2c3.4 0 4.6 3.6 4.6 8.6V24l40 15v5l-40-7v12l9 5.6v3.2l-12.6-2.6L60 58.4l-1-3.6L46.4 57.4v-3.2l9-5.6V37l-40 7v-5l40-15V10.6c0-5 1.2-8.6 4.6-8.6z"/><rect x="27" y="33.5" width="5" height="10" rx="2.5"/><rect x="40" y="30" width="5" height="10" rx="2.5"/><rect x="75" y="30" width="5" height="10" rx="2.5"/><rect x="88" y="33.5" width="5" height="10" rx="2.5"/></svg>`,
};

function placeName(lat: number, lon: number): string {
  return isLand(lat, lon) ? countryAt(lat, lon) ?? "land" : waterName(lat, lon);
}

export class BookingScreen {
  readonly el: HTMLElement;
  private from: AirportPicker;
  private to: AirportPicker;
  private globe = new GlobePreview();
  private depInput: HTMLInputElement;
  private depLabel: HTMLElement;
  private stats: HTMLElement;
  private notes: HTMLElement;
  private boardBtn: HTMLButtonElement;
  private resumeSlot: HTMLElement;
  private aircraftId: AircraftId;
  private side: Side = "L";
  private departureUtc = Date.now();
  private depTouched = false;
  private forecastTimer = 0;
  private plan: FlightPlan | null = null;

  constructor(
    private onBoard: (r: BookingResult) => void,
    private onResume: () => void,
    private onDiscard: () => void,
    nav: NavHandlers,
  ) {
    const d = store.data;
    this.aircraftId = d.lastAircraft ?? "b787";

    this.from = new AirportPicker("From", (a) => this.onOrigin(a));
    this.to = new AirportPicker("To", () => this.refresh());

    this.depInput = h("input", { type: "datetime-local", class: "dep-input", "aria-label": "Departure time" });
    this.depInput.addEventListener("change", () => {
      const o = this.from.value;
      if (!o) return;
      const utc = fromLocalInputValue(o.tz, this.depInput.value);
      if (utc !== null) {
        this.departureUtc = utc;
        this.depTouched = true;
        this.refresh();
      }
    });
    this.depLabel = h("div", { class: "field-label" });

    const chips = h(
      "div",
      { class: "chips" },
      this.chip("Now", () => this.setDeparture(Date.now(), false)),
      this.chip("Tonight 23:30", () => this.setLocal(23, 30, true)),
      this.chip("Tomorrow 07:15", () => this.setLocal(7, 15, false, 1)),
      this.chip("Golden hour", () => this.goldenHour()),
    );

    const aircraftCards = h(
      "div",
      { class: "aircraft-cards", role: "radiogroup" },
      AIRCRAFT_LIST.map((ac) =>
        h(
          "button",
          {
            class: `ac-card${ac.id === this.aircraftId ? " selected" : ""}`,
            type: "button",
            role: "radio",
            dataset: { id: ac.id },
            onclick: (e: Event) => {
              this.aircraftId = ac.id;
              aircraftCards.querySelectorAll(".ac-card").forEach((c) => c.classList.toggle("selected", c === e.currentTarget));
              this.refresh();
            },
          },
          h("span", { class: "ac-art", html: SILHOUETTES[ac.id] }),
          h("span", { class: "ac-name" }, ac.short),
          h("span", { class: "ac-spec" }, `${ac.cruiseKmh} km/h · FL${Math.round(ac.cruiseAltFt / 100)}`),
          h("span", { class: "ac-blurb" }, ac.blurb),
        ),
      ),
    );

    const seatToggle = h(
      "div",
      { class: "seg seat-seg", role: "radiogroup" },
      (["L", "R"] as Side[]).map((s) =>
        h(
          "button",
          {
            type: "button",
            class: s === this.side ? "on" : "",
            onclick: (e: Event) => {
              this.side = s;
              seatToggle.querySelectorAll("button").forEach((b) => b.classList.toggle("on", b === e.currentTarget));
            },
          },
          h("span", { html: iconSvg("window", 16) }),
          s === "L" ? "Left window" : "Right window",
        ),
      ),
    );

    this.stats = h("div", { class: "route-stats" });
    this.notes = h("ul", { class: "route-notes" });
    this.boardBtn = h(
      "button",
      { class: "btn primary board-btn", type: "button", onclick: () => this.board() },
      h("span", null, "Board flight"),
      icon("right", 18),
    );
    this.resumeSlot = h("div", { class: "resume-slot" });

    const swapBtn = h(
      "button",
      {
        class: "icon-btn swap-btn",
        type: "button",
        title: "Swap airports",
        "aria-label": "Swap airports",
        onclick: () => {
          const a = this.from.value;
          const b = this.to.value;
          this.from.set(b);
          this.to.set(a);
          if (b) this.onOrigin(b);
          else this.refresh();
        },
      },
      icon("swap", 18),
    );

    const navBtn = (label: string, ic: string, fn: () => void) =>
      h("button", { class: "nav-btn", type: "button", onclick: fn, title: label }, icon(ic, 18), h("span", null, label));

    this.el = h(
      "section",
      { class: "screen booking" },
      h("div", { class: "night-sky" }, h("div", { class: "far-plane" })),
      h(
        "header",
        { class: "topbar" },
        h("div", { class: "logo" }, h("span", { class: "beacon" }), "Red Eye"),
        h(
          "nav",
          { class: "topnav" },
          navBtn("Passport", "passport", nav.passport),
          navBtn("Journal", "journal", nav.journal),
          navBtn("Achievements", "trophy", nav.achievements),
          navBtn("Settings", "settings", nav.settings),
        ),
      ),
      h(
        "main",
        { class: "booking-wrap" },
        this.resumeSlot,
        h(
          "div",
          { class: "booking-card" },
          h(
            "div",
            { class: "bk-form" },
            h("h1", null, "Where to tonight?"),
            h("p", { class: "lede" }, "Pick two airports, settle into a window seat, and watch the real Earth drift by below."),
            h("div", { class: "route-pickers" }, this.from.el, swapBtn, this.to.el),
            h("div", { class: "field" }, this.depLabel, this.depInput, chips),
            h("div", { class: "field" }, h("div", { class: "field-label" }, "Aircraft"), aircraftCards),
            h("div", { class: "field" }, h("div", { class: "field-label" }, "Seat"), seatToggle),
          ),
          h(
            "div",
            { class: "bk-preview" },
            h("div", { class: "globe-wrap" }, this.globe.canvas),
            this.stats,
            this.notes,
            h(
              "div",
              { class: "bk-actions" },
              h(
                "button",
                { class: "btn ghost", type: "button", onclick: () => this.surprise() },
                icon("shuffle", 18),
                h("span", null, "Surprise me"),
              ),
              this.boardBtn,
            ),
          ),
        ),
      ),
    );

    const o = d.lastOrigin ? AIRPORT_BY_IATA.get(d.lastOrigin) : AIRPORT_BY_IATA.get("JFK");
    const t = d.lastDest ? AIRPORT_BY_IATA.get(d.lastDest) : AIRPORT_BY_IATA.get("NRT");
    this.from.set(o ?? null);
    this.to.set(t ?? null);
    this.setDeparture(Date.now(), false);
    this.renderResume();
  }

  private chip(label: string, fn: () => void): HTMLButtonElement {
    return h("button", { class: "chip", type: "button", onclick: fn }, label);
  }

  show(): void {
    this.el.classList.add("active");
    if (!this.depTouched) this.setDeparture(Date.now(), false);
    this.renderResume();
    this.globe.start();
  }

  hide(): void {
    this.el.classList.remove("active");
    this.globe.stop();
  }

  prefillFrom(iata: string): void {
    const a = AIRPORT_BY_IATA.get(iata);
    if (!a) return;
    this.from.set(a);
    this.to.set(null);
    this.onOrigin(a);
  }

  renderResume(): void {
    clear(this.resumeSlot);
    const cur = store.data.current;
    if (!cur) return;
    const o = AIRPORT_BY_IATA.get(cur.originIata);
    const dd = AIRPORT_BY_IATA.get(cur.destIata);
    if (!o || !dd) return;
    const ac = AIRCRAFT[cur.aircraftId];
    let remaining = "";
    try {
      const plan = createFlightPlan({
        origin: { lat: o.lat, lon: o.lon, elevFt: o.elev },
        destination: { lat: dd.lat, lon: dd.lon, elevFt: dd.elev },
        perf: ac,
        departureUtc: cur.departureUtc,
      });
      remaining = `${formatDuration(plan.totalSec - cur.elapsed)} to go`;
    } catch {
      remaining = "";
    }
    this.resumeSlot.append(
      h(
        "div",
        { class: "resume-banner" },
        h("div", { class: "resume-icon", html: iconSvg("plane", 22) }),
        h(
          "div",
          { class: "resume-text" },
          h("b", null, `Your flight ${o.iata} → ${dd.iata} is waiting`),
          h("small", null, `${cur.flightNo} · ${ac.short} · seat ${cur.seat}${remaining ? " · " + remaining : ""}`),
        ),
        h("button", { class: "btn ghost small", type: "button", onclick: () => this.onDiscard() }, "Discard"),
        h("button", { class: "btn primary small", type: "button", onclick: () => this.onResume() }, "Resume"),
      ),
    );
  }

  private onOrigin(_a: Airport): void {
    if (!this.depTouched) this.departureUtc = Date.now();
    this.refresh();
  }

  private setDeparture(utc: number, touched: boolean): void {
    this.departureUtc = utc;
    this.depTouched = touched;
    this.refresh();
  }

  private setLocal(hh: number, mm: number, rollIfPast: boolean, addDays = 0): void {
    const o = this.from.value;
    if (!o) return;
    const now = Date.now();
    const w = wallTimeIn(o.tz, now);
    let utc = zonedToUtc(o.tz, w.year, w.month, w.day + addDays, hh, mm);
    if (rollIfPast && utc < now - 15 * 60000) utc = zonedToUtc(o.tz, w.year, w.month, w.day + 1, hh, mm);
    this.setDeparture(utc, true);
  }

  private goldenHour(): void {
    const o = this.from.value;
    if (!o) return;
    const now = Date.now();
    let prev = sunElevation(o, now);
    for (let t = now + 5 * 60000; t < now + 36 * 3600000; t += 5 * 60000) {
      const e = sunElevation(o, t);
      if (prev > 5 && e <= 5) {
        this.setDeparture(t, true);
        return;
      }
      prev = e;
    }
    this.setDeparture(now, true);
  }

  private surprise(): void {
    const [a, b] = randomRoute(Math.random() < 0.4 ? this.from.value?.iata : undefined);
    this.from.set(a);
    this.to.set(b);
    const ids: AircraftId[] = ["a320", "b787", "a380"];
    const dist = Math.hypot(a.lat - b.lat, a.lon - b.lon);
    this.aircraftId = dist < 40 ? "a320" : ids[1 + Math.floor(Math.random() * 2)];
    this.el.querySelectorAll<HTMLElement>(".ac-card").forEach((c) => c.classList.toggle("selected", c.dataset.id === this.aircraftId));
    this.setLocal(22 + Math.floor(Math.random() * 2), [0, 15, 30, 45][Math.floor(Math.random() * 4)], true);
  }

  private refresh(): void {
    const o = this.from.value;
    const d = this.to.value;
    const ac = AIRCRAFT[this.aircraftId];
    if (o) {
      this.depInput.value = toLocalInputValue(o.tz, this.departureUtc);
      this.depLabel.textContent = `Departure · local time in ${o.city} (${tzAbbrev(this.departureUtc, o.tz)})`;
    } else {
      this.depLabel.textContent = "Departure";
    }
    this.globe.setRoute(o, d, this.departureUtc);
    clear(this.stats);
    clear(this.notes);
    this.plan = null;

    const valid = !!(o && d && o.iata !== d.iata);
    this.boardBtn.disabled = !valid;
    if (!o || !d) {
      this.stats.append(h("div", { class: "stat-empty" }, "Choose where you're flying from and to."));
      return;
    }
    if (o.iata === d.iata) {
      this.stats.append(h("div", { class: "stat-empty" }, "Pick two different airports."));
      return;
    }

    const plan = createFlightPlan({
      origin: { lat: o.lat, lon: o.lon, elevFt: o.elev },
      destination: { lat: d.lat, lon: d.lon, elevFt: d.elev },
      perf: ac,
      departureUtc: this.departureUtc,
    });
    this.plan = plan;
    const km = plan.distanceKm;
    const arr = this.departureUtc + plan.totalSec * 1000;
    const dd = dayDelta(this.departureUtc, o.tz, arr, d.tz);
    const metric = store.settings.units === "metric";
    const hour12 = store.settings.hour12;
    const stat = (label: string, big: string, small: string) =>
      h("div", { class: "stat" }, h("span", null, label), h("b", null, big), h("small", null, small));
    this.stats.append(
      stat(
        "Distance",
        metric ? `${Math.round(km).toLocaleString()} km` : `${Math.round(km / KM_PER_MILE).toLocaleString()} mi`,
        metric ? `${Math.round(km / KM_PER_MILE).toLocaleString()} mi` : `${Math.round(km).toLocaleString()} km`,
      ),
      stat("Flight time", formatDuration(plan.totalSec), `at ${ac.cruiseKmh} km/h`),
      stat(
        "Arrives",
        formatClock(arr, d.tz, hour12),
        `${formatDay(arr, d.tz)}${dd > 0 ? ` (+${dd})` : dd < 0 ? ` (${dd})` : ""} · ${d.city}`,
      ),
    );

    window.clearTimeout(this.forecastTimer);
    this.forecastTimer = window.setTimeout(() => this.renderNotes(plan), 60);
  }

  private renderNotes(plan: FlightPlan): void {
    if (plan !== this.plan) return;
    const ac = AIRCRAFT[this.aircraftId];
    const f: Forecast = forecastFlight(plan, LANDMARKS, plan.totalSec > 8 * 3600 ? 180 : 90);
    const items: [string, string][] = [];
    const into = (t: number) => formatDuration(t - plan.at.climb, true);
    if (f.sunrise) items.push(["sunrise", `Sunrise ${into(f.sunrise.t)} after takeoff, over ${placeName(f.sunrise.lat, f.sunrise.lon)}`]);
    if (f.sunset) items.push(["sunset", `Sunset ${into(f.sunset.t)} after takeoff, over ${placeName(f.sunset.lat, f.sunset.lon)}`]);
    if (f.darkFraction > 0.75) items.push(["moon", "A proper red-eye: dark outside most of the way"]);
    else if (f.darkFraction < 0.1 && !f.sunset) items.push(["sun", "Daylight most of the way"]);
    if (f.arctic) items.push(["snow", `Polar route, up to ${Math.round(f.maxLat)}° latitude`]);
    if (f.dateline) items.push(["clock", "Crosses the International Date Line"]);
    if (f.equator) items.push(["equator", "Crosses the equator"]);
    if (f.landmarks.length) {
      const names = f.landmarks.slice(0, 3).map((id) => LANDMARK_BY_ID[id].name);
      const more = f.landmarks.length - names.length;
      items.push(["eye", `Look out for ${names.join(", ")}${more > 0 ? ` and ${more} more` : ""}`]);
    }
    if (plan.distanceKm > ac.rangeKm) items.push(["info", `A real ${ac.short} couldn't fly this nonstop. Tonight, it can.`]);
    clear(this.notes);
    for (const [ic, text] of items.slice(0, 6)) {
      this.notes.append(h("li", null, h("span", { class: "note-ico", html: iconSvg(ic, 16) }), h("span", null, text)));
    }
  }

  private board(): void {
    const o = this.from.value;
    const d = this.to.value;
    if (!o || !d || o.iata === d.iata) return;
    store.data.lastOrigin = o.iata;
    store.data.lastDest = d.iata;
    store.data.lastAircraft = this.aircraftId;
    store.save();
    this.onBoard({ origin: o, dest: d, aircraftId: this.aircraftId, departureUtc: this.departureUtc, side: this.side });
  }
}
