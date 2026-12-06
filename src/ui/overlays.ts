import { AIRPORT_BY_IATA, CONTINENT_NAMES } from "../data/airports";
import { AIRCRAFT } from "../data/aircraft";
import { LANDMARKS } from "../data/landmarks";
import { ACHIEVEMENTS } from "../state/achievements";
import { store, type Photo, type Quality, type Stamp } from "../state/store";
import { formatDate, formatDuration } from "../sim/time";
import { KM_PER_MILE } from "../sim/geo";
import { detectTier } from "../view/quality";
import { h, clear } from "./dom";
import { icon, iconSvg } from "./icons";

const INKS = ["#b8333b", "#245ea8", "#2d7a4f", "#6a42a3", "#a85f22"];

export class Modal {
  readonly el: HTMLElement;
  private card: HTMLElement;
  private body: HTMLElement;
  private titleEl: HTMLElement;
  private onCloseFn: (() => void) | null = null;
  onOpenChange: ((open: boolean) => void) | null = null;
  isOpen = false;

  constructor() {
    this.titleEl = h("h2");
    this.body = h("div", { class: "modal-body" });
    this.card = h(
      "div",
      { class: "modal-card", role: "dialog", "aria-modal": "true" },
      h("header", { class: "modal-head" }, this.titleEl, h("button", { type: "button", class: "icon-btn", "aria-label": "Close", onclick: () => this.close() }, icon("x", 18))),
      this.body,
    );
    this.el = h("div", { class: "modal", onclick: (e: Event) => e.target === this.el && this.close() }, this.card);
    window.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && this.isOpen) this.close();
    });
  }

  open(title: string, content: HTMLElement, opts: { className?: string; onClose?: () => void } = {}): void {
    this.titleEl.textContent = title;
    clear(this.body);
    this.body.append(content);
    this.card.className = `modal-card ${opts.className ?? ""}`;
    this.onCloseFn = opts.onClose ?? null;
    this.el.classList.add("open");
    this.isOpen = true;
    this.onOpenChange?.(true);
  }

  close(): void {
    if (!this.isOpen) return;
    this.el.classList.remove("open");
    this.isOpen = false;
    const fn = this.onCloseFn;
    this.onCloseFn = null;
    fn?.();
    this.onOpenChange?.(false);
  }
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

