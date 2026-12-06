import * as Cesium from "cesium";
import "cesium/Build/Cesium/Widgets/CesiumWidget/CesiumWidget.css";
import { AdaptiveResolution, type QualityPreset } from "./quality";

export type RenderMode = "tiles" | "globe";

export interface WorldStatus {
  imagery: "ion" | "offline";
  tiles: "loading" | "ready" | "failed" | "off";
  mode: RenderMode;
}

const ION_TOKEN = (import.meta.env.VITE_CESIUM_ION_TOKEN as string | undefined)?.trim();
const GOOGLE_KEY = (import.meta.env.VITE_GOOGLE_MAPS_KEY as string | undefined)?.trim();

const NIGHT_SHADER = `
void fragmentMain(FragmentInput fsInput, inout czm_modelMaterial material) {
  vec3 up = normalize(fsInput.attributes.positionWC);
  vec3 sunDir = normalize(czm_sunPositionWC);
  float d = dot(up, sunDir);
  float day = smoothstep(-0.10, 0.16, d);
  float golden = smoothstep(-0.06, 0.03, d) * (1.0 - smoothstep(0.04, 0.22, d));
  vec3 c = material.diffuse;
  c *= mix(vec3(1.0), vec3(1.08, 0.78, 0.56), golden * 0.75);
  c = mix(c * vec3(0.035, 0.045, 0.08), c, day);
  material.diffuse = c;
}
`;

export class WorldView {
  readonly widget: Cesium.CesiumWidget;
  readonly scene: Cesium.Scene;
  readonly camera: Cesium.Camera;
  preset: QualityPreset;
  status: WorldStatus = { imagery: "ion", tiles: "off", mode: "globe" };
  tileset: Cesium.Cesium3DTileset | null = null;
  visible = true;
  onStatus: ((s: WorldStatus) => void) | null = null;

  private julian = new Cesium.JulianDate();
  private adaptive: AdaptiveResolution;
  private lastRender = 0;
  private fadeCanvas: HTMLCanvasElement;
  private fadeTimer = 0;
  private speedFactor = 1;
  private wantTiles = false;
  private tileFailures = 0;
  private tilesLoadedOnce = false;
  private captureRequest: ((c: HTMLCanvasElement) => void) | null = null;
  private terrainReady = false;
  private nightLayer: Cesium.ImageryLayer | null = null;
  private nightLevel = -1;
  private hazeLevel = -1;

  private constructor(container: HTMLElement, credits: HTMLElement, preset: QualityPreset) {
    this.preset = preset;
    this.adaptive = new AdaptiveResolution(preset);
    if (ION_TOKEN) Cesium.Ion.defaultAccessToken = ION_TOKEN;

    this.widget = new Cesium.CesiumWidget(container, {
      baseLayer: false,
      terrainProvider: new Cesium.EllipsoidTerrainProvider(),
      scene3DOnly: true,
      orderIndependentTranslucency: false,
      useDefaultRenderLoop: false,
      useBrowserRecommendedResolution: false,
      showRenderLoopErrors: false,
      msaaSamples: preset.msaa,
      creditContainer: credits,
      shadows: false,
      automaticallyTrackDataSourceClocks: false,
      blurActiveElementOnCanvasFocus: false,
      contextOptions: {
        webgl: {
          alpha: false,
          antialias: false,
          powerPreference: "high-performance",
          preserveDrawingBuffer: false,
          failIfMajorPerformanceCaveat: false,
        },
      },
    });
    this.scene = this.widget.scene;
    this.camera = this.scene.camera;

    this.fadeCanvas = document.createElement("canvas");
    this.fadeCanvas.className = "world-fade";
    container.appendChild(this.fadeCanvas);

    this.configureScene();
    this.addImagery();
    this.addTerrain();
    this.applyResolution();
  }

  static create(container: HTMLElement, credits: HTMLElement, preset: QualityPreset): WorldView {
    return new WorldView(container, credits, preset);
  }

