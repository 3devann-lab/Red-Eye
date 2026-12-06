import { searchAirports, type Airport } from "../data/airports";
import { h, clear } from "./dom";

export class AirportPicker {
  readonly el: HTMLDivElement;
  private input: HTMLInputElement;
  private list: HTMLUListElement;
  private display: HTMLButtonElement;
  private results: Airport[] = [];
  private active = 0;
  value: Airport | null = null;

  constructor(
    private label: string,
    private onPick: (a: Airport) => void,
  ) {
    this.display = h("button", { class: "ap-display", type: "button", onclick: () => this.open() });
    this.input = h("input", {
      class: "ap-input",
      type: "text",
      placeholder: "City, airport or code",
      autocomplete: "off",
      spellcheck: "false",
      "aria-label": `${label} airport`,
    });
    this.list = h("ul", { class: "ap-list", role: "listbox" });
    this.el = h("div", { class: "ap" }, h("div", { class: "ap-label" }, label), this.display, this.input, this.list);

    this.input.addEventListener("input", () => this.search());
    this.input.addEventListener("keydown", (e) => this.key(e));
    this.input.addEventListener("blur", () => setTimeout(() => this.close(), 160));
    this.render();
  }

  set(a: Airport | null, emit = false): void {
    this.value = a;
    this.render();
    if (a && emit) this.onPick(a);
  }

  private render(): void {
    clear(this.display);
    const a = this.value;
    if (!a) {
      this.display.append(h("span", { class: "ap-code ap-empty" }, "···"), h("span", { class: "ap-city" }, `Choose ${this.label.toLowerCase()}`));
      return;
    }
    this.display.append(
      h("span", { class: "ap-code" }, a.iata),
      h("span", { class: "ap-meta" }, h("span", { class: "ap-city" }, a.city), h("span", { class: "ap-name" }, `${a.name} · ${a.country}`)),
    );
  }

  open(): void {
    this.el.classList.add("open");
    this.input.value = "";
    this.search();
    this.input.focus();
  }

  private close(): void {
    this.el.classList.remove("open");
  }

  private search(): void {
    this.results = searchAirports(this.input.value, 8);
    this.active = 0;
    this.renderList();
  }

  private renderList(): void {
    clear(this.list);
    if (!this.results.length) {
      this.list.append(h("li", { class: "ap-none" }, "No airports found. Try a city or a 3-letter code."));
      return;
    }
    this.results.forEach((a, i) => {
      const li = h(
        "li",
        {
          class: `ap-item${i === this.active ? " active" : ""}`,
          role: "option",
          onmousedown: (e: Event) => {
            e.preventDefault();
            this.choose(a);
          },
          onmouseenter: () => {
            this.active = i;
            this.highlight();
          },
        },
        h("span", { class: "ap-item-code" }, a.iata),
        h("span", { class: "ap-item-text" }, h("b", null, a.city), h("small", null, `${a.name} · ${a.country}`)),
      );
      this.list.append(li);
    });
  }

  private highlight(): void {
    Array.from(this.list.children).forEach((c, i) => c.classList.toggle("active", i === this.active));
    (this.list.children[this.active] as HTMLElement | undefined)?.scrollIntoView({ block: "nearest" });
  }

  private key(e: KeyboardEvent): void {
    if (e.key === "ArrowDown") {
      this.active = Math.min(this.results.length - 1, this.active + 1);
      this.highlight();
      e.preventDefault();
    } else if (e.key === "ArrowUp") {
      this.active = Math.max(0, this.active - 1);
      this.highlight();
      e.preventDefault();
    } else if (e.key === "Enter") {
      const a = this.results[this.active];
      if (a) this.choose(a);
      e.preventDefault();
    } else if (e.key === "Escape") {
      this.input.blur();
      this.close();
    }
  }

  private choose(a: Airport): void {
    this.set(a, true);
    this.input.blur();
    this.close();
  }
}
