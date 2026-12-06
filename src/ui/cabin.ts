import type { AircraftId } from "../data/aircraft";
import type { Side } from "../state/store";
import { h } from "./dom";
import { iconSvg } from "./icons";

export interface CabinLight {
  sunElev: number;
  outside: [number, number, number];
  cabinLevel: number;
  reading: boolean;
  frost: number;
  dayFactor: number;
  mood: [number, number, number];
}

const DIM_LEVELS = [0, 0.32, 0.55, 0.76, 0.9];

export class Cabin {
  readonly el: HTMLElement;
  readonly host: HTMLDivElement;
  readonly credits: HTMLDivElement;
  readonly aperture: HTMLDivElement;
  readonly hud: HTMLDivElement;
  private shadeEl: HTMLDivElement;
  private dimEl: HTMLDivElement;
  private darkness: HTMLDivElement;
  private sunPatch: HTMLDivElement;
  private dimControl: HTMLDivElement;
  private shadePos = 0;
  private dimLevel = 0;
  private dragging = false;
  private dragOffset = 0;
  private aircraft: AircraftId = "b787";
  lean = false;
  onShade: ((pos: number) => void) | null = null;
  onLook: ((x: number, y: number) => void) | null = null;
  onLeanToggle: (() => void) | null = null;

  constructor() {
    this.host = h("div", { class: "cesium-host" });
    this.shadeEl = h("div", { class: "shade" }, h("div", { class: "shade-lip" }, h("span", { class: "shade-grip" })));
    this.dimEl = h("div", { class: "dim-glass" });
    this.aperture = h(
      "div",
      { class: "aperture" },
      this.host,
      h("div", { class: "pane-fx" }, h("div", { class: "frost" }), h("div", { class: "reflection" }), h("div", { class: "breather" })),
      this.dimEl,
      this.shadeEl,
    );
    this.credits = h("div", { class: "credits" });
    this.dimControl = h(
      "div",
      { class: "dim-control" },
      h("button", { type: "button", class: "dim-btn", "aria-label": "Lighter", onclick: () => this.setDim(this.dimLevel - 1) }, h("span", { html: iconSvg("sun", 14) })),
      h("div", { class: "dim-dots" }, DIM_LEVELS.map(() => h("i"))),
      h("button", { type: "button", class: "dim-btn", "aria-label": "Darker", onclick: () => this.setDim(this.dimLevel + 1) }, h("span", { html: iconSvg("dim", 14) })),
    );

    const sideWin = (cls: string) =>
      h("div", { class: `side-window ${cls}` }, h("div", { class: "sw-reveal" }, h("div", { class: "sw-aperture" }, h("div", { class: "sw-shade" }))));

    this.darkness = h("div", { class: "cabin-dark" });
    const mood = h("div", { class: "cabin-mood" });
    this.sunPatch = h("div", { class: "sun-patch" });
    this.hud = h("div", { class: "cabin-hud" });

    this.el = h(
      "section",
      { class: "screen cabin" },
      h(
        "div",
        { class: "cabin-wall" },
        h("div", { class: "wall-curve" }),
        h("div", { class: "bin-shadow" }),
        sideWin("prev"),
        sideWin("next"),
        this.sunPatch,
        h(
          "div",
          { class: "window" },
          h("div", { class: "window-surround" }, h("div", { class: "window-reveal" }, this.aperture)),
          this.dimControl,
        ),
        h("div", { class: "seat-edge" }),
        this.darkness,
        mood,
      ),
      this.credits,
      this.hud,
    );

    this.bindShade();
    this.bindLook();
  }

  setAircraft(id: AircraftId): void {
    this.aircraft = id;
    this.el.dataset.aircraft = id;
    this.dimControl.style.display = id === "b787" ? "" : "none";
    if (id === "b787") this.setShade(0, false);
    else this.setDim(0);
  }

  setSide(side: Side): void {
    this.el.dataset.side = side;
  }

  get dimmable(): boolean {
    return this.aircraft === "b787";
  }

  get shade(): number {
    return this.shadePos;
  }

  get dim(): number {
    return this.dimLevel;
  }

  get openness(): number {
    if (this.dimmable) return 1 - DIM_LEVELS[this.dimLevel];
    return 1 - this.shadePos;
  }

  get viewBlocked(): boolean {
    return !this.dimmable && this.shadePos > 0.985;
  }

  setShade(pos: number, animate = true): void {
    this.shadePos = Math.min(1, Math.max(0, pos));
    this.shadeEl.style.transition = animate ? "transform 0.9s cubic-bezier(.3,.7,.2,1)" : "none";
    const lip = (1 - this.shadePos) * 18;
    this.shadeEl.style.transform = `translateY(calc(${((this.shadePos - 1) * 100).toFixed(2)}% + ${lip.toFixed(1)}px))`;
    this.el.style.setProperty("--shade", this.shadePos.toFixed(3));
    this.onShade?.(this.shadePos);
  }

  toggleShade(): void {
    if (this.dimmable) this.setDim(this.dimLevel >= DIM_LEVELS.length - 1 ? 0 : DIM_LEVELS.length - 1);
    else this.setShade(this.shadePos > 0.5 ? 0 : 1);
  }

