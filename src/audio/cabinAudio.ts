import type { Phase } from "../sim/profile";

interface Hum {
  base: number;
  cutoff: number;
  gain: number;
  hiss: number;
}

function loopable(ctx: AudioContext, seconds: number, gen: (out: Float32Array) => void): AudioBuffer {
  const rate = ctx.sampleRate;
  const fade = Math.floor(rate * 0.25);
  const raw = new Float32Array(Math.floor(rate * seconds) + fade);
  gen(raw);
  const len = raw.length - fade;
  const buf = ctx.createBuffer(1, len, rate);
  const out = buf.getChannelData(0);
  for (let i = 0; i < len; i++) out[i] = raw[i + fade];
  for (let j = 0; j < fade; j++) {
    const t = j / fade;
    const i = len - fade + j;
    out[i] = raw[i + fade] * (1 - t) + raw[j] * t;
  }
  return buf;
}

function brown(out: Float32Array): void {
  let last = 0;
  for (let i = 0; i < out.length; i++) {
    const w = Math.random() * 2 - 1;
    last = (last + 0.02 * w) / 1.02;
    out[i] = last * 3.2;
  }
}

function pink(out: Float32Array): void {
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  for (let i = 0; i < out.length; i++) {
    const w = Math.random() * 2 - 1;
    b0 = 0.99886 * b0 + w * 0.0555179;
    b1 = 0.99332 * b1 + w * 0.0750759;
    b2 = 0.969 * b2 + w * 0.153852;
    b3 = 0.8665 * b3 + w * 0.3104856;
    b4 = 0.55 * b4 + w * 0.5329522;
    b5 = -0.7616 * b5 - w * 0.016898;
    out[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
    b6 = w * 0.115926;
  }
}

const THRUST: Record<Phase, number> = {
  gate: 0.08,
  "taxi-out": 0.22,
  takeoff: 1,
  climb: 0.82,
  cruise: 0.58,
  descent: 0.32,
  approach: 0.46,
  landing: 0.7,
  "taxi-in": 0.2,
  arrived: 0.06,
};

export class CabinAudio {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private muffle!: BiquadFilterNode;
  private engineGain!: GainNode;
  private engineFilter!: BiquadFilterNode;
  private droneGain!: GainNode;
  private drones: OscillatorNode[] = [];
  private whine!: OscillatorNode;
  private whineGain!: GainNode;
  private windGain!: GainNode;
  private windFilter!: BiquadFilterNode;
  private airGain!: GainNode;
  private rumbleGain!: GainNode;
  private hum: Hum = { base: 80, cutoff: 400, gain: 0.8, hiss: 0.7 };
  private volume = 0.55;
  private muted = false;
  private nextChime = 0;
  chimesEnabled = true;

  get started(): boolean {
    return !!this.ctx;
  }

  get isMuted(): boolean {
    return this.muted;
  }

  start(): void {
    if (this.ctx) {
      if (this.ctx.state === "suspended") void this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    let ctx: AudioContext;
    try {
      ctx = new AC({ latencyHint: "playback" });
    } catch {
      return;
    }
    this.ctx = ctx;
    const now = ctx.currentTime;

    this.master = ctx.createGain();
    this.master.gain.value = 0;
    this.muffle = ctx.createBiquadFilter();
    this.muffle.type = "lowpass";
    this.muffle.frequency.value = 18000;
    this.muffle.connect(ctx.destination);
    this.master.connect(this.muffle);

    const brownBuf = loopable(ctx, 7, brown);
    const pinkBuf = loopable(ctx, 6, pink);
    const src = (buf: AudioBuffer, offset = 0) => {
      const s = ctx.createBufferSource();
      s.buffer = buf;
      s.loop = true;
      s.start(now, offset);
      return s;
    };

    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = "lowpass";
    this.engineFilter.Q.value = 0.6;
    const engPeak = ctx.createBiquadFilter();
    engPeak.type = "peaking";
    engPeak.frequency.value = 140;
    engPeak.gain.value = 5;
    engPeak.Q.value = 1.2;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    src(brownBuf).connect(this.engineFilter);
    this.engineFilter.connect(engPeak);
    engPeak.connect(this.engineGain);
    this.engineGain.connect(this.master);

    this.rumbleGain = ctx.createGain();
    this.rumbleGain.gain.value = 0;
    const rumbleF = ctx.createBiquadFilter();
    rumbleF.type = "lowpass";
    rumbleF.frequency.value = 90;
    src(brownBuf, 3.1).connect(rumbleF);
    rumbleF.connect(this.rumbleGain);
    this.rumbleGain.connect(this.master);

    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = "bandpass";
    this.windFilter.frequency.value = 650;
    this.windFilter.Q.value = 0.5;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    src(pinkBuf).connect(this.windFilter);
    this.windFilter.connect(this.windGain);
    this.windGain.connect(this.master);

    const airHp = ctx.createBiquadFilter();
    airHp.type = "highpass";
    airHp.frequency.value = 900;
    const airLp = ctx.createBiquadFilter();
    airLp.type = "lowpass";
    airLp.frequency.value = 7000;
    this.airGain = ctx.createGain();
    this.airGain.gain.value = 0.02;
    src(pinkBuf, 2.3).connect(airHp);
    airHp.connect(airLp);
    airLp.connect(this.airGain);
    this.airGain.connect(this.master);

    this.droneGain = ctx.createGain();
    this.droneGain.gain.value = 0;
    this.droneGain.connect(this.master);
    for (const [mul, g] of [
      [1, 0.5],
      [2.01, 0.25],
      [3.02, 0.08],
    ]) {
      const o = ctx.createOscillator();
      o.type = "sine";
      o.frequency.value = this.hum.base * mul;
      const og = ctx.createGain();
      og.gain.value = g;
      o.connect(og);
      og.connect(this.droneGain);
      o.start(now);
      this.drones.push(o);
    }
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.13;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 0.006;
    lfo.connect(lfoGain);
    lfoGain.connect(this.droneGain.gain);
    lfo.start(now);

    this.whine = ctx.createOscillator();
    this.whine.type = "sine";
    this.whine.frequency.value = 1900;
    this.whineGain = ctx.createGain();
    this.whineGain.gain.value = 0;
    this.whine.connect(this.whineGain);
    this.whineGain.connect(this.master);
    this.whine.start(now);

    this.applyHum();
    this.applyVolume(2.5);
    this.nextChime = now + 240 + Math.random() * 400;
  }

  setAircraft(h: Hum): void {
    this.hum = h;
    if (this.ctx) this.applyHum();
  }

  private applyHum(): void {
    const t = this.ctx!.currentTime;
    this.engineFilter.frequency.setTargetAtTime(this.hum.cutoff, t, 0.5);
    this.drones.forEach((o, i) => o.frequency.setTargetAtTime(this.hum.base * [1, 2.01, 3.02][i], t, 0.5));
  }

  setVolume(v: number): void {
    this.volume = v;
    if (this.ctx) this.applyVolume(0.15);
  }

  setMuted(m: boolean): void {
    this.muted = m;
    if (this.ctx) this.applyVolume(0.2);
  }

  private applyVolume(ramp: number): void {
    const g = this.muted ? 0 : this.volume * this.volume * 0.9;
    this.master.gain.setTargetAtTime(g, this.ctx!.currentTime, ramp / 3);
  }

  setMuffle(amount: number): void {
    if (!this.ctx) return;
    const f = 18000 * Math.pow(1 - Math.min(0.97, amount), 2.4) + 220;
    this.muffle.frequency.setTargetAtTime(f, this.ctx.currentTime, 0.6);
  }

  update(phase: Phase, groundSpeedKmh: number, altFt: number, timeSpeed: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const thrust = THRUST[phase];
    const h = this.hum;
    const air = Math.min(1, groundSpeedKmh / 900);
    const density = Math.max(0.35, 1 - altFt / 60000);
    this.engineGain.gain.setTargetAtTime((0.22 + thrust * 0.55) * h.gain, t, 1.2);
    this.engineFilter.frequency.setTargetAtTime(h.cutoff * (0.7 + thrust * 0.7), t, 1.5);
    this.droneGain.gain.setTargetAtTime((0.012 + thrust * 0.02) * h.gain, t, 1.5);
    this.windGain.gain.setTargetAtTime(air * air * density * 0.32 * h.hiss, t, 1.2);
    this.windFilter.frequency.setTargetAtTime(380 + air * 650, t, 1.5);
    this.airGain.gain.setTargetAtTime(0.025 * h.hiss + 0.01, t, 2);
    const rolling = phase === "takeoff" || phase === "landing" || phase === "taxi-out" || phase === "taxi-in";
    this.rumbleGain.gain.setTargetAtTime(rolling ? 0.25 + Math.min(1, groundSpeedKmh / 250) * 0.55 : 0, t, 0.3);
    const whineOn = phase === "takeoff" || phase === "climb" ? 0.004 * thrust : 0.0012 * thrust;
    this.whineGain.gain.setTargetAtTime(whineOn * h.gain, t, 2);
    this.whine.frequency.setTargetAtTime(1500 + thrust * 1100, t, 3);

    if (this.chimesEnabled && t > this.nextChime && timeSpeed <= 60 && phase === "cruise") {
      this.chime("single", 0.5);
      this.nextChime = t + 420 + Math.random() * 900;
    }
  }

  chime(kind: "single" | "double" | "triple" = "double", level = 1): void {
    const ctx = this.ctx;
    if (!ctx || !this.chimesEnabled) return;
    const notes = kind === "single" ? [880] : kind === "double" ? [932, 740] : [1046, 830, 660];
    let t = ctx.currentTime + 0.05;
    for (const f of notes) {
      this.bell(f, t, 0.13 * level);
      t += 0.62;
    }
  }

  private bell(freq: number, t: number, peak: number): void {
    const ctx = this.ctx!;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0008, t + 2.4);
    g.connect(this.master);
    for (const [mul, amp] of [
      [1, 1],
      [2, 0.28],
      [2.76, 0.12],
      [4.07, 0.05],
    ]) {
      const o = ctx.createOscillator();
      o.type = "sine";
      o.frequency.value = freq * mul;
      const og = ctx.createGain();
      og.gain.value = amp;
      o.connect(og);
      og.connect(g);
      o.start(t);
      o.stop(t + 2.5);
    }
  }
}
