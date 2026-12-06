export function isaTemperatureC(altFt: number): number {
  const altM = altFt / 3.28084;
  if (altM <= 11000) return 15 - 0.0065 * altM;
  if (altM <= 20000) return -56.5;
  return -56.5 + 0.001 * (altM - 20000);
}

export function outsideAirTempC(altFt: number, lat: number): number {
  const latAdj = 10 * Math.cos((lat * Math.PI) / 180) ** 2 - 5;
  return isaTemperatureC(altFt) + latAdj;
}

export function cToF(c: number): number {
  return (c * 9) / 5 + 32;
}
