import * as Cesium from "cesium";
import type { FlightState } from "../sim/profile";
import type { Side } from "../state/store";

const FT = 0.3048;

const smooth = (current: number, target: number, rate: number, dt: number) =>
  current + (target - current) * (1 - Math.exp(-rate * dt));

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export class WindowCamera {
  side: Side = "L";
  lookTarget = { x: 0, y: 0 };
  private look = { x: 0, y: 0 };
  private sideBlend = -1;
  private time = 0;
  private turbulence = 0.15;
  private turbTarget = 0.15;
  private nextTurbChange = 20;
  private thump = 0;
  private wasOnGround = true;
  private pos = new Cesium.Cartesian3();
  private hpr = new Cesium.HeadingPitchRoll();
  private lastAgl = 0;

  constructor(private camera: Cesium.Camera) {}

  setSide(side: Side, instant = false): void {
    this.side = side;
    if (instant) this.sideBlend = side === "L" ? -1 : 1;
  }

  get turbulenceLevel(): number {
    return this.turbulence;
  }

  update(
    dt: number,
    s: FlightState,
    opts: { eyeHeightM: number; groundOffsetM: number; groundHeightM?: number; speed: number; reduceMotion?: boolean },
  ): void {
    this.time += dt;
    const t = this.time;
    const sign = this.side === "L" ? -1 : 1;
    this.sideBlend = smooth(this.sideBlend, sign, 5, dt);

    this.look.x = smooth(this.look.x, this.lookTarget.x, 3.2, dt);
    this.look.y = smooth(this.look.y, this.lookTarget.y, 3.2, dt);

    if (s.onGround !== this.wasOnGround) {
      if (s.onGround && s.phase === "landing") this.thump = 1;
      this.wasOnGround = s.onGround;
    }
    this.thump = Math.max(0, this.thump - dt * 1.6);

    this.nextTurbChange -= dt;
    if (this.nextTurbChange <= 0) {
      const r = Math.random();
      this.turbTarget = r < 0.65 ? 0.12 : r < 0.9 ? 0.35 : 0.7;
      this.nextTurbChange = 25 + Math.random() * 70;
    }
    this.turbulence = smooth(this.turbulence, this.turbTarget, 0.25, dt);

    const motionScale = opts.reduceMotion ? 0.25 : 1;
    const speedDamp = opts.speed > 60 ? 0.35 : opts.speed > 10 ? 0.6 : 1;
    let roll = 0;
    let pitch = 0;
    let bob = 0;

    if (!s.onGround) {
      const altFactor = 0.6 + 0.4 * smoothstep(0, 20000, s.altFt);
      const lowAltBump = 1 - smoothstep(2000, 12000, s.agl);
      const a = (this.turbulence + lowAltBump * 0.35) * altFactor * speedDamp;
      roll += a * (0.55 * Math.sin(t * 0.9) + 0.3 * Math.sin(t * 2.3 + 1.1) + 0.15 * Math.sin(t * 5.7 + 2.4));
      pitch += a * (0.4 * Math.sin(t * 1.1 + 0.5) + 0.25 * Math.sin(t * 3.1 + 2.0) + 0.12 * Math.sin(t * 6.9));
      bob += a * 1.2 * (Math.sin(t * 1.7) + 0.5 * Math.sin(t * 4.3 + 1));
    } else {
      const moving = Math.min(1, s.groundSpeedKmh / 25);
      const roll1 = s.phase === "takeoff" || s.phase === "landing" ? Math.min(1, s.groundSpeedKmh / 250) : 0;
      const rumble = (moving * 0.05 + roll1 * 0.18) * speedDamp;
      pitch += rumble * (Math.sin(t * 17.3) + 0.6 * Math.sin(t * 23.1 + 1) + 0.4 * Math.sin(t * 9.7 + 2));
      roll += rumble * 0.6 * Math.sin(t * 13.9 + 0.7);
      bob += rumble * 0.08 * Math.sin(t * 19.1);
      const joint = Math.max(0, Math.sin(t * 1.9 * Math.max(0.2, s.groundSpeedKmh / 40)) - 0.96) * 6 * moving;
      pitch += joint * 0.3 * speedDamp;
    }
    pitch -= this.thump * this.thump * 1.4 * Math.sin(t * 28);
    roll *= motionScale;
    pitch *= motionScale;
    bob *= motionScale;

    const agl = s.agl;
    this.lastAgl = agl;
    const basePitch = -3 - 15 * smoothstep(0, 22000, agl);
    const forwardBias = 9;
    const yawOffset = this.sideBlend * (90 - forwardBias) + this.look.x * 30;

    const heading = s.headingDeg + yawOffset;
    const camPitch = basePitch + this.look.y * 16 + pitch;
    const camRoll = this.sideBlend * s.pitchDeg + roll;

    let h = s.altFt * FT + opts.groundOffsetM + opts.eyeHeightM + bob;
    if (opts.groundHeightM !== undefined && agl < 3000) {
      const minH = opts.groundHeightM + opts.eyeHeightM;
      h = s.onGround ? minH + bob : Math.max(h, minH + 3);
    }

    Cesium.Cartesian3.fromDegrees(s.lon, s.lat, h, Cesium.Ellipsoid.WGS84, this.pos);
    this.hpr.heading = Cesium.Math.toRadians(heading);
    this.hpr.pitch = Cesium.Math.toRadians(camPitch);
    this.hpr.roll = Cesium.Math.toRadians(camRoll);
    this.camera.setView({ destination: this.pos, orientation: this.hpr });
  }

  get altitudeAgl(): number {
    return this.lastAgl;
  }
}
