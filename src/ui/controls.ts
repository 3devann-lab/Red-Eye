import { SPEEDS } from "../sim/clock";
import { h, setText } from "./dom";
import { iconSvg } from "./icons";

export interface ControlHandlers {
  speed: (s: number) => void;
  side: () => void;
  ife: () => void;
  photo: () => void;
  nap: () => void;
  lean: () => void;
  reading: () => void;
  shade: () => void;
  volume: (v: number) => void;
  mute: () => void;
  passport: () => void;
  journal: () => void;
  achievements: () => void;
  settings: () => void;
  leave: () => void;
}

export class Controls {
  readonly el: HTMLElement;
  readonly strip: HTMLElement;
  private speedBtns = new Map<number, HTMLButtonElement>();
  private toggles: Record<string, HTMLButtonElement> = {};
  private menu: HTMLElement;
  private vol: HTMLInputElement;
  private volIcon: HTMLButtonElement;
  private stripMain: HTMLElement;
  private stripSub: HTMLElement;
  private idleTimer = 0;
  private hovering = false;
  private hiddenByUser = false;

  constructor(hnd: ControlHandlers, private root: HTMLElement) {
    const btn = (key: string, ic: string, label: string, fn: () => void, extra = "") => {
      const b = h(
        "button",
        { type: "button", class: `ctl-btn ${extra}`, title: label, "aria-label": label, onclick: fn },
        h("span", { html: iconSvg(ic, 19) }),
        h("span", { class: "ctl-label" }, label),
      );
      this.toggles[key] = b;
      return b;
    };

    const speed = h(
      "div",
      { class: "ctl-group speed-group", role: "group", "aria-label": "Time speed" },
      SPEEDS.map((s) => {
        const b = h(
          "button",
          { type: "button", class: "speed-btn", title: s === 0 ? "Pause (space)" : `${s}× speed`, onclick: () => hnd.speed(s) },
          s === 0 ? h("span", { html: iconSvg("pause", 16) }) : `${s}×`,
        );
        this.speedBtns.set(s, b);
        return b;
      }),
    );

    this.vol = h("input", { type: "range", min: "0", max: "1", step: "0.01", class: "vol-range", "aria-label": "Volume" });
    this.vol.addEventListener("input", () => hnd.volume(Number(this.vol.value)));
    this.volIcon = h("button", { type: "button", class: "ctl-btn icon-only", title: "Mute", onclick: () => hnd.mute() }, h("span", { html: iconSvg("volume", 19) }));

    const menuItem = (ic: string, label: string, fn: () => void, cls = "") =>
      h(
        "button",
        {
          type: "button",
          class: `menu-item ${cls}`,
          onclick: () => {
            this.closeMenu();
            fn();
          },
        },
        h("span", { html: iconSvg(ic, 18) }),
        label,
      );
    this.menu = h(
      "div",
      { class: "menu-pop" },
      menuItem("passport", "Passport", hnd.passport),
      menuItem("journal", "Sightings journal", hnd.journal),
      menuItem("trophy", "Achievements", hnd.achievements),
      menuItem("settings", "Settings", hnd.settings),
      h("div", { class: "menu-sep" }),
      menuItem("exit", "Leave flight", hnd.leave, "danger"),
    );

    this.el = h(
      "div",
      { class: "controls" },
      speed,
      h(
        "div",
        { class: "ctl-group" },
        btn("side", "swap", "Other side", hnd.side),
        btn("shade", "window", "Shade", hnd.shade),
        btn("ife", "screen", "Seatback", hnd.ife),
        btn("photo", "camera", "Photo", hnd.photo),
        btn("nap", "moon", "Nap", hnd.nap),
        btn("lean", "lean", "Lean in", hnd.lean),
        btn("reading", "bulb", "Light", hnd.reading),
      ),
      h("div", { class: "ctl-group vol-group" }, this.volIcon, this.vol),
      h(
        "div",
        { class: "ctl-group" },
        h(
          "button",
          {
            type: "button",
            class: "ctl-btn icon-only",
            title: "Menu",
            "aria-label": "Menu",
            onclick: (e: Event) => {
              e.stopPropagation();
              this.menu.classList.toggle("open");
            },
          },
          h("span", { html: iconSvg("menu", 19) }),
        ),
      ),
      this.menu,
    );

    this.stripMain = h("b");
    this.stripSub = h("span");
    this.strip = h("div", { class: "flight-strip" }, h("span", { class: "beacon small" }), h("div", null, this.stripMain, this.stripSub));

    this.el.addEventListener("pointerenter", () => (this.hovering = true));
    this.el.addEventListener("pointerleave", () => (this.hovering = false));
    document.addEventListener("click", (e) => {
      if (!this.menu.contains(e.target as Node)) this.closeMenu();
    });
    const wake = () => this.wake();
    root.addEventListener("pointermove", wake);
    root.addEventListener("pointerdown", wake);
    window.addEventListener("keydown", wake);
    this.wake();
  }

  private closeMenu(): void {
    this.menu.classList.remove("open");
  }

  wake(): void {
    if (this.hiddenByUser) return;
    this.root.classList.remove("ui-idle");
    window.clearTimeout(this.idleTimer);
    this.idleTimer = window.setTimeout(() => {
      if (this.hovering || this.menu.classList.contains("open")) {
        this.wake();
        return;
      }
      this.root.classList.add("ui-idle");
    }, 3800);
  }

  toggleHidden(): void {
    this.hiddenByUser = !this.hiddenByUser;
    this.root.classList.toggle("ui-hidden", this.hiddenByUser);
    if (!this.hiddenByUser) this.wake();
  }

  setSpeed(s: number): void {
    for (const [k, b] of this.speedBtns) b.classList.toggle("on", k === s);
  }

  setToggle(key: string, on: boolean): void {
    this.toggles[key]?.classList.toggle("on", on);
  }

  setLabel(key: string, label: string): void {
    const b = this.toggles[key];
    if (!b) return;
    const l = b.querySelector(".ctl-label");
    if (l) setText(l, label);
    b.title = label;
  }

  setVolume(v: number, muted: boolean): void {
    this.vol.value = String(v);
    this.volIcon.innerHTML = iconSvg(muted || v === 0 ? "mute" : "volume", 19);
  }

  setStrip(main: string, sub: string): void {
    setText(this.stripMain, main);
    setText(this.stripSub, sub);
  }
}
