import type { Quality } from "../state/store";

export type Tier = "lite" | "balanced" | "high";

export interface QualityPreset {
  tier: Tier;
  tiles3d: "always" | "low" | "never";
  tilesetSSE: number;
  globeSSE: number;
  maxPixelRatio: number;
  minScale: number;
  fpsCap: number;
  msaa: number;
  fxaa: boolean;
  waterMask: boolean;
  tileCacheSize: number;
  cacheBytes: number;
  perFragmentSky: boolean;
  ifeFps: number;
}

export const PRESETS: Record<Tier, QualityPreset> = {
  lite: {
    tier: "lite",
    tiles3d: "never",
    tilesetSSE: 32,
    globeSSE: 4,
    maxPixelRatio: 0.8,
    minScale: 0.5,
    fpsCap: 30,
    msaa: 1,
    fxaa: false,
    waterMask: false,
    tileCacheSize: 60,
    cacheBytes: 128 * 1024 * 1024,
    perFragmentSky: false,
    ifeFps: 3,
  },
  balanced: {
    tier: "balanced",
    tiles3d: "low",
    tilesetSSE: 20,
    globeSSE: 2.5,
    maxPixelRatio: 1,
    minScale: 0.6,
    fpsCap: 45,
    msaa: 1,
    fxaa: true,
    waterMask: true,
    tileCacheSize: 120,
    cacheBytes: 256 * 1024 * 1024,
    perFragmentSky: false,
    ifeFps: 5,
  },
  high: {
    tier: "high",
    tiles3d: "always",
    tilesetSSE: 12,
    globeSSE: 1.6,
    maxPixelRatio: 1.5,
    minScale: 0.7,
    fpsCap: 60,
    msaa: 4,
    fxaa: true,
    waterMask: true,
    tileCacheSize: 200,
    cacheBytes: 640 * 1024 * 1024,
    perFragmentSky: true,
    ifeFps: 8,
  },
};

function gpuRenderer(): string {
  try {
    const c = document.createElement("canvas");
    const gl = (c.getContext("webgl") || c.getContext("experimental-webgl")) as WebGLRenderingContext | null;
    if (!gl) return "none";
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    const r = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return String(r || "");
  } catch {
    return "";
  }
}

let detected: Tier | null = null;

export function detectTier(): Tier {
  if (detected) return detected;
  const ua = navigator.userAgent;
  const cores = navigator.hardwareConcurrency || 4;
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8;
  const gpu = gpuRenderer().toLowerCase();
  let tier: Tier = "balanced";
  if (/xbox|playstation|nintendo|smart-tv|smarttv|tizen|webos/i.test(ua)) tier = "lite";
  else if (/swiftshader|llvmpipe|software|microsoft basic/i.test(gpu) || gpu === "none") tier = "lite";
  else if (mem <= 4 || cores <= 4) tier = "lite";
  else if (/cros/i.test(ua)) tier = cores >= 8 && mem >= 8 ? "balanced" : "lite";
  else if (/android|iphone|ipad|mobile/i.test(ua)) tier = "balanced";
  else if (/nvidia|geforce|rtx|radeon rx|apple m\d|apple gpu/i.test(gpu) && cores >= 8) tier = "high";
  detected = tier;
  return tier;
}

export function resolvePreset(q: Quality): QualityPreset {
  return PRESETS[q === "auto" ? detectTier() : q];
}

export class AdaptiveResolution {
  scale = 1;
  private acc = 0;
  private frames = 0;
  private cooldown = 0;

  constructor(private preset: QualityPreset) {}

  setPreset(p: QualityPreset): void {
    this.preset = p;
    this.scale = Math.min(this.scale, 1);
  }

  sample(frameMs: number, now: number): boolean {
    this.acc += frameMs;
    this.frames++;
    if (this.acc < 2000 || now < this.cooldown) return false;
    const fps = (this.frames * 1000) / this.acc;
    this.acc = 0;
    this.frames = 0;
    const target = this.preset.fpsCap;
    const before = this.scale;
    if (fps < target * 0.72 && this.scale > this.preset.minScale) {
      this.scale = Math.max(this.preset.minScale, this.scale - 0.1);
      this.cooldown = now + 2500;
    } else if (fps > target * 0.93 && this.scale < 1) {
      this.scale = Math.min(1, this.scale + 0.05);
      this.cooldown = now + 5000;
    }
    return before !== this.scale;
  }
}