  private configureScene(): void {
    const { scene, preset } = this;
    const ctrl = scene.screenSpaceCameraController;
    ctrl.enableInputs = false;
    ctrl.enableCollisionDetection = false;

    scene.highDynamicRange = false;
    scene.postProcessStages.fxaa.enabled = preset.fxaa;
    scene.fog.enabled = true;
    scene.fog.density = preset.tier === "lite" ? 0.0009 : 0.0005;
    scene.fog.screenSpaceErrorFactor = preset.tier === "lite" ? 4 : 2;
    scene.fog.minimumBrightness = 0.02;

    if (scene.skyAtmosphere) {
      scene.skyAtmosphere.show = true;
      scene.skyAtmosphere.perFragmentAtmosphere = preset.perFragmentSky;
    }
    if (scene.sun) {
      scene.sun.show = true;
      scene.sun.glowFactor = 1.4;
    }
    if (scene.moon) scene.moon.show = true;

    const globe = scene.globe;
    globe.enableLighting = true;
    globe.dynamicAtmosphereLighting = true;
    globe.dynamicAtmosphereLightingFromSun = true;
    globe.showGroundAtmosphere = true;
    globe.lightingFadeOutDistance = 1;
    globe.lightingFadeInDistance = 2;
    globe.maximumScreenSpaceError = preset.globeSSE;
    globe.tileCacheSize = preset.tileCacheSize;
    globe.preloadSiblings = false;
    globe.preloadAncestors = true;
    globe.baseColor = Cesium.Color.fromCssColorString("#0a1a2f");
    globe.depthTestAgainstTerrain = false;
    globe.showWaterEffect = preset.waterMask;
    globe.atmosphereLightIntensity = 11;

    this.camera.frustum = new Cesium.PerspectiveFrustum({ fov: Cesium.Math.toRadians(72), aspectRatio: 0.7, near: 0.5, far: 1e8 });
  }

  private addImagery(): void {
    const layers = this.scene.imageryLayers;
    const base = Cesium.ImageryLayer.fromProviderAsync(Cesium.createWorldImageryAsync({ style: Cesium.IonWorldImageryStyle.AERIAL }), {
      dayAlpha: 1,
      nightAlpha: 0.2,
    });
    base.errorEvent.addEventListener(() => this.fallbackImagery());
    layers.add(base);

    const night = Cesium.ImageryLayer.fromProviderAsync(Cesium.IonImageryProvider.fromAssetId(3812), {
      dayAlpha: 0.0,
      nightAlpha: 1.0,
      brightness: 2.2,
      contrast: 1.15,
    });
    night.errorEvent.addEventListener(() => {
      layers.remove(night, true);
      this.nightLayer = null;
    });
    layers.add(night);
    this.nightLayer = night;
  }

  private async fallbackImagery(): Promise<void> {
    if (this.status.imagery === "offline") return;
    this.status.imagery = "offline";
    const layers = this.scene.imageryLayers;
    layers.removeAll(true);
    this.nightLayer = null;
    try {
      const provider = await Cesium.TileMapServiceImageryProvider.fromUrl(
        Cesium.buildModuleUrl("Assets/Textures/NaturalEarthII"),
      );
      layers.addImageryProvider(provider).nightAlpha = 0.25;
    } catch (e) {
      console.warn("Offline imagery failed", e);
    }
    this.emitStatus();
  }

  private addTerrain(): void {
    const terrain = Cesium.Terrain.fromWorldTerrain({
      requestVertexNormals: false,
      requestWaterMask: this.preset.waterMask,
    });
    terrain.readyEvent.addEventListener(() => {
      this.terrainReady = true;
    });
    terrain.errorEvent.addEventListener(() => {
      this.terrainReady = false;
    });
    this.scene.setTerrain(terrain);
  }

