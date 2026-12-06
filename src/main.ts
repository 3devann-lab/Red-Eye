import "./styles/base.css";
import "./styles/booking.css";
import "./styles/cabin.css";
import "./styles/ife.css";
import "./styles/overlays.css";

import { AIRCRAFT } from "./data/aircraft";
import { AIRPORT_BY_IATA } from "./data/airports";
import { createFlightPlan } from "./sim/profile";
import { formatClock, formatDuration, formatDate } from "./sim/time";
import { store, type SavedFlight } from "./state/store";
import { BookingScreen, type BookingResult } from "./ui/booking";
import { Cabin } from "./ui/cabin";
import { Controls } from "./ui/controls";
import { Ife } from "./ui/ife";
import { Notifier } from "./ui/notify";
import {
  Modal,
  achievementsView,
  arrivalView,
  boardingPassView,
  journalView,
  passportView,
  settingsView,
  type ArrivalInfo,
} from "./ui/overlays";
import { h, wait } from "./ui/dom";
import { iconSvg } from "./ui/icons";
import { CabinAudio } from "./audio/cabinAudio";
import { FlightSession } from "./game/session";
import type { WorldView } from "./view/viewer";
import type { WindowCamera } from "./view/camera";
import { resolvePreset } from "./view/quality";

class App {
  private root = document.getElementById("app")!;
  private booking: BookingScreen;
  private cabin = new Cabin();
  private ife = new Ife();
  private notify = new Notifier();
  private modal = new Modal();
  private audio = new CabinAudio();
  private controls: Controls;
  private napLayer: HTMLElement;
  private curtain: HTMLElement;
  private curtainText: HTMLElement;
  private curtainSub: HTMLElement;
  private view: WorldView | null = null;
  private camera: WindowCamera | null = null;
  private viewLoading: Promise<void> | null = null;
  private session: FlightSession | null = null;
  private screen: "booking" | "cabin" = "booking";
  private last = performance.now();
  private shownOfflineHint = false;