export function stampSvg(s: Stamp, size = 150): string {
  const ink = INKS[s.ink % INKS.length];
  const date = formatDate(s.date, s.tz);
  const city = esc(s.city.toUpperCase().slice(0, 18));
  const country = esc(s.country.toUpperCase().slice(0, 22));
  const id = `p${s.id.replace(/[^a-z0-9]/gi, "")}`;
  let body = "";
  switch (s.shape % 4) {
    case 0:
      body = `
        <circle cx="75" cy="75" r="66" fill="none" stroke="${ink}" stroke-width="4"/>
        <circle cx="75" cy="75" r="58" fill="none" stroke="${ink}" stroke-width="1.5"/>
        <circle cx="75" cy="75" r="38" fill="none" stroke="${ink}" stroke-width="1.5"/>
        <path id="${id}t" d="M 27 75 A 48 48 0 0 1 123 75" fill="none"/>
        <path id="${id}b" d="M 22 75 A 53 53 0 0 0 128 75" fill="none"/>
        <text font-size="11" font-weight="700" letter-spacing="1.5" fill="${ink}"><textPath href="#${id}t" startOffset="50%" text-anchor="middle">${city}</textPath></text>
        <text font-size="9" font-weight="700" letter-spacing="2" fill="${ink}"><textPath href="#${id}b" startOffset="50%" text-anchor="middle">ARRIVED · ${esc(s.iata)}</textPath></text>
        <text x="75" y="80" text-anchor="middle" font-size="22" font-weight="800" fill="${ink}" letter-spacing="1">${esc(s.iata)}</text>
        <text x="75" y="96" text-anchor="middle" font-size="7.5" font-weight="700" fill="${ink}">${esc(date)}</text>`;
      break;
    case 1:
      body = `
        <rect x="10" y="28" width="130" height="94" rx="10" fill="none" stroke="${ink}" stroke-width="4"/>
        <rect x="17" y="35" width="116" height="80" rx="6" fill="none" stroke="${ink}" stroke-width="1.4"/>
        <text x="75" y="56" text-anchor="middle" font-size="10" font-weight="700" letter-spacing="2" fill="${ink}">${country}</text>
        <text x="75" y="84" text-anchor="middle" font-size="26" font-weight="800" letter-spacing="2" fill="${ink}">${esc(s.iata)}</text>
        <text x="75" y="102" text-anchor="middle" font-size="8.5" font-weight="700" fill="${ink}">${city} · ${esc(date)}</text>`;
      break;
    case 2:
      body = `
        <ellipse cx="75" cy="75" rx="68" ry="50" fill="none" stroke="${ink}" stroke-width="4"/>
        <ellipse cx="75" cy="75" rx="60" ry="42" fill="none" stroke="${ink}" stroke-width="1.3" stroke-dasharray="3 3"/>
        <text x="75" y="58" text-anchor="middle" font-size="9" font-weight="800" letter-spacing="3" fill="${ink}">ADMITTED</text>
        <text x="75" y="83" text-anchor="middle" font-size="16" font-weight="800" letter-spacing="1" fill="${ink}">${city}</text>
        <text x="75" y="100" text-anchor="middle" font-size="8" font-weight="700" fill="${ink}">${esc(date)} · ${esc(s.iata)}</text>`;
      break;
    default:
      body = `
        <polygon points="75,8 133,40 133,110 75,142 17,110 17,40" fill="none" stroke="${ink}" stroke-width="4"/>
        <polygon points="75,18 124,45 124,105 75,132 26,105 26,45" fill="none" stroke="${ink}" stroke-width="1.3"/>
        <text x="75" y="52" text-anchor="middle" font-size="9" font-weight="800" letter-spacing="2" fill="${ink}">ENTRY</text>
        <text x="75" y="80" text-anchor="middle" font-size="24" font-weight="800" fill="${ink}">${esc(s.iata)}</text>
        <text x="75" y="96" text-anchor="middle" font-size="8" font-weight="700" fill="${ink}">${city}</text>
        <text x="75" y="110" text-anchor="middle" font-size="7.5" font-weight="700" fill="${ink}">${esc(date)}</text>`;
  }
  return `<svg class="stamp-svg" viewBox="0 0 150 150" width="${size}" height="${size}" style="transform:rotate(${s.rot}deg)" font-family="system-ui, -apple-system, Segoe UI, Roboto, sans-serif"><g filter="url(#ink-rough)" opacity="0.86">${body}</g></svg>`;
}

export const INK_FILTER = `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs><filter id="ink-rough" x="-10%" y="-10%" width="120%" height="120%"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="7" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="2.2"/><feComponentTransfer><feFuncA type="discrete" tableValues="0 1 1 1 0.85 1"/></feComponentTransfer></filter></defs></svg>`;