  async enableTiles(): Promise<void> {
    if (this.tileset || this.preset.tiles3d === "never" || this.status.tiles === "loading") return;
    this.status.tiles = "loading";
    this.emitStatus();
    try {
      const api = GOOGLE_KEY ? { key: GOOGLE_KEY, onlyUsingWithGoogleGeocoder: true as const } : { onlyUsingWithGoogleGeocoder: true as const };
      const ts = await Cesium.createGooglePhotorealistic3DTileset(api, {
        maximumScreenSpaceError: this.preset.tilesetSSE,
        cacheBytes: this.preset.cacheBytes,
        maximumCacheOverflowBytes: this.preset.cacheBytes / 2,
        dynamicScreenSpaceError: true,
        dynamicScreenSpaceErrorDensity: 0.0004,
        dynamicScreenSpaceErrorFactor: 6,
        foveatedScreenSpaceError: true,
        enableCollision: false,
        preloadWhenHidden: false,
        showCreditsOnScreen: true,
      });
      ts.customShader = new Cesium.CustomShader({
        lightingModel: Cesium.LightingModel.UNLIT,
        fragmentShaderText: NIGHT_SHADER,
      });
      ts.show = false;
      ts.tileFailed.addEventListener(() => {
        this.tileFailures++;
        if (!this.tilesLoadedOnce && this.tileFailures > 12) this.disableTiles();
      });
      ts.tileLoad.addEventListener(() => {
        this.tilesLoadedOnce = true;
      });
      this.scene.primitives.add(ts);
      this.tileset = ts;
      this.status.tiles = "ready";
    } catch (e) {
      console.info("Photorealistic 3D Tiles unavailable, using terrain + imagery.", e);
      this.status.tiles = "failed";
    }
    this.emitStatus();
  }

  private disableTiles(): void {
    if (!this.tileset) return;
    this.scene.primitives.remove(this.tileset);
    this.tileset = null;
    this.status.tiles = "failed";
    this.setMode("globe", false);
    this.emitStatus();
  }

  private emitStatus(): void {
    this.onStatus?.({ ...this.status });
  }

  setPreset(p: QualityPreset): void {
    this.preset = p;
    this.adaptive.setPreset(p);
    const g = this.scene.globe;
    g.tileCacheSize = p.tileCacheSize;
    g.showWaterEffect = p.waterMask;
    this.scene.postProcessStages.fxaa.enabled = p.fxaa;
    if (this.scene.skyAtmosphere) this.scene.skyAtmosphere.perFragmentAtmosphere = p.perFragmentSky;
    this.scene.fog.density = p.tier === "lite" ? 0.0009 : 0.0005;
    this.scene.fog.screenSpaceErrorFactor = p.tier === "lite" ? 4 : 2;
    if (p.tiles3d === "never" && this.tileset) this.setMode("globe", true);
    this.applyDetail();
    this.applyResolution();
  }

  setTime(utcMs: number): void {
    Cesium.JulianDate.fromDate(new Date(utcMs), this.julian);
    this.widget.clock.currentTime = this.julian;
    this.widget.clock.shouldAnimate = false;
  }

  chooseMode(sunElevDeg: number, altFt: number, onGround: boolean): void {
    this.tuneNightLights(altFt);
    this.tuneHaze(sunElevDeg);
    let want = false;
    if (this.tileset && this.status.tiles === "ready") {
      const daylight = sunElevDeg > -7;
      if (this.preset.tiles3d === "always") want = daylight;
      else if (this.preset.tiles3d === "low") want = daylight && (onGround || altFt < 9000);
    }
    if (want !== this.wantTiles) {
      this.wantTiles = want;
      this.setMode(want ? "tiles" : "globe", true);
    }
  }

  private tuneHaze(sunElevDeg: number): void {
    const k = Math.round(Math.min(1, Math.max(0, (sunElevDeg + 8) / 14)) * 20) / 20;
    if (k === this.hazeLevel) return;
    this.hazeLevel = k;
    const mix = (a: number, b: number) => (a + (b - a) * k) / 255;
    const haze = new Cesium.Color(mix(6, 132), mix(9, 152), mix(18, 178), 1);
    this.scene.globe.baseColor = haze;
    this.scene.backgroundColor = haze;
    this.scene.fog.renderable = sunElevDeg > -5;
  }

  private tuneNightLights(altFt: number): void {
    const layer = this.nightLayer;
    if (!layer) return;
    const k = Math.round(Math.min(1, Math.max(0, altFt / 16000)) ** 0.7 * 20) / 20;
    if (k === this.nightLevel) return;
    this.nightLevel = k;
    layer.nightAlpha = 0.28 + 0.72 * k;
    layer.brightness = 0.75 + 1.45 * k;
    layer.contrast = 1.3 - 0.15 * k;
  }

