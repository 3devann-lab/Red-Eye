import { geoOrthographic, geoPath, geoDistance, geoInterpolate } from "d3-geo";
import type { Airport } from "../data/airports";
import { slerp, centralAngle, RAD } from "../sim/geo";
import { BORDERS_110, LAND_110 } from "./mapdata";
import { drawDot, drawGraticule, drawLabel, drawLand, drawNight, drawPlane, drawRoute, drawSphere, fitCanvas, PREVIEW_STYLE } from "./mapRender";

export class GlobePreview {
  readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private proj = geoOrthographic().clipAngle(90).precision(0.6);
  private origin: Airport | null = null;
  private dest: Airport | null = null;
  private utc = Date.now();
  private rot: [number, number] = [-20, -25];
  private rotTarget: [number, number] = [-20, -25];
  private zoom = 1;
  private zoomTarget = 1;
  private raf = 0;
  private last = 0;
  private t0 = performance.now();
  private running = false;

  constructor() {
    this.canvas = document.createElement("canvas");
    this.canvas.className = "globe-preview";
    this.ctx = this.canvas.getContext("2d")!;
  }

  setRoute(origin: Airport | null, dest: Airport | null, utc: number): void {
    this.origin = origin;
    this.dest = dest;
    this.utc = utc;
    let center = origin ?? dest;
    let zoom = 1;
    if (origin && dest) {
      center = { ...origin, ...slerp(origin, dest, 0.5) } as Airport;
      const half = (centralAngle(origin, dest) * RAD) / 2 + 9;
      zoom = half < 80 ? Math.min(3.2, 0.92 / Math.sin((half * Math.PI) / 180)) : 1;
    }
    if (center) this.rotTarget = [-center.lon, -Math.max(-60, Math.min(60, center.lat))];
    this.zoomTarget = Math.max(1, zoom);
    this.t0 = performance.now();
  }

  setTime(utc: number): void {
    this.utc = utc;
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    const loop = (now: number) => {
      if (!this.running) return;
      this.raf = requestAnimationFrame(loop);
      if (now - this.last < 33) return;
      const dt = Math.min(0.1, (now - this.last) / 1000);
      this.last = now;
      this.step(dt);
      this.draw(now);
    };
    this.raf = requestAnimationFrame(loop);
  }

  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.raf);
  }

  private step(dt: number): void {
    const k = 1 - Math.exp(-dt * 3.2);
    let dLon = this.rotTarget[0] - this.rot[0];
    if (dLon > 180) dLon -= 360;
    if (dLon < -180) dLon += 360;
    this.rot[0] += dLon * k;
    this.rot[1] += (this.rotTarget[1] - this.rot[1]) * k;
    this.zoom += (this.zoomTarget - this.zoom) * k;
    if (!this.origin && !this.dest) this.rotTarget[0] -= dt * 4;
  }

  private draw(now: number): void {
    const { w, h, dpr } = fitCanvas(this.canvas);
    const ctx = this.ctx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const r = Math.min(w, h) / 2 - 18;
    const R = r * this.zoom;
    const disk = Math.min(R, r);
    const halo = ctx.createRadialGradient(w / 2, h / 2, disk * 0.92, w / 2, h / 2, disk * 1.14);
    halo.addColorStop(0, "rgba(110, 170, 255, 0.28)");
    halo.addColorStop(0.45, "rgba(110, 170, 255, 0.1)");
    halo.addColorStop(1, "rgba(110, 170, 255, 0)");
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, w, h);
    this.proj
      .translate([w / 2, h / 2])
      .scale(r * this.zoom)
      .rotate([this.rot[0], this.rot[1], 0]);
    const path = geoPath(this.proj, ctx);
    const style = PREVIEW_STYLE;

    ctx.save();
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, disk, 0, Math.PI * 2);
    ctx.clip();
    drawSphere(ctx, path, this.proj, style);
    drawGraticule(ctx, path, style);
    drawLand(ctx, path, LAND_110, BORDERS_110, style);
    drawNight(ctx, path, this.utc, style);
    ctx.restore();

    ctx.beginPath();
    ctx.arc(w / 2, h / 2, disk, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(140, 190, 255, 0.35)";
    ctx.lineWidth = 1.2;
    ctx.stroke();

    const center: [number, number] = [-this.rot[0], -this.rot[1]];
    const visible = (lon: number, lat: number) => {
      if (geoDistance([lon, lat], center) >= Math.PI / 2 - 0.02) return false;
      const q = this.proj([lon, lat]);
      return !!q && Math.hypot(q[0] - w / 2, q[1] - h / 2) < disk - 4;
    };
    const { origin, dest } = this;

    if (origin && dest) {
      const dash = -((now - this.t0) / 60) % 40;
      ctx.save();
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, disk, 0, Math.PI * 2);
      ctx.clip();
      drawRoute(ctx, path, origin, dest, 0, style, 2.2, dash);
      ctx.restore();
      const cycle = 7000;
      const f = ((now - this.t0) % cycle) / cycle;
      const interp = geoInterpolate([origin.lon, origin.lat], [dest.lon, dest.lat]);
      const p = interp(f);
      const p2 = interp(Math.min(1, f + 0.01));
      if (visible(p[0], p[1])) {
        const a = this.proj(p as [number, number]);
        const b = this.proj(p2 as [number, number]);
        if (a && b) drawPlane(ctx, a[0], a[1], Math.atan2(b[1] - a[1], b[0] - a[0]) + Math.PI / 2, 16, "#ffffff");
      }
    }

    const font = "600 12px system-ui, -apple-system, Segoe UI, Roboto, sans-serif";
    for (const [ap, color] of [
      [origin, "#7fd3ff"],
      [dest, "#ffcf7a"],
    ] as const) {
      if (!ap || !visible(ap.lon, ap.lat)) continue;
      const p = this.proj([ap.lon, ap.lat]);
      if (!p) continue;
      drawDot(ctx, p[0], p[1], 3.5, color);
      const right = p[0] < w * 0.72;
      drawLabel(ctx, ap.iata, p[0] + (right ? 9 : -9), p[1] - 1, style, font, right ? "left" : "right");
    }
  }
}