export function passportView(): HTMLElement {
  const d = store.data;
  const stamps = d.stamps.slice().sort((a, b) => a.date - b.date);
  const countries = new Set(stamps.map((s) => s.cc));
  const continents = new Set<string>();
  for (const code of d.stats.visited) {
    const a = AIRPORT_BY_IATA.get(code);
    if (a) continents.add(a.continent);
  }
  const metric = store.settings.units === "metric";
  const km = d.stats.km;
  const perPage = 6;
  const pages: Stamp[][] = [];
  for (let i = 0; i < Math.max(1, stamps.length); i += perPage) pages.push(stamps.slice(i, i + perPage));
  let spread = 0;
  const spreads = Math.ceil((pages.length + 1) / 2);

  const holder = h(
    "div",
    { class: "pp-page pp-holder" },
    h("div", { class: "pp-crest", html: iconSvg("globe", 40) }),
    h("div", { class: "pp-type" }, "PASSPORT · RED EYE"),
    h(
      "dl",
      { class: "pp-fields" },
      h("dt", null, "Holder"),
      h("dd", null, "Window seat passenger"),
      h("dt", null, "Flights"),
      h("dd", null, String(d.stats.flights)),
      h("dt", null, "Distance"),
      h("dd", null, metric ? `${Math.round(km).toLocaleString()} km` : `${Math.round(km / KM_PER_MILE).toLocaleString()} mi`),
      h("dt", null, "Time aloft"),
      h("dd", null, formatDuration(d.stats.sec)),
      h("dt", null, "Countries"),
      h("dd", null, String(countries.size)),
    ),
    h(
      "div",
      { class: "pp-continents" },
      ["NA", "SA", "EU", "AF", "AS", "OC"].map((c) => h("span", { class: continents.has(c) ? "on" : "" }, CONTINENT_NAMES[c])),
    ),
    h("div", { class: "pp-mrz" }, "P<REDEYE<<WINDOW<SEAT<<<<<<<<<<<<<<<<<<<<<", h("br"), `${String(d.stats.flights).padStart(4, "0")}<<${Math.round(km)}<<<<<<<<<<<<<<<<<<<<<<<<<<`),
  );

  const pageEl = (list: Stamp[] | undefined, n: number) => {
    const p = h("div", { class: "pp-page pp-stamps" }, h("span", { class: "pp-num" }, String(n)));
    if (!list || list.length === 0) {
      if (n === 1) p.append(h("div", { class: "pp-empty" }, "No stamps yet. Land somewhere to collect your first."));
      return p;
    }
    for (const s of list) {
      const st = h("div", { class: "pp-stamp", title: `${s.from} → ${s.iata} · ${AIRCRAFT[s.aircraft]?.short ?? ""} · ${s.flightNo}` });
      st.innerHTML = stampSvg(s, 128);
      p.append(st);
    }
    return p;
  };

  const book = h("div", { class: "pp-book" });
  const counter = h("span", { class: "pp-counter" });
  const prev = h("button", { type: "button", class: "icon-btn", "aria-label": "Previous pages", onclick: () => go(-1) }, icon("left", 18));
  const next = h("button", { type: "button", class: "icon-btn", "aria-label": "Next pages", onclick: () => go(1) }, icon("right", 18));
  const render = () => {
    clear(book);
    if (spread === 0) book.append(holder, pageEl(pages[0], 1));
    else book.append(pageEl(pages[spread * 2 - 1], spread * 2), pageEl(pages[spread * 2], spread * 2 + 1));
    counter.textContent = `${spread + 1} / ${spreads}`;
    prev.disabled = spread === 0;
    next.disabled = spread >= spreads - 1;
    book.classList.remove("flip");
    void book.offsetWidth;
    book.classList.add("flip");
  };
  const go = (dir: number) => {
    spread = Math.max(0, Math.min(spreads - 1, spread + dir));
    render();
  };
  render();
  const wrap = h("div", { class: "passport" }, book, h("div", { class: "pp-nav" }, prev, counter, next));
  wrap.insertAdjacentHTML("afterbegin", INK_FILTER);
  return wrap;
}

