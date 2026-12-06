import { geoAzimuthalEquidistant, geoEquirectangular, geoOrthographic, geoPath, geoDistance, type GeoProjection } from "d3-geo";
import { AIRPORTS, isMajor, type Airport } from "../data/airports";
import { AIRCRAFT, type AircraftId } from "../data/aircraft";
import { compassPoint, destinationPoint, slerp, FT_PER_M, KM_PER_MILE, KM_PER_NM } from "../sim/geo";
import { altitudeAt, PHASE_LABEL, type FlightPlan, type FlightState } from "../sim/profile";
import { outsideAirTempC, cToF } from "../sim/atmosphere";
import { formatClock, formatDay, formatDuration } from "../sim/time";
import { store } from "../state/store";
import { BORDERS_110, LAND_110, getLand50 } from "./mapdata";
import {
  drawDot,
  drawFlatOcean,
  drawGraticule,
  drawLabel,
  drawLand,
  drawNight,
  drawPlane,
  drawRoute,
  drawSphere,
  fitCanvas,
  IFE_STYLE,
} from "./mapRender";
import { h, setText } from "./dom";
import { iconSvg } from "./icons";

type View = "map" | "info" | "route";

interface ZoomLevel {
  name: string;
  kind: "world" | "route" | "globe" | "local";
  spanKm: number;
}

const ZOOMS: ZoomLevel[] = [
  { name: "World", kind: "world", spanKm: 0 },
  { name: "Route", kind: "route", spanKm: 0 },
  { name: "Region", kind: "globe", spanKm: 4200 },
  { name: "Nearby", kind: "local", spanKm: 1300 },
  { name: "Close", kind: "local", spanKm: 450 },
];

const CYCLE: [View, number?][] = [["map", 2], ["info"], ["map", 1], ["route"], ["map", 3], ["info"], ["map", 0]];

export interface IfeContext {
  plan: FlightPlan;
  origin: Airport;
  dest: Airport;
  aircraftId: AircraftId;
  flightNo: string;
}

export class Ife {
  readonly el: HTMLElement;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private profileCanvas: HTMLCanvasElement;
  private views: Record<View, HTMLElement>;
  private tabs: Record<View, HTMLButtonElement>;
  private zoomLabel: HTMLElement;
  private info: Record<string, HTMLElement> = {};
  private routeEls: Record<string, HTMLElement> = {};
  private view: View = "map";
  private zoom = 2;
  private cycleIndex = 0;
  private cycleTimer = 0;
  private manualUntil = 0;
  private lastMapDraw = 0;
  private lastText = 0;
  private ctxData: IfeContext | null = null;
  private state: FlightState | null = null;
  private labelPool: Airport[] = [];
  private visible = true;
  private expanded = false;
  fps = 5;

