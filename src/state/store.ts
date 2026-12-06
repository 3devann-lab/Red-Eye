import type { AircraftId } from "../data/aircraft";

export type Quality = "auto" | "lite" | "balanced" | "high";
export type Units = "metric" | "imperial";
export type Side = "L" | "R";

export interface Settings {
  volume: number;
  chimes: boolean;
  quality: Quality;
  units: Units;
  captainVoice: boolean;
  ifeAutoCycle: boolean;
  hour12: boolean;
  announcements: boolean;
}

export interface Stamp {
  id: string;
  iata: string;
  city: string;
  country: string;
  cc: string;
  continent: string;
  from: string;
  fromCity: string;
  date: number;
  tz: string;
  aircraft: AircraftId;
  distanceKm: number;
  durationSec: number;
  flightNo: string;
  ink: number;
  rot: number;
  shape: number;
}

export interface Photo {
  id: string;
  title: string;
  subtitle: string;
  takenAt: number;
  route: string;
  img: string;
  landmarkId?: string;
}

export interface SavedFlight {
  originIata: string;
  destIata: string;
  aircraftId: AircraftId;
  departureUtc: number;
  side: Side;
  seat: string;
  flightNo: string;
  gate: string;
  elapsed: number;
  speed: number;
  served: string[];
  sighted: string[];
  flags: Record<string, boolean>;
  shade: number;
  savedAt: number;
  photos: number;
  unlocked: string[];
  meals: string[];
  realtimeSec: number;
}

export interface Stats {
  flights: number;
  km: number;
  sec: number;
  photos: number;
  naps: number;
  meals: number;
  visited: string[];
  sighted: string[];
  aircraft: AircraftId[];
  realtimeSec: number;
}

export interface SaveData {
  v: 1;
  settings: Settings;
  stamps: Stamp[];
  achievements: Record<string, number>;
  stats: Stats;
  current: SavedFlight | null;
  lastOrigin?: string;
  lastDest?: string;
  lastAircraft?: AircraftId;
}

const KEY = "redeye.save.v1";
const PHOTO_KEY = "redeye.photos.v1";
const MAX_PHOTOS = 80;

function defaultUnits(): Units {
  try {
    const loc = navigator.language || "en-US";
    return /^en-(US|LR)|^my/.test(loc) ? "imperial" : "metric";
  } catch {
    return "metric";
  }
}

function defaults(): SaveData {
  return {
    v: 1,
    settings: {
      volume: 0.55,
      chimes: true,
      quality: "auto",
      units: defaultUnits(),
      captainVoice: false,
      ifeAutoCycle: true,
      hour12: false,
      announcements: true,
    },
    stamps: [],
    achievements: {},
    stats: { flights: 0, km: 0, sec: 0, photos: 0, naps: 0, meals: 0, visited: [], sighted: [], aircraft: [], realtimeSec: 0 },
    current: null,
  };
}

function safeGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(key: string, value: string): boolean {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

class Store {
  data: SaveData;
  photos: Photo[];
  private listeners = new Set<() => void>();

  constructor() {
    this.data = this.load();
    this.photos = this.loadPhotos();
  }

  private load(): SaveData {
    const d = defaults();
    const raw = safeGet(KEY);
    if (!raw) return d;
    try {
      const parsed = JSON.parse(raw) as Partial<SaveData>;
      return {
        ...d,
        ...parsed,
        settings: { ...d.settings, ...(parsed.settings ?? {}) },
        stats: { ...d.stats, ...(parsed.stats ?? {}) },
        achievements: parsed.achievements ?? {},
        stamps: parsed.stamps ?? [],
        current: parsed.current ?? null,
        v: 1,
      };
    } catch {
      return d;
    }
  }

  private loadPhotos(): Photo[] {
    const raw = safeGet(PHOTO_KEY);
    if (!raw) return [];
    try {
      const p = JSON.parse(raw);
      return Array.isArray(p) ? p : [];
    } catch {
      return [];
    }
  }

  save(): void {
    safeSet(KEY, JSON.stringify(this.data));
    this.emit();
  }

  get settings(): Settings {
    return this.data.settings;
  }

  updateSettings(patch: Partial<Settings>): void {
    Object.assign(this.data.settings, patch);
    this.save();
  }

  addPhoto(photo: Photo): boolean {
    this.photos.unshift(photo);
    if (this.photos.length > MAX_PHOTOS) this.photos.length = MAX_PHOTOS;
    while (this.photos.length > 0) {
      if (safeSet(PHOTO_KEY, JSON.stringify(this.photos))) {
        this.emit();
        return true;
      }
      if (this.photos.length === 1) break;
      this.photos.pop();
    }
    this.emit();
    return false;
  }

  removePhoto(id: string): void {
    this.photos = this.photos.filter((p) => p.id !== id);
    safeSet(PHOTO_KEY, JSON.stringify(this.photos));
    this.emit();
  }

  unlock(id: string): boolean {
    if (this.data.achievements[id]) return false;
    this.data.achievements[id] = Date.now();
    this.save();
    return true;
  }

  resetAll(): void {
    try {
      localStorage.removeItem(KEY);
      localStorage.removeItem(PHOTO_KEY);
    } catch {
    }
    this.data = defaults();
    this.photos = [];
    this.emit();
  }

  onChange(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(): void {
    for (const fn of this.listeners) fn();
  }
}

export const store = new Store();
