/** Capital de un rollo: su peso por el valor del kilo, en pesos enteros. */
export function rollCapital(weightKg: number, pricePerKg: number): number {
  const weight = Number(weightKg);
  const price = Number(pricePerKg);
  if (!Number.isFinite(weight) || !Number.isFinite(price) || weight <= 0 || price <= 0) {
    return 0;
  }
  return Math.round(weight * price);
}

export function roundKg(value: number): number {
  return Math.round((Number(value) || 0) * 1000) / 1000;
}

export function formatKg(value: number): string {
  const formatted = new Intl.NumberFormat("es-CO", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(Number(value) || 0);
  return `${formatted} kg`;
}

export function formatDim(value: number): string {
  const rounded = Math.round((Number(value) || 0) * 100) / 100;
  if (Number.isInteger(rounded)) return String(rounded);
  return String(rounded).replace(".", ",");
}

export function measureLabel(widthCm: number, heightCm: number): string {
  return `${formatDim(widthCm)}×${formatDim(heightCm)}`;
}

/** Acepta 12,5 y 12.5. Si hay punto y coma, el punto es miles (1.250,5). */
export function parseKgInput(input: string): number | null {
  const trimmed = input.trim().replace(/\s/g, "").replace(/kg/gi, "");
  if (!trimmed) return null;

  let normalized = trimmed;
  if (trimmed.includes(",") && trimmed.includes(".")) {
    normalized = trimmed.replace(/\./g, "").replace(",", ".");
  } else if (trimmed.includes(",")) {
    normalized = trimmed.replace(",", ".");
  }

  if (!/^\d+(\.\d+)?$/.test(normalized)) return null;
  const value = Number(normalized);
  if (!Number.isFinite(value)) return null;
  return roundKg(value);
}

/** Pesos colombianos: 15.000 y 15000,50. */
export function parseCopInput(input: string): number | null {
  const trimmed = input.trim().replace(/\$/g, "").replace(/\s/g, "");
  if (!trimmed) return null;
  const normalized = trimmed.replace(/\./g, "").replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(normalized)) return null;
  const value = Number(normalized);
  if (!Number.isFinite(value)) return null;
  return Math.round(value);
}

export type WeightUse =
  | { kind: "partial"; remainingKg: number }
  | { kind: "full" }
  | { kind: "invalid"; message: string };

/** Descontar kilos de un rollo. Si no queda peso, el rollo se liquida entero. */
export function splitWeight(currentKg: number, usedKg: number): WeightUse {
  const current = roundKg(currentKg);
  const used = roundKg(usedKg);
  if (!(used > 0)) {
    return { kind: "invalid", message: "Escribe cuántos kilos salen del rollo." };
  }
  const remaining = roundKg(current - used);
  if (remaining < -0.001) {
    return { kind: "invalid", message: "Ese rollo no tiene tantos kilos." };
  }
  if (remaining <= 0.001) return { kind: "full" };
  return { kind: "partial", remainingKg: remaining };
}

export function sumRolls(
  rolls: { weightKg: number }[],
  pricePerKg: number
): { count: number; weightKg: number; capital: number } {
  let weightKg = 0;
  let capital = 0;
  for (const roll of rolls) {
    weightKg += Number(roll.weightKg) || 0;
    capital += rollCapital(roll.weightKg, pricePerKg);
  }
  return { count: rolls.length, weightKg: roundKg(weightKg), capital };
}