export function journalView(): HTMLElement {
  const photos = store.photos;
  const sighted = new Set(store.data.stats.sighted);
  const grid = h("div", { class: "jr-grid" });
  const lightbox = h("div", { class: "jr-lightbox" });
  const openPhoto = (p: Photo) => {
    clear(lightbox);
    lightbox.append(
      h("img", { src: p.img, alt: p.title }),
      h(
        "div",
        { class: "jr-lb-cap" },
        h("b", null, p.title),
        h("span", null, `${p.subtitle} · ${p.route} · ${new Date(p.takenAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}`),
        h(
          "div",
          { class: "jr-lb-actions" },
          h("a", { class: "btn ghost small", href: p.img, download: `red-eye-${p.title.replace(/\W+/g, "-").toLowerCase()}.jpg` }, h("span", { html: iconSvg("download", 16) }), "Save"),
          h(
            "button",
            {
              type: "button",
              class: "btn ghost small",
              onclick: () => {
                store.removePhoto(p.id);
                lightbox.classList.remove("open");
                renderGrid();
              },
            },
            h("span", { html: iconSvg("trash", 16) }),
            "Delete",
          ),
          h("button", { type: "button", class: "btn primary small", onclick: () => lightbox.classList.remove("open") }, "Close"),
        ),
      ),
    );
    lightbox.classList.add("open");
  };
  const renderGrid = () => {
    clear(grid);
    if (!store.photos.length) {
      grid.append(h("div", { class: "empty-note" }, "No photos yet. When a landmark drifts past your window, tap “Take photo”, or use the camera button any time."));
      return;
    }
    for (const p of store.photos) {
      grid.append(
        h(
          "button",
          { type: "button", class: "polaroid", onclick: () => openPhoto(p), style: { transform: `rotate(${((p.takenAt % 7) - 3) * 0.6}deg)` } },
          h("img", { src: p.img, alt: p.title, loading: "lazy" }),
          h("b", null, p.title),
          h("small", null, p.route),
        ),
      );
    }
  };
  renderGrid();

  const kinds: [string, string][] = [
    ["mountain", "Peaks"],
    ["volcano", "Volcanoes"],
    ["range", "Ranges"],
    ["desert", "Deserts"],
    ["ice", "Ice"],
    ["water", "Water"],
    ["canyon", "Canyons"],
    ["island", "Islands"],
    ["river", "Rivers"],
    ["forest", "Forests"],
    ["wonder", "Wonders"],
    ["city", "Cities"],
  ];
  const list = h("div", { class: "jr-sightings" });
  for (const [k, label] of kinds) {
    const items = LANDMARKS.filter((l) => l.kind === k);
    if (!items.length) continue;
    list.append(
      h(
        "div",
        { class: "jr-kind" },
        h("h4", null, label),
        h(
          "ul",
          null,
          items.map((l) => h("li", { class: sighted.has(l.id) ? "seen" : "", title: l.blurb }, h("span", { html: iconSvg(sighted.has(l.id) ? "check" : "eye", 14) }), l.name)),
        ),
      ),
    );
  }

  const tabs = h("div", { class: "seg jr-tabs" });
  const photosTab = h("button", { type: "button", class: "on" }, `Photos (${photos.length})`);
  const sightTab = h("button", { type: "button" }, `Sightings (${sighted.size}/${LANDMARKS.length})`);
  const body = h("div", { class: "jr-body" }, grid);
  photosTab.onclick = () => {
    photosTab.classList.add("on");
    sightTab.classList.remove("on");
    clear(body);
    body.append(grid);
  };
  sightTab.onclick = () => {
    sightTab.classList.add("on");
    photosTab.classList.remove("on");
    clear(body);
    body.append(list);
  };
  tabs.append(photosTab, sightTab);
  return h("div", { class: "journal" }, tabs, body, lightbox);
}

export function achievementsView(): HTMLElement {
  const got = store.data.achievements;
  const count = ACHIEVEMENTS.filter((a) => got[a.id]).length;
  return h(
    "div",
    { class: "achievements" },
    h("p", { class: "ach-count" }, `${count} of ${ACHIEVEMENTS.length} unlocked`),
    h(
      "div",
      { class: "ach-grid" },
      ACHIEVEMENTS.map((a) =>
        h(
          "div",
          { class: `ach${got[a.id] ? " got" : ""}` },
          h("div", { class: "ach-ico", html: iconSvg(got[a.id] ? a.icon : "lock", 24) }),
          h("b", null, a.title),
          h("span", null, a.desc),
          got[a.id] ? h("small", null, new Date(got[a.id]).toLocaleDateString(undefined, { dateStyle: "medium" })) : null,
        ),
      ),
    ),
  );
}

