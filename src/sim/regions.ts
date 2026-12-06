interface Box {
  name: string;
  lat: [number, number];
  lon: [number, number];
}

const SEAS: Box[] = [
  { name: "the Mediterranean Sea", lat: [30, 45.8], lon: [-5.5, 36.5] },
  { name: "the Black Sea", lat: [40.8, 47], lon: [27.5, 41.8] },
  { name: "the Caspian Sea", lat: [36.5, 47.2], lon: [46.5, 54.8] },
  { name: "the Red Sea", lat: [12.5, 30], lon: [32, 43.5] },
  { name: "the Persian Gulf", lat: [23.5, 30.5], lon: [47.5, 56.5] },
  { name: "the Caribbean Sea", lat: [9, 22], lon: [-88, -60] },
  { name: "the Gulf of Mexico", lat: [18, 31], lon: [-98, -80.5] },
  { name: "Hudson Bay", lat: [51, 64.5], lon: [-95, -76.5] },
  { name: "the Labrador Sea", lat: [52, 62], lon: [-62, -45] },
  { name: "the North Sea", lat: [51, 61], lon: [-3.5, 9] },
  { name: "the Baltic Sea", lat: [53.5, 66], lon: [9.5, 30.5] },
  { name: "the Norwegian Sea", lat: [61.5, 72], lon: [-8, 16] },
  { name: "the Barents Sea", lat: [68, 80], lon: [16, 60] },
  { name: "the Bering Sea", lat: [51.5, 66], lon: [162, 180] },
  { name: "the Bering Sea", lat: [51.5, 66], lon: [-180, -157] },
  { name: "the Sea of Okhotsk", lat: [43.5, 62], lon: [135, 162] },
  { name: "the Sea of Japan", lat: [33.5, 52], lon: [127, 142] },
  { name: "the East China Sea", lat: [23, 33.5], lon: [117, 131] },
  { name: "the South China Sea", lat: [0, 23], lon: [102, 121] },
  { name: "the Philippine Sea", lat: [5, 33], lon: [121, 140] },
  { name: "the Bay of Bengal", lat: [5, 23], lon: [79.5, 95] },
  { name: "the Arabian Sea", lat: [5, 25.5], lon: [51, 76] },
  { name: "the Coral Sea", lat: [-25, -9], lon: [145, 165] },
  { name: "the Tasman Sea", lat: [-46, -29], lon: [150, 172] },
];

const inBox = (b: Box, lat: number, lon: number) => lat >= b.lat[0] && lat <= b.lat[1] && lon >= b.lon[0] && lon <= b.lon[1];

export function waterName(lat: number, lon: number): string {
  for (const s of SEAS) if (inBox(s, lat, lon)) return s.name;
  if (lat > 66) return "the Arctic Ocean";
  if (lat < -55) return "the Southern Ocean";
  if (lon >= -70 && lon <= 20) return "the Atlantic Ocean";
  if (lon > -100 && lon < -70) return lat >= 8 ? "the Atlantic Ocean" : "the Pacific Ocean";
  if (lon > 20 && lon <= 100) return lat < 30 ? "the Indian Ocean" : "the Pacific Ocean";
  if (lon > 100 && lon <= 147 && lat < -10 && lon < 130) return "the Indian Ocean";
  if (lon > 100 && lon <= 147 && lat < -30) return "the Indian Ocean";
  return "the Pacific Ocean";
}
