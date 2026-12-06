import { h, clear } from "./dom";
import { iconSvg } from "./icons";

export interface PromptAction {
  label: string;
  primary?: boolean;
  icon?: string;
  fn: () => void;
  keepOpen?: boolean;
}

export interface PromptSpec {
  id: string;
  icon: string;
  kicker?: string;
  title: string;
  body?: string;
  actions?: PromptAction[];
  timeoutMs?: number;
  className?: string;
}

export interface PromptHandle {
  close: () => void;
  setBody: (text: string) => void;
  el: HTMLElement;
}

export class Notifier {
  readonly el: HTMLElement;
  private toasts: HTMLElement;
  private prompts: HTMLElement;
  private pa: HTMLElement;
  private paTimer = 0;
  private open = new Map<string, PromptHandle>();
  speak = false;

  constructor() {
    this.toasts = h("div", { class: "toasts" });
    this.prompts = h("div", { class: "prompts" });
    this.pa = h("div", { class: "pa" });
    this.el = h("div", { class: "notify" }, this.toasts, this.prompts, this.pa);
  }

  toast(iconName: string, title: string, body = "", kicker = "Achievement unlocked"): void {
    const t = h(
      "div",
      { class: "toast" },
      h("div", { class: "toast-ico", html: iconSvg(iconName, 22) }),
      h("div", { class: "toast-text" }, h("small", null, kicker), h("b", null, title), body ? h("span", null, body) : null),
    );
    this.toasts.append(t);
    requestAnimationFrame(() => t.classList.add("show"));
    setTimeout(() => {
      t.classList.remove("show");
      setTimeout(() => t.remove(), 600);
    }, 5600);
  }

  announce(text: string, from = "Captain"): void {
    clear(this.pa);
    this.pa.append(h("div", { class: "pa-from", html: `${iconSvg("bell", 14)}<span>${from}</span>` }), h("div", { class: "pa-text" }, text));
    this.pa.classList.add("show");
    window.clearTimeout(this.paTimer);
    const ms = Math.min(14000, 4500 + text.length * 55);
    this.paTimer = window.setTimeout(() => this.pa.classList.remove("show"), ms);
    if (this.speak && "speechSynthesis" in window) {
      try {
        const u = new SpeechSynthesisUtterance(text);
        u.rate = 0.95;
        u.pitch = from === "Captain" ? 0.85 : 1.1;
        u.volume = 0.8;
        window.speechSynthesis.cancel();
        window.speechSynthesis.speak(u);
      } catch {
      }
    }
  }

  prompt(spec: PromptSpec): PromptHandle {
    this.open.get(spec.id)?.close();
    const body = h("p", null, spec.body ?? "");
    const actions = h("div", { class: "prompt-actions" });
    const el = h(
      "div",
      { class: `prompt ${spec.className ?? ""}` },
      h("div", { class: "prompt-ico", html: iconSvg(spec.icon, 22) }),
      h(
        "div",
        { class: "prompt-main" },
        spec.kicker ? h("small", null, spec.kicker) : null,
        h("b", null, spec.title),
        body,
        actions,
      ),
      h("button", { type: "button", class: "prompt-x", "aria-label": "Dismiss", onclick: () => handle.close(), html: iconSvg("x", 14) }),
    );
    let timer = 0;
    const handle: PromptHandle = {
      el,
      close: () => {
        window.clearTimeout(timer);
        if (this.open.get(spec.id) === handle) this.open.delete(spec.id);
        el.classList.remove("show");
        setTimeout(() => el.remove(), 500);
      },
      setBody: (text: string) => {
        if (body.textContent !== text) body.textContent = text;
      },
    };
    for (const a of spec.actions ?? []) {
      actions.append(
        h(
          "button",
          {
            type: "button",
            class: `btn small ${a.primary ? "primary" : "ghost"}`,
            onclick: () => {
              a.fn();
              if (!a.keepOpen) handle.close();
            },
          },
          a.icon ? h("span", { html: iconSvg(a.icon, 16) }) : null,
          a.label,
        ),
      );
    }
    if (!spec.body) body.remove();
    this.prompts.append(el);
    requestAnimationFrame(() => el.classList.add("show"));
    if (spec.timeoutMs) timer = window.setTimeout(() => handle.close(), spec.timeoutMs);
    this.open.set(spec.id, handle);
    return handle;
  }

  isOpen(id: string): boolean {
    return this.open.has(id);
  }

  close(id: string): void {
    this.open.get(id)?.close();
  }

  closePrompts(): void {
    for (const p of [...this.open.values()]) p.close();
  }

  closeAll(): void {
    this.closePrompts();
    this.pa.classList.remove("show");
  }
}
