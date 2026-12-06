export const SPEEDS = [0, 1, 10, 60, 300, 1000] as const;
export type Speed = (typeof SPEEDS)[number];

export class SimClock {
  elapsed: number;
  total: number;
  target: number;
  current: number;
  private logCurrent: number;

  constructor(total: number, elapsed = 0, speed = 1) {
    this.total = total;
    this.elapsed = Math.min(Math.max(0, elapsed), total);
    this.target = speed;
    this.current = speed;
    this.logCurrent = Math.log1p(speed);
  }

  setSpeed(speed: number): void {
    this.target = Math.max(0, speed);
  }

  get paused(): boolean {
    return this.target === 0;
  }

  get finished(): boolean {
    return this.elapsed >= this.total;
  }

  update(realDt: number, easing = 3): number {
    const dt = Math.max(0, realDt);
    const lt = Math.log1p(this.target);
    const k = 1 - Math.exp(-dt * easing);
    this.logCurrent += (lt - this.logCurrent) * k;
    if (Math.abs(this.logCurrent - lt) < 1e-3) this.logCurrent = lt;
    this.current = Math.expm1(this.logCurrent);
    if (this.target === 0 && this.current < 0.02) {
      this.current = 0;
      this.logCurrent = 0;
    }
    const before = this.elapsed;
    this.elapsed = Math.min(this.total, this.elapsed + dt * this.current);
    return this.elapsed - before;
  }

  jump(simSeconds: number): number {
    const before = this.elapsed;
    this.elapsed = Math.min(this.total, Math.max(0, this.elapsed + simSeconds));
    return this.elapsed - before;
  }

  snapSpeed(speed: number): void {
    this.target = speed;
    this.current = speed;
    this.logCurrent = Math.log1p(speed);
  }
}
