import { describe, expect, it } from "vitest";
import {
  measureLabel,
  parseCopInput,
  parseKgInput,
  rollCapital,
  splitWeight,
  sumRolls,
} from "./calc";

describe("rollCapital", () => {
  it("liquida el capital con el peso por el valor del kilo", () => {
    expect(rollCapital(12.4, 15_000)).toBe(186_000);
    expect(rollCapital(5, 0)).toBe(0);
    expect(rollCapital(0, 15_000)).toBe(0);
  });
});

describe("parseKgInput", () => {
  it("acepta coma o punto decimal", () => {
    expect(parseKgInput("12,5")).toBe(12.5);
    expect(parseKgInput("12.5 kg")).toBe(12.5);
    expect(parseKgInput("1.250,5")).toBe(1250.5);
    expect(parseKgInput("")).toBeNull();
    expect(parseKgInput("abc")).toBeNull();
  });
});

describe("parseCopInput", () => {
  it("lee miles con punto", () => {
    expect(parseCopInput("15.000")).toBe(15_000);
    expect(parseCopInput("$ 15.000,4")).toBe(15_000);
  });
});

describe("measureLabel", () => {
  it("arma la medida como en el papel", () => {
    expect(measureLabel(20, 30)).toBe("20×30");
    expect(measureLabel(20.5, 30)).toBe("20,5×30");
  });
});

describe("splitWeight", () => {
  it("descuenta una parte y liquida si no queda peso", () => {
    expect(splitWeight(10, 2.5)).toEqual({ kind: "partial", remainingKg: 7.5 });
    expect(splitWeight(10, 10)).toEqual({ kind: "full" });
    expect(splitWeight(10, 11).kind).toBe("invalid");
  });
});

describe("sumRolls", () => {
  it("suma kilos y capital de la medida", () => {
    const totals = sumRolls([{ weightKg: 10 }, { weightKg: 2.5 }], 1000);
    expect(totals).toEqual({ count: 2, weightKg: 12.5, capital: 12_500 });
  });
});