  setDim(level: number): void {
    this.dimLevel = Math.max(0, Math.min(DIM_LEVELS.length - 1, level));
    this.dimEl.style.opacity = String(DIM_LEVELS[this.dimLevel]);
    this.dimControl.querySelectorAll(".dim-dots i").forEach((d, i) => d.classList.toggle("on", i <= this.dimLevel && this.dimLevel > 0));
    this.onShade?.(DIM_LEVELS[this.dimLevel]);
  }

  setLean(on: boolean): void {
    this.lean = on;
    this.el.classList.toggle("lean", on);
  }

  private bindShade(): void {
    const start = (e: PointerEvent) => {
      if (this.dimmable) return;
      e.preventDefault();
      e.stopPropagation();
      this.dragging = true;
      this.el.classList.add("dragging-shade");
      const r = this.aperture.getBoundingClientRect();
      this.dragOffset = (e.clientY - r.top) / r.height - this.shadePos;
      this.shadeEl.setPointerCapture(e.pointerId);
    };
    const move = (e: PointerEvent) => {
      if (!this.dragging) return;
      const r = this.aperture.getBoundingClientRect();
      this.setShade((e.clientY - r.top) / r.height - this.dragOffset, false);
    };
    const end = (e: PointerEvent) => {
      if (!this.dragging) return;
      this.dragging = false;
      this.el.classList.remove("dragging-shade");
      try {
        this.shadeEl.releasePointerCapture(e.pointerId);
      } catch {
      }
      if (this.shadePos < 0.04) this.setShade(0);
      else if (this.shadePos > 0.95) this.setShade(1);
    };
    this.shadeEl.addEventListener("pointerdown", start);
    this.shadeEl.addEventListener("pointermove", move);
    this.shadeEl.addEventListener("pointerup", end);
    this.shadeEl.addEventListener("pointercancel", end);
    this.shadeEl.addEventListener("dblclick", () => this.toggleShade());
  }

  private bindLook(): void {
    let touchLook: { x: number; y: number; id: number; lx: number; ly: number } | null = null;
    let lx = 0;
    let ly = 0;
    const wall = this.el;
    wall.addEventListener("pointermove", (e) => {
      if (this.dragging) return;
      if (e.pointerType === "mouse") {
        const r = this.aperture.getBoundingClientRect();
        const cx = r.left + r.width / 2;
        const cy = r.top + r.height / 2;
        lx = Math.max(-1, Math.min(1, (e.clientX - cx) / (window.innerWidth * 0.45)));
        ly = Math.max(-1, Math.min(1, -(e.clientY - cy) / (window.innerHeight * 0.45)));
        this.onLook?.(lx, ly);
      } else if (touchLook && e.pointerId === touchLook.id) {
        const dx = (e.clientX - touchLook.x) / (window.innerWidth * 0.5);
        const dy = (e.clientY - touchLook.y) / (window.innerHeight * 0.5);
        lx = Math.max(-1, Math.min(1, touchLook.lx - dx));
        ly = Math.max(-1, Math.min(1, touchLook.ly + dy));
        this.onLook?.(lx, ly);
      }
    });
    this.aperture.addEventListener("pointerdown", (e) => {
      if (e.pointerType !== "mouse") touchLook = { x: e.clientX, y: e.clientY, id: e.pointerId, lx, ly };
    });
    const endTouch = (e: PointerEvent) => {
      if (touchLook && e.pointerId === touchLook.id) touchLook = null;
    };
    window.addEventListener("pointerup", endTouch);
    window.addEventListener("pointercancel", endTouch);
    wall.addEventListener("pointerleave", (e) => {
      if (e.pointerType === "mouse") {
        lx = 0;
        ly = 0;
        this.onLook?.(0, 0);
      }
    });
    this.aperture.addEventListener("dblclick", (e) => {
      if (e.target === this.shadeEl || this.shadeEl.contains(e.target as Node)) return;
      this.onLeanToggle?.();
    });
  }

  setLighting(l: CabinLight): void {
    const open = this.openness;
    const [r, g, b] = l.outside;
    const daylightIn = l.dayFactor * open;
    const cabin = Math.max(l.cabinLevel, daylightIn * 0.9);
    const style = this.el.style;
    style.setProperty("--out-r", String(Math.round(r)));
    style.setProperty("--out-g", String(Math.round(g)));
    style.setProperty("--out-b", String(Math.round(b)));
    style.setProperty("--daylight", daylightIn.toFixed(3));
    style.setProperty("--frost", l.frost.toFixed(2));
    style.setProperty("--reflect", ((1 - l.dayFactor) * (0.4 + l.cabinLevel * 0.6) + (l.reading ? 0.35 : 0)).toFixed(2));
    style.setProperty("--dim", Math.max(0, Math.min(0.92, 0.92 - cabin * 0.84 - (l.reading ? 0.2 : 0))).toFixed(3));
    style.setProperty("--mood", `${l.mood.map(Math.round).join(",")}`);
    style.setProperty("--mood-a", (0.05 + 0.13 * Math.min(1, l.cabinLevel * 1.4) * (1 - daylightIn * 0.6)).toFixed(3));
    this.el.classList.toggle("reading", l.reading);
    this.sunPatch.style.opacity = (daylightIn * (l.sunElev > 0 ? Math.min(1, l.sunElev / 12) : 0) * 0.8).toFixed(3);
    this.el.style.setProperty("--leak", (l.dayFactor * (this.dimmable ? 0 : Math.min(1, this.shadePos * 4) * (this.shadePos < 0.995 ? 1 : 0.35))).toFixed(3));
  }
}
