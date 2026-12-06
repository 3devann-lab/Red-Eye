import { geoCircle, geoGraticule10, geoInterpolate, type GeoPath, type GeoProjection } from "d3-geo";
import type { FeatureCollection, MultiLineString } from "geojson";
import { subsolarPoint } from "../sim/sun";
import type { LatLon } from "../sim/geo";

export interface MapStyle {
  ocean: [string, string];
  land: string;
  landStroke: string;
  border: string;
  graticule: string;
  night: string;
  route: string;
  routeFlown: string;
  label: string;
  labelShadow: string;
}

export const IFE_STYLE: MapStyle = {
  ocean: ["#12395f", "#0a2340"],
  land: "#3f5f4b",
  landStroke: "rgba(180, 222, 196, 0.4)",
  border: "rgba(255, 255, 255, 0.16)",
  graticule: "rgba(255, 255, 255, 0.05)",
  night: "rgba(2, 6, 20, 0.17)",
  route: "rgba(255, 255, 255, 0.55)",
  routeFlown: "#ffcf7a",
  label: "#eef3ff",
  labelShadow: "rgba(0, 0, 0, 0.75)",
};

export const PREVIEW_STYLE: MapStyle = {
  ocean: ["#163a63", "#0a1d36"],
  land: "#34503f",
  landStroke: "rgba(190, 230, 200, 0.35)",
  border: "rgba(255, 255, 255, 0.1)",
  graticule: "rgba(255, 255, 255, 0.06)",
  night: "rgba(3, 6, 24, 0.21)",
  route: "#ffcf7a",
  routeFlown: "#ffcf7a",
  label: "#ffffff",
  labelShadow: "rgba(0, 0, 0, 0.8)",
};

const graticule = geoGraticule10();

export function drawSphere(ctx: CanvasRenderingContext2D, path: GeoPath, proj: GeoProjection, style: MapStyle): void {
  const [cx, cy] = proj.translate();
  const r = proj.scale();
  const g = ctx.createRadialGradient(cx - r * 0.35, cy - r * 0.4, r * 0.1, cx, cy, r * 1.05);
  g.addColorStop(0, style.ocean[0]);
  g.addColorStop(1, style.ocean[1]);
  ctx.beginPath();
  path({ type: "Sphere" });
  ctx.fillStyle = g;
  ctx.fill();
}

export function drawFlatOcean(ctx: CanvasRenderingContext2D, w: number, h: number, style: MapStyle): void {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, style.ocean[0]);
  g.addColorStop(1, style.ocean[1]);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}

export function drawGraticule(ctx: CanvasRenderingContext2D, path: GeoPath, style: MapStyle): void {
  ctx.beginPath();
  path(graticule);
  ctx.strokeStyle = style.graticule;
  ctx.lineWidth = 1;
  ctx.stroke();
}

export function drawLand(
  ctx: CanvasRenderingContext2D,
  path: GeoPath,
  land: FeatureCollection,
  borders: MultiLineString | null,
  style: MapStyle,
): void {
  ctx.beginPath();
  path(land);
  ctx.fillStyle = style.land;
  ctx.fill();
  ctx.strokeStyle = style.landStroke;
  ctx.lineWidth = 0.8;
  ctx.stroke();
  if (borders) {
    ctx.beginPath();
    path(borders);
    ctx.strokeStyle = style.border;
    ctx.lineWidth = 0.7;
    ctx.stroke();
  }
}

export function drawNight(ctx: CanvasRenderingContext2D, path: GeoPath, utcMs: number, style: MapStyle): void {
  const sun = subsolarPoint(utcMs);
  const anti: [number, number] = [sun.lon + 180, -sun.lat];
  ctx.fillStyle = style.night;
  for (const r of [96, 90, 84, 78]) {
    ctx.beginPath();
    path(geoCircle().center(anti).radius(r).precision(3)());
    ctx.fill();
  }
}