  constructor() {
    this.canvas = h("canvas", { class: "ife-map" });
    this.ctx = this.canvas.getContext("2d")!;
    this.profileCanvas = h("canvas", { class: "ife-profile" });
    this.zoomLabel = h("span", { class: "ife-zoom-label" }, "Region");

    const infoCell = (key: string, label: string) => {
      const v = h("b", null, "--");
      const s = h("small", null, "");
      this.info[key] = v;
      this.info[`${key}_s`] = s;
      return h("div", { class: "ife-cell" }, h("span", null, label), v, s);
    };

    const mapView = h(
      "div",
      { class: "ife-view ife-view-map" },
      this.canvas,
      h(
        "div",
        { class: "ife-map-ctl" },
        h("button", { type: "button", "aria-label": "Zoom out", onclick: () => this.setZoom(this.zoom - 1, true) }, h("span", { html: iconSvg("minus", 16) })),
        this.zoomLabel,
        h("button", { type: "button", "aria-label": "Zoom in", onclick: () => this.setZoom(this.zoom + 1, true) }, h("span", { html: iconSvg("plus", 16) })),
      ),
      h("div", { class: "ife-map-strip" }, (this.routeEls.mapStrip = h("span", null, ""))),
    );

    const infoView = h(
      "div",
      { class: "ife-view ife-view-info" },
      h(
        "div",
        { class: "ife-grid" },
        infoCell("alt", "Altitude"),
        infoCell("gs", "Ground speed"),
        infoCell("oat", "Outside temp"),
        infoCell("ttd", "Time to destination"),
        infoCell("flown", "Distance flown"),
        infoCell("rem", "Distance remaining"),
        infoCell("lto", "Time at origin"),
        infoCell("ltd", "Time at destination"),
        infoCell("eta", "Estimated arrival"),
        infoCell("hdg", "Heading"),
      ),
    );

    const routeView = h(
      "div",
      { class: "ife-view ife-view-route" },
      h(
        "div",
        { class: "rt-ends" },
        h("div", { class: "rt-end" }, (this.routeEls.oCode = h("b")), (this.routeEls.oCity = h("span")), (this.routeEls.oTime = h("small"))),
        h(
          "div",
          { class: "rt-mid" },
          (this.routeEls.phase = h("div", { class: "rt-phase" })),
          h("div", { class: "rt-bar" }, (this.routeEls.fill = h("div", { class: "rt-fill" })), (this.routeEls.plane = h("div", { class: "rt-plane", html: iconSvg("plane", 18) }))),
          (this.routeEls.times = h("div", { class: "rt-times" })),
        ),
        h("div", { class: "rt-end right" }, (this.routeEls.dCode = h("b")), (this.routeEls.dCity = h("span")), (this.routeEls.dTime = h("small"))),
      ),
      h("div", { class: "rt-profile-wrap" }, h("span", { class: "rt-profile-label" }, "Altitude profile"), this.profileCanvas),
      (this.routeEls.facts = h("div", { class: "rt-facts" })),
    );

    this.views = { map: mapView, info: infoView, route: routeView };
    const tab = (v: View, label: string, ic: string) =>
      h("button", { type: "button", class: "ife-tab", onclick: () => this.setView(v, true) }, h("span", { html: iconSvg(ic, 16) }), label);
    this.tabs = { map: tab("map", "Map", "map"), info: tab("info", "Flight info", "info"), route: tab("route", "Route", "route") };

    this.el = h(
      "aside",
      { class: "ife" },
      h(
        "div",
        { class: "ife-bezel" },
        h(
          "div",
          { class: "ife-screen" },
          h("div", { class: "ife-top" }, h("span", { class: "ife-brand" }, h("i", { class: "beacon small" }), "RED EYE ", h("em", null, "inflight")), (this.routeEls.top = h("span", { class: "ife-top-right" }))),
          h("div", { class: "ife-views" }, mapView, infoView, routeView),
          h(
            "div",
            { class: "ife-tabs" },
            this.tabs.map,
            this.tabs.info,
            this.tabs.route,
            h("button", { type: "button", class: "ife-tab ife-expand", "aria-label": "Expand screen", onclick: () => this.toggleExpand() }, h("span", { html: iconSvg("lean", 16) })),
          ),
        ),
        h("div", { class: "ife-hw" }, h("i"), h("i"), h("i")),
      ),
    );
    this.setView("map", false);
    this.setZoom(2, false);
  }