export function settingsView(onChange: () => void, onReset: () => void): HTMLElement {
  const s = store.settings;
  const row = (label: string, hint: string, control: HTMLElement) =>
    h("div", { class: "set-row" }, h("div", { class: "set-text" }, h("b", null, label), hint ? h("small", null, hint) : null), control);
  const toggle = (key: "chimes" | "captainVoice" | "ifeAutoCycle" | "hour12" | "announcements") => {
    const b = h("button", { type: "button", class: `switch${s[key] ? " on" : ""}`, role: "switch", "aria-checked": String(!!s[key]) }, h("i"));
    b.onclick = () => {
      store.updateSettings({ [key]: !store.settings[key] });
      b.classList.toggle("on", !!store.settings[key]);
      b.setAttribute("aria-checked", String(!!store.settings[key]));
      onChange();
    };
    return b;
  };
  const seg = <T extends string>(key: "units" | "quality", opts: [T, string][]) => {
    const wrap = h("div", { class: "seg small" });
    for (const [v, label] of opts) {
      const b = h("button", { type: "button", class: (s[key] as string) === v ? "on" : "" }, label);
      b.onclick = () => {
        store.updateSettings({ [key]: v } as never);
        wrap.querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b));
        onChange();
      };
      wrap.append(b);
    }
    return wrap;
  };
  const vol = h("input", { type: "range", min: "0", max: "1", step: "0.01", value: String(s.volume), class: "vol-range" });
  vol.addEventListener("input", () => {
    store.settings.volume = Number(vol.value);
    onChange();
  });
  vol.addEventListener("change", () => store.save());
  const tier = detectTier();
  const tierName = { lite: "Lite", balanced: "Balanced", high: "High" }[tier];

  const resetBtn = h("button", { type: "button", class: "btn ghost small danger" }, "Reset all progress");
  resetBtn.onclick = () => {
    if (resetBtn.dataset.armed) {
      onReset();
      resetBtn.textContent = "Progress cleared";
      resetBtn.disabled = true;
    } else {
      resetBtn.dataset.armed = "1";
      resetBtn.textContent = "Tap again to erase everything";
    }
  };

  const keys: [string, string][] = [
    ["Space", "Pause / resume"],
    ["1 – 5", "Time speed 1× to 1000×"],
    ["S", "Switch window side"],
    ["W", "Shade / dimmer"],
    ["I", "Seatback screen"],
    ["P", "Take a photo"],
    ["N", "Nap"],
    ["L", "Lean in"],
    ["R", "Reading light"],
    ["H", "Hide the interface"],
  ];

  return h(
    "div",
    { class: "settings" },
    h("h3", null, "Sound"),
    row("Volume", "Cabin hum, air and chimes", vol),
    row("Cabin chimes", "Soft bing-bongs now and then", toggle("chimes")),
    row("Crew announcements", "Captain and cabin crew messages", toggle("announcements")),
    row("Read announcements aloud", "Uses your browser's voice", toggle("captainVoice")),
    h("h3", null, "Display"),
    row("Units", "", seg<"metric" | "imperial">("units", [["metric", "Metric"], ["imperial", "Imperial"]])),
    row("12-hour clock", "", toggle("hour12")),
    row("Seatback auto-cycle", "Rotate map, info and route views", toggle("ifeAutoCycle")),
    row(
      "Graphics quality",
      `Auto picks ${tierName} for this device. Lite skips 3D cities and caps at 30 fps.`,
      seg<Quality>("quality", [["auto", "Auto"], ["lite", "Lite"], ["balanced", "Balanced"], ["high", "High"]]),
    ),
    h("h3", null, "Keyboard"),
    h("div", { class: "keys" }, keys.map(([k, d]) => h("div", null, h("kbd", null, k), h("span", null, d)))),
    h("h3", null, "Data"),
    row("Progress", "Passport, journal and achievements live in this browser", resetBtn),
    h(
      "p",
      { class: "credits-note" },
      "Earth imagery and terrain by Cesium ion, Bing Maps and Google Photorealistic 3D Tiles. Airports from OurAirports (public domain). Coastlines from Natural Earth. Night lights from NASA Black Marble.",
    ),
  );
}

export interface ArrivalInfo {
  stamp: Stamp;
  distanceKm: number;
  durationSec: number;
  photos: number;
  sighted: number;
  meals: number;
  unlocked: string[];
  localTime: string;
  localDay: string;
}

