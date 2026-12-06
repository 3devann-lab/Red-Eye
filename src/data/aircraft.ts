export type AircraftId = "a320" | "b787" | "a380";

export interface Aircraft {
  id: AircraftId;
  name: string;
  short: string;
  maker: string;
  cruiseKmh: number;
  mach: number;
  cruiseAltFt: number;
  climbMin: number;
  descentMin: number;
  rotateKmh: number;
  approachKmh: number;
  rangeKm: number;
  eyeHeightM: number;
  blurb: string;
  windowLabel: string;
  dimmable: boolean;
  seatRows: [number, number];
  seatLetters: [string, string];
  engines: number;
  hum: { base: number; cutoff: number; gain: number; hiss: number };
}

export const AIRCRAFT: Record<AircraftId, Aircraft> = {
  a320: {
    id: "a320",
    name: "Airbus A320neo",
    short: "A320",
    maker: "Airbus",
    cruiseKmh: 840,
    mach: 0.78,
    cruiseAltFt: 36000,
    climbMin: 20,
    descentMin: 25,
    rotateKmh: 280,
    approachKmh: 250,
    rangeKm: 6300,
    eyeHeightM: 3.6,
    blurb: "Snug single-aisle. A little louder, a lot of character.",
    windowLabel: "Classic pull-down shade",
    dimmable: false,
    seatRows: [8, 31],
    seatLetters: ["A", "F"],
    engines: 2,
    hum: { base: 92, cutoff: 520, gain: 1.0, hiss: 0.9 },
  },
  b787: {
    id: "b787",
    name: "Boeing 787-9 Dreamliner",
    short: "787",
    maker: "Boeing",
    cruiseKmh: 903,
    mach: 0.85,
    cruiseAltFt: 39000,
    climbMin: 22,
    descentMin: 27,
    rotateKmh: 290,
    approachKmh: 260,
    rangeKm: 14000,
    eyeHeightM: 4.4,
    blurb: "Big dimmable windows, mood lighting, quiet humid cabin.",
    windowLabel: "Electrochromic dimming",
    dimmable: true,
    seatRows: [20, 46],
    seatLetters: ["A", "K"],
    engines: 2,
    hum: { base: 78, cutoff: 380, gain: 0.8, hiss: 0.7 },
  },
  a380: {
    id: "a380",
    name: "Airbus A380-800",
    short: "A380",
    maker: "Airbus",
    cruiseKmh: 905,
    mach: 0.85,
    cruiseAltFt: 37000,
    climbMin: 25,
    descentMin: 30,
    rotateKmh: 300,
    approachKmh: 255,
    rangeKm: 15000,
    eyeHeightM: 5.2,
    blurb: "The superjumbo. Whisper-quiet upper deck, wide wall curve.",
    windowLabel: "Pull-down shade, deep sill",
    dimmable: false,
    seatRows: [72, 96],
    seatLetters: ["A", "K"],
    engines: 4,
    hum: { base: 70, cutoff: 330, gain: 0.65, hiss: 0.6 },
  },
};

export const AIRCRAFT_LIST: Aircraft[] = [AIRCRAFT.a320, AIRCRAFT.b787, AIRCRAFT.a380];
