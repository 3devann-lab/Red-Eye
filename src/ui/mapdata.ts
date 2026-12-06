import { feature, mesh } from "topojson-client";
import type { GeometryCollection, Topology } from "topojson-specification";
import type { Feature, FeatureCollection, Geometry, MultiLineString } from "geojson";
import { geoBounds, geoContains } from "d3-geo";
import land110Raw from "world-atlas/land-110m.json";
import countries110Raw from "world-atlas/countries-110m.json";

type Topo = Topology<{ land: GeometryCollection; countries: GeometryCollection<{ name: string }> }>;

const land110 = land110Raw as unknown as Topo;
const countries110 = countries110Raw as unknown as Topo;

export const LAND_110 = feature(land110, land110.objects.land) as FeatureCollection;
export const BORDERS_110 = mesh(countries110, countries110.objects.countries, (a, b) => a !== b) as MultiLineString;
export const COUNTRIES_110 = feature(countries110, countries110.objects.countries) as FeatureCollection<Geometry, { name: string }>;

const countryBounds = COUNTRIES_110.features.map((f) => geoBounds(f));

let land50: FeatureCollection | null = null;
let land50Promise: Promise<FeatureCollection> | null = null;

export function getLand50(): FeatureCollection | null {
  if (!land50 && !land50Promise) {
    land50Promise = import("world-atlas/land-50m.json").then((m) => {
      const t = (m.default ?? m) as unknown as Topo;
      land50 = feature(t, t.objects.land) as FeatureCollection;
      return land50;
    });
  }
  return land50;
}

export function isLand(lat: number, lon: number): boolean {
  return geoContains(LAND_110, [lon, lat]);
}

const COUNTRY_RENAME: Record<string, string> = {
  "United States of America": "the United States",
  "Dem. Rep. Congo": "the DR Congo",
  "Central African Rep.": "the Central African Republic",
  "Russia": "Russia",
  "United Kingdom": "the United Kingdom",
  "Netherlands": "the Netherlands",
  "Philippines": "the Philippines",
  "United Arab Emirates": "the UAE",
  "Czechia": "Czechia",
  "Bosnia and Herz.": "Bosnia and Herzegovina",
  "S. Sudan": "South Sudan",
  "Eq. Guinea": "Equatorial Guinea",
  "Dominican Rep.": "the Dominican Republic",
  "Solomon Is.": "the Solomon Islands",
  "Falkland Is.": "the Falkland Islands",
  "W. Sahara": "Western Sahara",
  "Fr. S. Antarctic Lands": "the French Southern Lands",
  "Bahamas": "the Bahamas",
};

export function countryAt(lat: number, lon: number): string | null {
  for (let i = 0; i < COUNTRIES_110.features.length; i++) {
    const [[x0, y0], [x1, y1]] = countryBounds[i];
    if (lat < y0 - 0.5 || lat > y1 + 0.5) continue;
    const inLon = x0 <= x1 ? lon >= x0 - 0.5 && lon <= x1 + 0.5 : lon >= x0 - 0.5 || lon <= x1 + 0.5;
    if (!inLon) continue;
    const f = COUNTRIES_110.features[i] as Feature<Geometry, { name: string }>;
    if (geoContains(f, [lon, lat])) {
      const n = f.properties?.name ?? "";
      return COUNTRY_RENAME[n] ?? n;
    }
  }
  return null;
}