export function arrivalView(a: ArrivalInfo, actions: { next: () => void; passport: () => void; stay: () => void }): HTMLElement {
  const metric = store.settings.units === "metric";
  const stampEl = h("div", { class: "arr-stamp" });
  stampEl.innerHTML = INK_FILTER + stampSvg(a.stamp, 190);
  const stat = (label: string, v: string) => h("div", { class: "arr-stat" }, h("b", null, v), h("span", null, label));
  return h(
    "div",
    { class: "arrival" },
    h("div", { class: "arr-kicker" }, "Welcome to"),
    h("div", { class: "arr-city" }, a.stamp.city),
    h("div", { class: "arr-time" }, `Local time ${a.localTime} · ${a.localDay}`),
    stampEl,
    h(
      "div",
      { class: "arr-stats" },
      stat("flown", metric ? `${Math.round(a.distanceKm).toLocaleString()} km` : `${Math.round(a.distanceKm / KM_PER_MILE).toLocaleString()} mi`),
      stat("in the air", formatDuration(a.durationSec)),
      stat("landmarks", String(a.sighted)),
      stat("photos", String(a.photos)),
      stat("meals", String(a.meals)),
    ),
    a.unlocked.length
      ? h(
          "div",
          { class: "arr-ach" },
          a.unlocked.map((id) => {
            const def = ACHIEVEMENTS.find((x) => x.id === id);
            return def ? h("span", { class: "arr-badge" }, h("span", { html: iconSvg(def.icon, 16) }), def.title) : null;
          }),
        )
      : null,
    h(
      "div",
      { class: "arr-actions" },
      h("button", { type: "button", class: "btn ghost", onclick: actions.stay }, "Stay a while"),
      h("button", { type: "button", class: "btn ghost", onclick: actions.passport }, h("span", { html: iconSvg("passport", 16) }), "Passport"),
      h("button", { type: "button", class: "btn primary", onclick: actions.next }, `Fly on from ${a.stamp.iata}`, h("span", { html: iconSvg("right", 16) })),
    ),
  );
}

export interface PassInfo {
  flightNo: string;
  fromCode: string;
  fromCity: string;
  toCode: string;
  toCity: string;
  date: string;
  boarding: string;
  departs: string;
  gate: string;
  seat: string;
  group: string;
  aircraft: string;
  duration: string;
}

export function boardingPassView(p: PassInfo, onBoard: () => void): HTMLElement {
  const field = (label: string, value: string, cls = "") => h("div", { class: `bp-field ${cls}` }, h("span", null, label), h("b", null, value));
  const bars = Array.from({ length: 46 }, (_, i) => `<i style="width:${1 + ((i * 7919 + p.flightNo.charCodeAt(2) * 31) % 4)}px"></i>`).join("");
  return h(
    "div",
    { class: "bp" },
    h(
      "div",
      { class: "bp-main" },
      h("div", { class: "bp-head" }, h("span", { class: "bp-airline" }, h("i", { class: "beacon small" }), "RED EYE AIR"), h("span", { class: "bp-class" }, "Boarding pass · Economy")),
      h(
        "div",
        { class: "bp-route" },
        h("div", null, h("b", null, p.fromCode), h("span", null, p.fromCity)),
        h("div", { class: "bp-plane", html: iconSvg("plane", 26) }),
        h("div", { class: "right" }, h("b", null, p.toCode), h("span", null, p.toCity)),
      ),
      h(
        "div",
        { class: "bp-grid" },
        field("Passenger", "WINDOW SEAT", "wide"),
        field("Flight", p.flightNo),
        field("Date", p.date),
        field("Boarding", p.boarding),
        field("Departs", p.departs),
        field("Gate", p.gate),
        field("Seat", p.seat, "accent"),
        field("Group", p.group),
        field("Aircraft", p.aircraft),
        field("Duration", p.duration),
      ),
    ),
    h(
      "div",
      { class: "bp-stub" },
      h("div", { class: "bp-seat" }, h("span", null, "Seat"), h("b", null, p.seat)),
      h("div", { class: "bp-barcode", html: bars }),
      h("button", { type: "button", class: "btn primary", onclick: onBoard }, "Board", h("span", { html: iconSvg("right", 16) })),
    ),
  );
}