  setContext(c: IfeContext): void {
    this.ctxData = c;
    const ac = AIRCRAFT[c.aircraftId];
    setText(this.routeEls.oCode, c.origin.iata);
    setText(this.routeEls.oCity, c.origin.city);
    setText(this.routeEls.dCode, c.dest.iata);
    setText(this.routeEls.dCity, c.dest.city);
    setText(this.routeEls.top, `${c.flightNo} · ${ac.short}`);
    const pool = AIRPORTS.filter((a) => a.iata !== c.origin.iata && a.iata !== c.dest.iata);
    pool.sort((a, b) => Number(isMajor(b.iata)) - Number(isMajor(a.iata)));
    const seen = new Set<string>();
    this.labelPool = pool.filter((a) => {
      const k = a.city;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
    this.drawProfile();
    this.lastText = 0;
  }

  setVisible(v: boolean): void {
    this.visible = v;
    this.el.classList.toggle("hidden", !v);
    if (v) {
      this.lastMapDraw = 0;
      this.lastText = 0;
    }
  }

  get isVisible(): boolean {
    return this.visible;
  }

  toggleExpand(force?: boolean): void {
    this.expanded = force ?? !this.expanded;
    this.el.classList.toggle("expanded", this.expanded);
    this.lastMapDraw = 0;
    setTimeout(() => {
      this.lastMapDraw = 0;
      this.drawProfile();
    }, 420);
  }

  get isExpanded(): boolean {
    return this.expanded;
  }

  setView(v: View, manual: boolean): void {
    this.view = v;
    for (const k of Object.keys(this.views) as View[]) {
      this.views[k].classList.toggle("active", k === v);
      this.tabs[k].classList.toggle("active", k === v);
    }
    if (manual) this.manualUntil = performance.now() + 60000;
    this.lastMapDraw = 0;
    this.lastText = 0;
    if (v === "route") requestAnimationFrame(() => this.drawProfile());
  }

  setZoom(z: number, manual: boolean): void {
    this.zoom = Math.max(0, Math.min(ZOOMS.length - 1, z));
    setText(this.zoomLabel, ZOOMS[this.zoom].name);
    if (manual) this.manualUntil = performance.now() + 60000;
    this.lastMapDraw = 0;
  }

  update(s: FlightState, now: number): void {
    this.state = s;
    if (!this.visible || !this.ctxData) return;

    if (store.settings.ifeAutoCycle && now > this.manualUntil) {
      if (!this.cycleTimer) this.cycleTimer = now;
      if (now - this.cycleTimer > 14000) {
        this.cycleTimer = now;
        this.cycleIndex = (this.cycleIndex + 1) % CYCLE.length;
        const [v, z] = CYCLE[this.cycleIndex];
        if (z !== undefined) this.setZoom(z, false);
        this.setView(v, false);
      }
    } else {
      this.cycleTimer = now;
    }

    if (now - this.lastText > 450) {
      this.lastText = now;
      this.updateText(s);
    }
    if (this.view === "map" && now - this.lastMapDraw > 1000 / this.fps) {
      this.lastMapDraw = now;
      this.drawMap(s, now);
    }
  }

  private updateText(s: FlightState): void {
    const c = this.ctxData!;
    const metric = store.settings.units === "metric";
    const h12 = store.settings.hour12;
    const altM = s.altFt / FT_PER_M;
    const oat = outsideAirTempC(s.altFt, s.lat);
    const kmh = s.groundSpeedKmh;
    const eta = c.plan.departureUtc + c.plan.totalSec * 1000;
    const set = (k: string, v: string, sub = "") => {
      setText(this.info[k], v);
      setText(this.info[`${k}_s`], sub);
    };
    set("alt", `${Math.round(s.altFt).toLocaleString()} ft`, `${Math.round(altM).toLocaleString()} m`);
    set(
      "gs",
      metric ? `${Math.round(kmh)} km/h` : `${Math.round(kmh / KM_PER_MILE)} mph`,
      `${Math.round(kmh / KM_PER_NM)} knots`,
    );
    set("oat", metric ? `${Math.round(oat)} °C` : `${Math.round(cToF(oat))} °F`, metric ? `${Math.round(cToF(oat))} °F` : `${Math.round(oat)} °C`);
    set("ttd", formatDuration(s.timeRemainingSec), s.phase === "arrived" ? "Arrived" : PHASE_LABEL[s.phase]);
    const dist = (km: number) => (metric ? `${Math.round(km).toLocaleString()} km` : `${Math.round(km / KM_PER_MILE).toLocaleString()} mi`);
    const distSub = (km: number) => (metric ? `${Math.round(km / KM_PER_MILE).toLocaleString()} mi` : `${Math.round(km).toLocaleString()} km`);
    set("flown", dist(s.distanceFlownKm), distSub(s.distanceFlownKm));
    set("rem", dist(s.distanceRemainingKm), distSub(s.distanceRemainingKm));
    set("lto", formatClock(s.utc, c.origin.tz, h12), `${c.origin.city} · ${formatDay(s.utc, c.origin.tz)}`);
    set("ltd", formatClock(s.utc, c.dest.tz, h12), `${c.dest.city} · ${formatDay(s.utc, c.dest.tz)}`);
    set("eta", formatClock(eta, c.dest.tz, h12), `${formatDay(eta, c.dest.tz)} · local`);
    set("hdg", `${String(Math.round(s.headingDeg) % 360).padStart(3, "0")}°`, compassPoint(s.headingDeg));

    setText(this.routeEls.oTime, `Departed ${formatClock(c.plan.departureUtc, c.origin.tz, h12)}`);
    setText(this.routeEls.dTime, `Arrives ${formatClock(eta, c.dest.tz, h12)}`);
    setText(this.routeEls.phase, PHASE_LABEL[s.phase]);
    const pct = (s.progress * 100).toFixed(2);
    this.routeEls.fill.style.width = `${pct}%`;
    this.routeEls.plane.style.left = `${pct}%`;
    setText(this.routeEls.times, `${formatDuration(s.t)} elapsed · ${formatDuration(s.timeRemainingSec)} remaining`);
    setText(
      this.routeEls.facts,
      `${metric ? `${Math.round(altM).toLocaleString()} m` : `${Math.round(s.altFt).toLocaleString()} ft`} · ${metric ? `${Math.round(kmh)} km/h` : `${Math.round(kmh / KM_PER_MILE)} mph`} · ${Math.round(s.verticalSpeedFpm) > 100 ? "climbing" : Math.round(s.verticalSpeedFpm) < -100 ? "descending" : "level"}`,
    );
    setText(
      this.routeEls.mapStrip,
      `${formatDuration(s.timeRemainingSec)} to ${c.dest.city} · ${dist(s.distanceRemainingKm)} · ${Math.round(s.altFt).toLocaleString()} ft`,
    );
    if (this.view === "route") this.drawProfile();
  }

  private projectionFor(s: FlightState, w: number, h: number): { proj: GeoProjection; kind: ZoomLevel["kind"] } {
    const c = this.ctxData!;
    const z = ZOOMS[this.zoom];
    if (z.kind === "world") {
      const mid = (c.origin.lon + c.dest.lon) / 2 + (Math.abs(c.origin.lon - c.dest.lon) > 180 ? 180 : 0);
      const proj = geoEquirectangular().rotate([-mid, 0]);
      const scale = Math.min(w / (2 * Math.PI), h / Math.PI) * 1.05;
      proj.scale(scale).translate([w / 2, h / 2]);
      return { proj, kind: "world" };
    }
    if (z.kind === "route") {
      const proj = geoAzimuthalEquidistant().precision(0.5);
      const line = { type: "LineString" as const, coordinates: [[c.origin.lon, c.origin.lat], [s.lon, s.lat], [c.dest.lon, c.dest.lat]] as [number, number][] };
      const mid = slerp(c.origin, c.dest, 0.5);
      proj.rotate([-mid.lon, -mid.lat]);
      proj.fitExtent(
        [
          [w * 0.1, h * 0.14],
          [w * 0.9, h * 0.84],
        ],
        line,
      );
      return { proj, kind: "route" };
    }
    const proj = geoOrthographic().clipAngle(90).precision(0.4);
    const r = 6371;
    const scale = (Math.min(w, h) * r) / z.spanKm;
    proj.rotate([-s.lon, -s.lat]).translate([w / 2, h * 0.56]).scale(Math.min(scale, 1e6));
    return { proj, kind: z.kind };
  }

  private drawMap(s: FlightState, now: number): void {
    const c = this.ctxData!;
    const { w, h, dpr } = fitCanvas(this.canvas, 1.5);
    const ctx = this.ctx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const { proj, kind } = this.projectionFor(s, w, h);
    const path = geoPath(proj, ctx);
    const style = IFE_STYLE;

    if (kind === "globe" || kind === "local") {
      ctx.fillStyle = "#050b17";
      ctx.fillRect(0, 0, w, h);
      drawSphere(ctx, path, proj, style);
    } else {
      drawFlatOcean(ctx, w, h, style);
    }
    drawGraticule(ctx, path, style);
    const land = kind === "local" ? getLand50() ?? LAND_110 : LAND_110;
    drawLand(ctx, path, land, BORDERS_110, style);
    drawNight(ctx, path, s.utc, style);

    const width = kind === "world" ? 1.6 : 2.4;
    drawRoute(ctx, path, c.origin, c.dest, s.progress, style, width, -(now / 80) % 30);

    const center: [number, number] = kind === "world" ? [0, 0] : [s.lon, s.lat];
    const maxAng = kind === "world" ? 10 : kind === "route" ? 2.2 : 1.45;
    const visible = (lon: number, lat: number) => kind === "world" || geoDistance([lon, lat], center) < maxAng;

    const labelFont = `500 ${kind === "world" ? 10 : 11}px system-ui, -apple-system, Segoe UI, Roboto, sans-serif`;
    const placed: [number, number, number, number][] = [];
    const collides = (x: number, y: number, tw: number) => {
      for (const [ax, ay, aw, ah] of placed) if (x < ax + aw && x + tw > ax && y - 8 < ay + ah && y + 8 > ay) return true;
      return false;
    };
    const place = (x: number, y: number, tw: number) => placed.push([x, y - 8, tw, 16]);

    const pPlane = proj([s.lon, s.lat]);
    if (pPlane) place(pPlane[0] - 14, pPlane[1] - 6, 28);

    for (const [ap, color] of [
      [c.origin, "#7fd3ff"],
      [c.dest, "#ffcf7a"],
    ] as const) {
      if (!visible(ap.lon, ap.lat)) continue;
      const p = proj([ap.lon, ap.lat]);
      if (!p || p[0] < -20 || p[0] > w + 20 || p[1] < -20 || p[1] > h + 20) continue;
      drawDot(ctx, p[0], p[1], 3.5, color);
      const font = "700 12px system-ui, -apple-system, Segoe UI, Roboto, sans-serif";
      ctx.font = font;
      const tw = ctx.measureText(ap.city).width;
      const right = p[0] + 8 + tw < w - 6;
      const lx = right ? p[0] + 8 : p[0] - 8;
      const ly = Math.max(14, Math.min(h - 40, p[1] - 10));
      drawLabel(ctx, ap.city, lx, ly, style, font, right ? "left" : "right");
      place(right ? lx : lx - tw, ly, tw);
    }

    if (kind !== "world") {
      ctx.font = labelFont;
      const maxLabels = kind === "route" ? 14 : 22;
      let n = 0;
      for (const a of this.labelPool) {
        if (n >= maxLabels) break;
        if (kind === "route" && !isMajor(a.iata)) continue;
        if (!visible(a.lon, a.lat)) continue;
        const p = proj([a.lon, a.lat]);
        if (!p || p[0] < 8 || p[0] > w - 60 || p[1] < 30 || p[1] > h - 36) continue;
        const tw = ctx.measureText(a.city).width;
        if (collides(p[0] + 6, p[1], tw + 6)) continue;
        drawDot(ctx, p[0], p[1], 1.8, "rgba(255,255,255,0.75)", "rgba(0,0,0,0.4)");
        drawLabel(ctx, a.city, p[0] + 6, p[1], { ...style, label: "rgba(230,238,255,0.85)" }, labelFont);
        place(p[0] + 6, p[1], tw + 6);
        n++;
      }
    }

    if (pPlane) {
      const ahead = destinationPoint(s, s.headingDeg, kind === "world" ? 300 : 40);
      const pA = proj([ahead.lon, ahead.lat]);
      const ang = pA ? Math.atan2(pA[1] - pPlane[1], pA[0] - pPlane[0]) + Math.PI / 2 : 0;
      ctx.beginPath();
      ctx.arc(pPlane[0], pPlane[1], kind === "world" ? 10 : 14, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(255, 207, 122, 0.16)";
      ctx.fill();
      drawPlane(ctx, pPlane[0], pPlane[1], ang, kind === "world" ? 16 : 22, "#ffffff");
    }

    if (kind === "globe" || kind === "local") {
      const metric = store.settings.units === "metric";
      const pxPerKm = Math.min(w, h) / ZOOMS[this.zoom].spanKm;
      const unitKm = metric ? 1 : KM_PER_MILE;
      const target = (w * 0.22) / (pxPerKm * unitKm);
      const nice = [25, 50, 100, 200, 250, 500, 1000].reduce((a, b) => (Math.abs(b - target) < Math.abs(a - target) ? b : a));
      const px = nice * unitKm * pxPerKm;
      ctx.strokeStyle = "rgba(255,255,255,0.6)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(14, h - 40);
      ctx.lineTo(14 + px, h - 40);
      ctx.moveTo(14, h - 44);
      ctx.lineTo(14, h - 36);
      ctx.moveTo(14 + px, h - 44);
      ctx.lineTo(14 + px, h - 36);
      ctx.stroke();
      drawLabel(ctx, `${nice} ${metric ? "km" : "mi"}`, 14, h - 52, style, "500 10px system-ui, sans-serif");
    }
  }

  private drawProfile(): void {
    const c = this.ctxData;
    if (!c || this.view !== "route") return;
    const { w, h, dpr } = fitCanvas(this.profileCanvas, 2);
    if (w < 10) return;
    const ctx = this.profileCanvas.getContext("2d")!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const plan = c.plan;
    const maxAlt = Math.max(plan.finalCruiseFt, 10000) * 1.12;
    const pad = 6;
    const X = (t: number) => pad + (t / plan.totalSec) * (w - pad * 2);
    const Y = (a: number) => h - 8 - (a / maxAlt) * (h - 16);
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, "rgba(79, 209, 232, 0.35)");
    grad.addColorStop(1, "rgba(79, 209, 232, 0.02)");
    ctx.beginPath();
    ctx.moveTo(X(0), Y(0));
    const N = 160;
    for (let i = 0; i <= N; i++) {
      const t = (plan.totalSec * i) / N;
      ctx.lineTo(X(t), Y(altitudeAt(plan, t)));
    }
    ctx.lineTo(X(plan.totalSec), Y(0));
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.beginPath();
    for (let i = 0; i <= N; i++) {
      const t = (plan.totalSec * i) / N;
      const x = X(t);
      const y = Y(altitudeAt(plan, t));
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = "rgba(160, 235, 248, 0.85)";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    const s = this.state;
    if (s) {
      const x = X(s.t);
      const y = Y(s.altFt);
      ctx.strokeStyle = "rgba(255, 207, 122, 0.5)";
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(x, h);
      ctx.lineTo(x, y);
      ctx.stroke();
      ctx.setLineDash([]);
      drawDot(ctx, x, y, 3.5, "#ffcf7a");
    }
  }
}