  private setMode(mode: RenderMode, fade: boolean): void {
    if (mode === "tiles" && !this.tileset) mode = "globe";
    if (fade && this.status.mode !== mode && this.visible) this.snapshotFade();
    this.status.mode = mode;
    if (this.tileset) this.tileset.show = mode === "tiles";
    this.scene.globe.show = mode === "globe";
    this.emitStatus();
  }

  private snapshotFade(): void {
    const src = this.scene.canvas;
    const c = this.fadeCanvas;
    c.width = Math.max(1, Math.floor(src.width / 2));
    c.height = Math.max(1, Math.floor(src.height / 2));
    const ctx = c.getContext("2d");
    if (!ctx) return;
    try {
      this.widget.render();
      ctx.drawImage(src, 0, 0, c.width, c.height);
    } catch {
      return;
    }
    c.style.transition = "none";
    c.style.opacity = "1";
    window.clearTimeout(this.fadeTimer);
    this.fadeTimer = window.setTimeout(() => {
      c.style.transition = "opacity 2.4s ease";
      c.style.opacity = "0";
    }, 900);
  }

  setSpeed(speed: number): void {
    const f = speed <= 1 ? 1 : speed <= 10 ? 1.15 : speed <= 60 ? 1.6 : speed <= 300 ? 2.4 : 3.4;
    if (Math.abs(f - this.speedFactor) > 0.01) {
      this.speedFactor = f;
      this.applyDetail();
    }
  }

  private applyDetail(): void {
    this.scene.globe.maximumScreenSpaceError = this.preset.globeSSE * this.speedFactor;
    if (this.tileset) this.tileset.maximumScreenSpaceError = this.preset.tilesetSSE * this.speedFactor;
  }

  private applyResolution(): void {
    const dpr = window.devicePixelRatio || 1;
    const capped = Math.min(dpr, this.preset.maxPixelRatio);
    this.widget.resolutionScale = (capped / dpr) * this.adaptive.scale;
  }

  setFov(deg: number): void {
    const f = this.camera.frustum as Cesium.PerspectiveFrustum;
    f.fov = Cesium.Math.toRadians(deg);
  }

  groundHeight(lat: number, lon: number): number | undefined {
    const carto = Cesium.Cartographic.fromDegrees(lon, lat);
    if (this.status.mode === "tiles" && this.tileset) {
      try {
        const h = this.scene.sampleHeight(carto);
        if (h !== undefined && Number.isFinite(h)) return h;
      } catch {
      }
    }
    const h = this.scene.globe.getHeight(carto);
    return h !== undefined && Number.isFinite(h) && (this.terrainReady || h !== 0) ? h : undefined;
  }

  async preciseGroundHeight(lat: number, lon: number): Promise<number | undefined> {
    try {
      const provider = this.scene.terrainProvider;
      if (provider instanceof Cesium.EllipsoidTerrainProvider) return undefined;
      const [p] = await Cesium.sampleTerrainMostDetailed(provider, [Cesium.Cartographic.fromDegrees(lon, lat)]);
      return Number.isFinite(p.height) ? p.height : undefined;
    } catch {
      return undefined;
    }
  }

  get tilesLoaded(): boolean {
    const globeOk = this.scene.globe.tilesLoaded;
    if (this.status.mode === "tiles" && this.tileset) return this.tileset.tilesLoaded;
    return globeOk;
  }

  render(now: number): boolean {
    if (!this.visible && !this.captureRequest) return false;
    const minGap = 1000 / this.preset.fpsCap - 1.5;
    if (now - this.lastRender < minGap && !this.captureRequest) return false;
    const gap = this.lastRender ? now - this.lastRender : 16;
    this.lastRender = now;
    this.widget.resize();
    this.widget.render();
    if (this.captureRequest) {
      const cb = this.captureRequest;
      this.captureRequest = null;
      cb(this.scene.canvas);
    }
    if (gap < 250 && this.adaptive.sample(gap, now)) this.applyResolution();
    return true;
  }

  capture(): Promise<HTMLCanvasElement> {
    return new Promise((resolve) => {
      this.captureRequest = (src) => {
        const c = document.createElement("canvas");
        c.width = src.width;
        c.height = src.height;
        c.getContext("2d")?.drawImage(src, 0, 0);
        resolve(c);
      };
    });
  }

  get resolutionScale(): number {
    return this.adaptive.scale;
  }
}