export function routeLine(a: LatLon, b: LatLon, from = 0, to = 1, n = 96) {
  const interp = geoInterpolate([a.lon, a.lat], [b.lon, b.lat]);
  const coords: [number, number][] = [];
  const steps = Math.max(2, Math.ceil(n * (to - from)));
  for (let i = 0; i <= steps; i++) coords.push(interp(from + ((to - from) * i) / steps) as [number, number]);
  return { type: "LineString" as const, coordinates: coords };
}

export function drawRoute(
  ctx: CanvasRenderingContext2D,
  path: GeoPath,
  a: LatLon,
  b: LatLon,
  flown: number,
  style: MapStyle,
  width = 2,
  dashOffset = 0,
): void {
  ctx.save();
  ctx.lineCap = "round";
  if (flown < 1) {
    ctx.beginPath();
    path(routeLine(a, b, flown, 1));
    ctx.setLineDash([width * 2.5, width * 2.5]);
    ctx.lineDashOffset = dashOffset;
    ctx.strokeStyle = style.route;
    ctx.lineWidth = width;
    ctx.stroke();
  }
  if (flown > 0) {
    ctx.setLineDash([]);
    ctx.beginPath();
    path(routeLine(a, b, 0, flown));
    ctx.strokeStyle = style.routeFlown;
    ctx.lineWidth = width + 0.6;
    ctx.shadowColor = style.routeFlown;
    ctx.shadowBlur = 6;
    ctx.stroke();
  }
  ctx.restore();
}

export function drawPlane(ctx: CanvasRenderingContext2D, x: number, y: number, angle: number, size: number, color = "#ffffff"): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  const s = size / 24;
  ctx.scale(s, s);
  ctx.beginPath();
  ctx.moveTo(0, -11);
  ctx.bezierCurveTo(1.3, -11, 1.6, -9, 1.6, -7);
  ctx.lineTo(1.6, -2.5);
  ctx.lineTo(11, 3);
  ctx.lineTo(11, 5.2);
  ctx.lineTo(1.6, 2.4);
  ctx.lineTo(1.4, 7.6);
  ctx.lineTo(4.4, 9.8);
  ctx.lineTo(4.4, 11.4);
  ctx.lineTo(0, 10.2);
  ctx.lineTo(-4.4, 11.4);
  ctx.lineTo(-4.4, 9.8);
  ctx.lineTo(-1.4, 7.6);
  ctx.lineTo(-1.6, 2.4);
  ctx.lineTo(-11, 5.2);
  ctx.lineTo(-11, 3);
  ctx.lineTo(-1.6, -2.5);
  ctx.lineTo(-1.6, -7);
  ctx.bezierCurveTo(-1.6, -9, -1.3, -11, 0, -11);
  ctx.closePath();
  ctx.shadowColor = "rgba(0,0,0,0.6)";
  ctx.shadowBlur = 8;
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

export function drawDot(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string, ring = "rgba(255,255,255,0.9)"): void {
  ctx.beginPath();
  ctx.arc(x, y, r + 1.6, 0, Math.PI * 2);
  ctx.fillStyle = ring;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
}

export function drawLabel(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  style: MapStyle,
  font: string,
  align: CanvasTextAlign = "left",
): void {
  ctx.font = font;
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  ctx.lineWidth = 3;
  ctx.strokeStyle = style.labelShadow;
  ctx.lineJoin = "round";
  ctx.strokeText(text, x, y);
  ctx.fillStyle = style.label;
  ctx.fillText(text, x, y);
}

export function fitCanvas(canvas: HTMLCanvasElement, maxDpr = 2): { w: number; h: number; dpr: number } {
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
  const w = Math.max(1, Math.round(rect.width));
  const h = Math.max(1, Math.round(rect.height));
  const pw = Math.round(w * dpr);
  const ph = Math.round(h * dpr);
  if (canvas.width !== pw || canvas.height !== ph) {
    canvas.width = pw;
    canvas.height = ph;
  }
  return { w, h, dpr };
}