  constructor() {
    this.booking = new BookingScreen(
      (r) => void this.book(r),
      () => void this.resume(),
      () => this.discard(),
      {
        passport: () => this.openPassport(),
        journal: () => this.openJournal(),
        achievements: () => this.openAchievements(),
        settings: () => this.openSettings(),
      },
    );

    this.controls = new Controls(
      {
        speed: (s) => this.session?.setSpeed(s),
        side: () => this.session?.toggleSide(),
        ife: () => this.toggleIfe(),
        photo: () => void this.session?.takePhoto(),
        nap: () => this.session?.offerNap(),
        lean: () => this.toggleLean(),
        reading: () => {
          const on = this.session?.toggleReading() ?? false;
          this.controls.setToggle("reading", on);
        },
        shade: () => this.cabin.toggleShade(),
        volume: (v) => {
          store.settings.volume = v;
          this.audio.setVolume(v);
          if (this.audio.isMuted && v > 0) this.audio.setMuted(false);
          this.controls.setVolume(v, this.audio.isMuted);
        },
        mute: () => {
          this.audio.setMuted(!this.audio.isMuted);
          this.controls.setVolume(store.settings.volume, this.audio.isMuted);
        },
        passport: () => this.openPassport(),
        journal: () => this.openJournal(),
        achievements: () => this.openAchievements(),
        settings: () => this.openSettings(),
        leave: () => this.confirmLeave(),
      },
      this.cabin.el,
    );

    this.napLayer = h(
      "div",
      { class: "nap-layer", onclick: () => this.session?.wake() },
      h("div", { class: "nap-moon", html: iconSvg("moon", 46) }),
      h("div", { class: "nap-z" }, h("span", null, "z"), h("span", null, "z"), h("span", null, "z")),
      h("div", { class: "nap-time" }),
      h("div", { class: "nap-hint" }, "Tap to wake up"),
    );
    this.curtainText = h("div", { class: "curtain-title" });
    this.curtainSub = h("div", { class: "curtain-sub" });
    this.curtain = h("div", { class: "curtain" }, h("div", { class: "curtain-logo" }, h("span", { class: "beacon" })), this.curtainText, this.curtainSub);

    this.cabin.el.append(this.ife.el, this.controls.strip, this.controls.el, this.napLayer);
    this.cabin.onLook = (x, y) => {
      if (this.camera) this.camera.lookTarget = { x, y };
    };
    this.cabin.onLeanToggle = () => this.toggleLean();
    this.cabin.onShade = () => this.updateVisibility();
    this.modal.onOpenChange = () => this.updateVisibility();

    document.getElementById("boot")?.remove();
    this.root.append(this.booking.el, this.cabin.el, this.notify.el, this.modal.el, this.curtain);
    this.booking.show();

    this.applySettings();
    this.bindKeys();
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) this.session?.persist();
      this.updateVisibility();
    });
    window.addEventListener("pagehide", () => this.session?.persist());
    requestAnimationFrame((t) => this.frame(t));

    if (window.innerWidth < 760) this.ife.setVisible(false);
    this.controls.setToggle("ife", this.ife.isVisible);
    if (import.meta.env.DEV) Object.assign(window, { redeye: this });
  }

  private frame(now: number): void {
    requestAnimationFrame((t) => this.frame(t));
    const dt = Math.max(0, (now - this.last) / 1000);
    this.last = now;
    if (this.session) this.session.tick(dt, now);
    if (this.view && this.screen === "cabin") this.view.render(now);
  }

  private async ensureView(): Promise<void> {
    if (this.view) return;
    if (!this.viewLoading) {
      this.viewLoading = (async () => {
        const [{ WorldView }, { WindowCamera }] = await Promise.all([import("./view/viewer"), import("./view/camera")]);
        const preset = resolvePreset(store.settings.quality);
        this.view = WorldView.create(this.cabin.host, this.cabin.credits, preset);
        this.camera = new WindowCamera(this.view.camera);
        this.ife.fps = preset.ifeFps;
        this.view.onStatus = (s) => {
          if (s.imagery === "offline" && !this.shownOfflineHint) {
            this.shownOfflineHint = true;
            this.notify.toast("globe", "Offline globe", "Couldn't reach Cesium ion, showing a simplified Earth. See the README to add a token.", "Imagery");
          }
        };
      })();
    }
    await this.viewLoading;
  }

  private makeSaved(r: BookingResult): SavedFlight {
    const ac = AIRCRAFT[r.aircraftId];
    const row = ac.seatRows[0] + Math.floor(Math.random() * (ac.seatRows[1] - ac.seatRows[0]));
    const letter = r.side === "L" ? ac.seatLetters[0] : ac.seatLetters[1];
    const gateLetter = "ABCDEFGHJK"[Math.floor(Math.random() * 10)];
    return {
      originIata: r.origin.iata,
      destIata: r.dest.iata,
      aircraftId: r.aircraftId,
      departureUtc: r.departureUtc,
      side: r.side,
      seat: `${row}${letter}`,
      flightNo: `RE ${100 + Math.floor(Math.random() * 900)}`,
      gate: `${gateLetter}${1 + Math.floor(Math.random() * 48)}`,
      elapsed: 0,
      speed: 1,
      served: [],
      sighted: [],
      flags: {},
      shade: 0,
      savedAt: Date.now(),
      photos: 0,
      unlocked: [],
      meals: [],
      realtimeSec: 0,
    };
  }

  private async book(r: BookingResult): Promise<void> {
    const saved = this.makeSaved(r);
    const ac = AIRCRAFT[r.aircraftId];
    const plan = createFlightPlan({
      origin: { lat: r.origin.lat, lon: r.origin.lon, elevFt: r.origin.elev },
      destination: { lat: r.dest.lat, lon: r.dest.lon, elevFt: r.dest.elev },
      perf: ac,
      departureUtc: r.departureUtc,
    });
    const h12 = store.settings.hour12;
    const pass = boardingPassView(
      {
        flightNo: saved.flightNo,
        fromCode: r.origin.iata,
        fromCity: r.origin.city,
        toCode: r.dest.iata,
        toCity: r.dest.city,
        date: formatDate(r.departureUtc, r.origin.tz),
        boarding: formatClock(r.departureUtc - 35 * 60000, r.origin.tz, h12),
        departs: formatClock(r.departureUtc, r.origin.tz, h12),
        gate: saved.gate,
        seat: saved.seat,
        group: String(1 + Math.floor(Math.random() * 5)),
        aircraft: ac.short,
        duration: formatDuration(plan.totalSec),
      },
      () => {
        this.audio.start();
        this.modal.close();
        void this.enterCabin(saved, true);
      },
    );
    this.modal.open("Your boarding pass", pass, { className: "pass-modal" });
    void this.ensureView();
  }

  private async resume(): Promise<void> {
    const saved = store.data.current;
    if (!saved) return;
    this.audio.start();
    await this.enterCabin(saved, false);
  }

  private discard(): void {
    store.data.current = null;
    store.save();
    this.booking.renderResume();
  }

  private async enterCabin(saved: SavedFlight, fresh: boolean): Promise<void> {
    const o = AIRPORT_BY_IATA.get(saved.originIata);
    const d = AIRPORT_BY_IATA.get(saved.destIata);
    if (!o || !d) {
      this.discard();
      return;
    }
    this.curtainText.textContent = fresh ? "Welcome aboard" : "Welcome back";
    this.curtainSub.textContent = `${saved.flightNo} · ${o.city} to ${d.city} · seat ${saved.seat}`;
    this.curtain.classList.add("show");
    await wait(700);

    try {
      await this.ensureView();
    } catch (e) {
      console.error(e);
      this.curtainText.textContent = "This browser can't show the view";
      this.curtainSub.textContent = "Red Eye needs WebGL. Try another browser or enable hardware acceleration.";
      return;
    }
    const view = this.view!;
    this.session = new FlightSession(saved, {
      view,
      camera: this.camera!,
      cabin: this.cabin,
      ife: this.ife,
      controls: this.controls,
      notify: this.notify,
      audio: this.audio,
      napLayer: this.napLayer,
      onArrive: (info) => this.arrive(info),
    });
    store.data.current = saved;
    store.save();

    this.booking.hide();
    this.cabin.el.classList.add("active");
    this.screen = "cabin";
    this.session.begin();
    this.audio.setVolume(store.settings.volume);
    this.controls.setVolume(store.settings.volume, this.audio.isMuted);
    this.controls.setToggle("reading", false);
    this.updateVisibility();

    this.curtainSub.textContent = "Looking out the window...";
    const t0 = performance.now();
    while (performance.now() - t0 < 9000) {
      await wait(250);
      if (performance.now() - t0 > 1600 && view.tilesLoaded) break;
    }
    this.curtain.classList.remove("show");
    this.controls.wake();
    await wait(900);
    this.session?.welcome();
  }

  private arrive(info: ArrivalInfo): void {
    this.modal.open(
      "Arrived",
      arrivalView(info, {
        next: () => {
          this.modal.close();
          this.leaveToBooking(info.stamp.iata);
        },
        passport: () => this.openPassport(),
        stay: () => this.modal.close(),
      }),
      { className: "arrival-modal" },
    );
    this.audio.chime("triple", 0.6);
  }

  private confirmLeave(): void {
    const s = this.session;
    if (!s) return;
    if (s.arrived) {
      this.leaveToBooking(s.dest.iata);
      return;
    }
    const body = h(
      "div",
      { class: "confirm" },
      h("p", null, "Your seat will be kept. You can resume this flight right where you left off, even after closing the tab."),
      h(
        "div",
        { class: "confirm-actions" },
        h(
          "button",
          {
            type: "button",
            class: "btn ghost",
            onclick: () => {
              store.data.current = null;
              store.save();
              this.modal.close();
              this.leaveToBooking();
            },
          },
          "Abandon flight",
        ),
        h(
          "button",
          {
            type: "button",
            class: "btn primary",
            onclick: () => {
              s.persist();
              this.modal.close();
              this.leaveToBooking();
            },
          },
          "Save and leave",
        ),
      ),
    );
    this.modal.open("Leave the flight?", body, { className: "small-modal" });
  }

  private leaveToBooking(prefill?: string): void {
    const s = this.session;
    if (s && !s.arrived && store.data.current) s.persist();
    this.session = null;
    this.notify.closeAll();
    this.cabin.el.classList.remove("active");
    this.screen = "booking";
    if (this.view) this.view.visible = false;
    this.audio.setMuffle(0.9);
    this.audio.setVolume(0);
    if (prefill) this.booking.prefillFrom(prefill);
    this.booking.show();
    this.ife.toggleExpand(false);
  }

  private updateVisibility(): void {
    if (!this.view) return;
    const napAsleep = this.session?.napping && this.napLayer.classList.contains("show");
    this.view.visible = this.screen === "cabin" && !document.hidden && !this.cabin.viewBlocked && !this.modal.isOpen && !napAsleep;
    this.audio.setMuffle(this.screen === "cabin" ? (this.cabin.viewBlocked ? 0.15 : 0) : 0.9);
  }

  private toggleIfe(): void {
    this.ife.setVisible(!this.ife.isVisible);
    this.controls.setToggle("ife", this.ife.isVisible);
  }

  private toggleLean(): void {
    this.cabin.setLean(!this.cabin.lean);
    this.controls.setToggle("lean", this.cabin.lean);
    this.view?.setFov(this.cabin.lean ? 84 : 72);
  }

  private openPassport(): void {
    this.modal.open("Passport", passportView(), { className: "passport-modal" });
  }

  private openJournal(): void {
    this.modal.open("Sightings journal", journalView(), { className: "journal-modal" });
  }

  private openAchievements(): void {
    this.modal.open("Achievements", achievementsView(), { className: "ach-modal" });
  }

  private openSettings(): void {
    this.modal.open(
      "Settings",
      settingsView(
        () => this.applySettings(),
        () => {
          store.resetAll();
          this.booking.renderResume();
          this.applySettings();
        },
      ),
      { className: "settings-modal" },
    );
  }

  private applySettings(): void {
    const s = store.settings;
    this.audio.chimesEnabled = s.chimes;
    if (this.screen === "cabin") this.audio.setVolume(s.volume);
    this.controls.setVolume(s.volume, this.audio.isMuted);
    this.notify.speak = s.captainVoice;
    if (this.view) {
      const preset = resolvePreset(s.quality);
      if (preset.tier !== this.view.preset.tier) {
        this.view.setPreset(preset);
        this.ife.fps = preset.ifeFps;
        if (preset.tiles3d !== "never") void this.view.enableTiles();
      }
    }
  }

  private bindKeys(): void {
    window.addEventListener("keydown", (e) => {
      if (this.screen !== "cabin" || !this.session) return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || e.metaKey || e.ctrlKey || e.altKey) return;
      if (this.modal.isOpen) return;
      const s = this.session;
      const speeds = [1, 10, 60, 300, 1000];
      switch (e.key.toLowerCase()) {
        case " ":
          e.preventDefault();
          s.togglePause();
          break;
        case "1":
        case "2":
        case "3":
        case "4":
        case "5":
          s.setSpeed(speeds[Number(e.key) - 1]);
          break;
        case "s":
          s.toggleSide();
          break;
        case "w":
          this.cabin.toggleShade();
          break;
        case "i":
          this.toggleIfe();
          break;
        case "p":
          void s.takePhoto();
          break;
        case "n":
          if (s.napping) s.wake();
          else s.offerNap();
          break;
        case "l":
          this.toggleLean();
          break;
        case "r":
          this.controls.setToggle("reading", s.toggleReading());
          break;
        case "h":
          this.controls.toggleHidden();
          break;
        case "arrowleft":
          if (this.camera) this.camera.lookTarget = { x: Math.max(-1, this.camera.lookTarget.x - 0.25), y: this.camera.lookTarget.y };
          break;
        case "arrowright":
          if (this.camera) this.camera.lookTarget = { x: Math.min(1, this.camera.lookTarget.x + 0.25), y: this.camera.lookTarget.y };
          break;
        case "arrowup":
          if (this.camera) this.camera.lookTarget = { x: this.camera.lookTarget.x, y: Math.min(1, this.camera.lookTarget.y + 0.25) };
          break;
        case "arrowdown":
          if (this.camera) this.camera.lookTarget = { x: this.camera.lookTarget.x, y: Math.max(-1, this.camera.lookTarget.y - 0.25) };
          break;
      }
    });
  }
}

new App();
