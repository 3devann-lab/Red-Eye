const fmtCache = new Map<string, Intl.DateTimeFormat>();

function partsFormatter(tz: string): Intl.DateTimeFormat {
  const key = `parts|${tz}`;
  let f = fmtCache.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    fmtCache.set(key, f);
  }
  return f;
}

export interface WallTime {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

export function wallTimeIn(tz: string, utcMs: number): WallTime {
  const parts = partsFormatter(tz).formatToParts(new Date(utcMs));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  return {
    year: get("year"),
    month: get("month"),
    day: get("day"),
    hour: get("hour") % 24,
    minute: get("minute"),
    second: get("second"),
  };
}

export function tzOffsetMinutes(tz: string, utcMs: number): number {
  const w = wallTimeIn(tz, utcMs);
  const asUtc = Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute, w.second);
  return Math.round((asUtc - Math.floor(utcMs / 1000) * 1000) / 60000);
}

export function zonedToUtc(tz: string, y: number, mo: number, d: number, h: number, mi: number): number {
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  let off = tzOffsetMinutes(tz, guess);
  let utc = guess - off * 60000;
  const off2 = tzOffsetMinutes(tz, utc);
  if (off2 !== off) {
    off = off2;
    utc = guess - off * 60000;
  }
  return utc;
}

const pad = (n: number) => String(n).padStart(2, "0");

export function toLocalInputValue(tz: string, utcMs: number): string {
  const w = wallTimeIn(tz, utcMs);
  return `${w.year}-${pad(w.month)}-${pad(w.day)}T${pad(w.hour)}:${pad(w.minute)}`;
}

export function fromLocalInputValue(tz: string, value: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(value);
  if (!m) return null;
  return zonedToUtc(tz, +m[1], +m[2], +m[3], +m[4], +m[5]);
}

function cachedFormatter(key: string, make: () => Intl.DateTimeFormat): Intl.DateTimeFormat {
  let f = fmtCache.get(key);
  if (!f) {
    f = make();
    fmtCache.set(key, f);
  }
  return f;
}

export function formatClock(utcMs: number, tz: string, hour12 = false): string {
  const f = cachedFormatter(`clock|${tz}|${hour12}`, () =>
    new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "2-digit", minute: "2-digit", hour12 }),
  );
  return f.format(new Date(utcMs));
}

export function formatDay(utcMs: number, tz: string): string {
  const f = cachedFormatter(`day|${tz}`, () =>
    new Intl.DateTimeFormat("en-GB", { timeZone: tz, weekday: "short", day: "numeric", month: "short" }),
  );
  return f.format(new Date(utcMs));
}

export function formatDate(utcMs: number, tz: string): string {
  const f = cachedFormatter(`date|${tz}`, () =>
    new Intl.DateTimeFormat("en-GB", { timeZone: tz, day: "2-digit", month: "short", year: "numeric" }),
  );
  return f.format(new Date(utcMs)).toUpperCase();
}

export function tzAbbrev(utcMs: number, tz: string): string {
  const f = cachedFormatter(`abbr|${tz}`, () =>
    new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "short" }),
  );
  const p = f.formatToParts(new Date(utcMs)).find((x) => x.type === "timeZoneName");
  return p?.value ?? "";
}

export function dayDelta(utcA: number, tzA: string, utcB: number, tzB: string): number {
  const a = wallTimeIn(tzA, utcA);
  const b = wallTimeIn(tzB, utcB);
  return Math.round((Date.UTC(b.year, b.month - 1, b.day) - Date.UTC(a.year, a.month - 1, a.day)) / 86400000);
}

export function formatDuration(sec: number, long = false): string {
  const s = Math.max(0, Math.round(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (long) {
    if (h === 0) return `${m} min`;
    return `${h} hr ${pad(m)} min`;
  }
  return `${h}h ${pad(m)}m`;
}
