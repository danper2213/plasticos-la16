"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/utils/supabase/require-user";
import { measureLabel, rollCapital, roundKg } from "./calc";
import {
  precutIdSchema,
  precutMeasureSchema,
  precutPriceSchema,
  precutRollCreateSchema,
  precutRollDiscountSchema,
  precutRollWeightSchema,
} from "./schema";

function formatZodError(error: { issues: { message: string }[] }): string {
  return error.issues.map((issue) => issue.message).join(" · ") || "Datos no válidos";
}

function toNumber(value: unknown): number {
  return Number(value) || 0;
}

export interface PrecutRoll {
  id: string;
  measureId: string;
  weightKg: number;
  createdAt: string;
}

export interface PrecutMeasure {
  id: string;
  label: string;
  widthCm: number;
  heightCm: number;
  sortOrder: number;
  rolls: PrecutRoll[];
}

export interface PrecutLiquidation {
  id: string;
  measureLabel: string;
  weightKg: number;
  capital: number;
  liquidatedAt: string;
}

export interface PrecutBoard {
  pricePerKg: number;
  measures: PrecutMeasure[];
  liquidations: PrecutLiquidation[];
}

export type PrecutLoad =
  | { ok: true; data: PrecutBoard }
  | { ok: false; error: string };

function missingTable(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  return error.code === "42P01" || message.includes("precut_");
}

const PATH = "/dashboard/precortes";

function revalidate() {
  revalidatePath(PATH);
}

export async function getPrecutBoard(): Promise<PrecutLoad> {
  const { supabase } = await requireUser();

  const [settingsRes, measuresRes, rollsRes, liquidationsRes] = await Promise.all([
    supabase.from("precut_settings").select("price_per_kg").eq("id", 1).maybeSingle(),
    supabase
      .from("precut_measures")
      .select("id, label, width_cm, height_cm, sort_order")
      .order("sort_order", { ascending: true })
      .order("label", { ascending: true }),
    supabase
      .from("precut_rolls")
      .select("id, measure_id, weight_kg, created_at")
      .eq("status", "active")
      .order("created_at", { ascending: true }),
    supabase
      .from("precut_rolls")
      .select("id, measure_label, weight_kg, capital_at_liquidation, liquidated_at")
      .eq("status", "liquidated")
      .order("liquidated_at", { ascending: false })
      .limit(12),
  ]);

  const firstError = settingsRes.error ?? measuresRes.error ?? rollsRes.error ?? liquidationsRes.error;
  if (firstError) {
    console.error("getPrecutBoard error:", firstError);
    if (missingTable(firstError)) {
      return {
        ok: false,
        error: "Falta aplicar la migración de precortes en Supabase.",
      };
    }
    return { ok: false, error: "No se pudo cargar el inventario de precortes." };
  }

  const rollsByMeasure = new Map<string, PrecutRoll[]>();
  for (const row of (rollsRes.data ?? []) as Record<string, unknown>[]) {
    const measureId = String(row.measure_id ?? "");
    if (!measureId) continue;
    const roll: PrecutRoll = {
      id: String(row.id),
      measureId,
      weightKg: roundKg(toNumber(row.weight_kg)),
      createdAt: String(row.created_at ?? ""),
    };
    const list = rollsByMeasure.get(measureId) ?? [];
    list.push(roll);
    rollsByMeasure.set(measureId, list);
  }

  const measures: PrecutMeasure[] = ((measuresRes.data ?? []) as Record<string, unknown>[]).map(
    (row) => {
      const id = String(row.id);
      return {
        id,
        label: String(row.label ?? ""),
        widthCm: toNumber(row.width_cm),
        heightCm: toNumber(row.height_cm),
        sortOrder: toNumber(row.sort_order),
        rolls: rollsByMeasure.get(id) ?? [],
      };
    }
  );

  const liquidations: PrecutLiquidation[] = (
    (liquidationsRes.data ?? []) as Record<string, unknown>[]
  ).map((row) => ({
    id: String(row.id),
    measureLabel: String(row.measure_label ?? ""),
    weightKg: roundKg(toNumber(row.weight_kg)),
    capital: Math.round(toNumber(row.capital_at_liquidation)),
    liquidatedAt: String(row.liquidated_at ?? ""),
  }));

  return {
    ok: true,
    data: {
      pricePerKg: Math.round(toNumber(settingsRes.data?.price_per_kg)),
      measures,
      liquidations,
    },
  };
}

async function readPricePerKg(
  supabase: Awaited<ReturnType<typeof requireUser>>["supabase"]
): Promise<number> {
  const { data, error } = await supabase
    .from("precut_settings")
    .select("price_per_kg")
    .eq("id", 1)
    .maybeSingle();
  if (error || !data) return 0;
  return Math.round(toNumber((data as { price_per_kg?: unknown }).price_per_kg));
}

export async function setPrecutPricePerKg(input: unknown) {
  const parsed = precutPriceSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false as const, error: formatZodError(parsed.error) };
  }

  const { supabase } = await requireUser();
  const { error } = await supabase.from("precut_settings").upsert({
    id: 1,
    price_per_kg: parsed.data,
    updated_at: new Date().toISOString(),
  });

  if (error) {
    console.error("setPrecutPricePerKg error:", error);
    return { success: false as const, error: "No se pudo guardar el valor del kilo." };
  }

  revalidate();
  return { success: true as const, pricePerKg: parsed.data };
}

export async function createPrecutMeasure(input: unknown) {
  const parsed = precutMeasureSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false as const, error: formatZodError(parsed.error) };
  }

  const widthCm = roundKg(parsed.data.widthCm);
  const heightCm = roundKg(parsed.data.heightCm);
  if (widthCm <= 0 || heightCm <= 0) {
    return { success: false as const, error: "El ancho y el alto deben ser mayores que cero." };
  }
  const label = measureLabel(widthCm, heightCm);
  const { supabase } = await requireUser();

  const { data: last } = await supabase
    .from("precut_measures")
    .select("sort_order")
    .order("sort_order", { ascending: false })
    .limit(1)
    .maybeSingle();

  const sortOrder = toNumber((last as { sort_order?: unknown } | null)?.sort_order) + 1;

  const { data, error } = await supabase
    .from("precut_measures")
    .insert({
      label,
      width_cm: widthCm,
      height_cm: heightCm,
      sort_order: sortOrder,
    })
    .select("id, label, width_cm, height_cm, sort_order")
    .single();

  if (error) {
    const message = (error.message ?? "").toLowerCase();
    if (error.code === "23505" || message.includes("duplicate") || message.includes("unique")) {
      return { success: false as const, error: `La medida ${label} ya existe.` };
    }
    console.error("createPrecutMeasure error:", error);
    return { success: false as const, error: "No se pudo crear la medida." };
  }

  revalidate();
  const row = data as Record<string, unknown>;
  const measure: PrecutMeasure = {
    id: String(row.id),
    label: String(row.label),
    widthCm: toNumber(row.width_cm),
    heightCm: toNumber(row.height_cm),
    sortOrder: toNumber(row.sort_order),
    rolls: [],
  };
  return { success: true as const, measure };
}

export async function deletePrecutMeasure(id: unknown) {
  const parsed = precutIdSchema.safeParse(id);
  if (!parsed.success) {
    return { success: false as const, error: formatZodError(parsed.error) };
  }

  const { supabase } = await requireUser();
  const { count, error: countError } = await supabase
    .from("precut_rolls")
    .select("id", { count: "exact", head: true })
    .eq("measure_id", parsed.data)
    .eq("status", "active");

  if (countError) {
    return { success: false as const, error: "No se pudo revisar la medida." };
  }
  if ((count ?? 0) > 0) {
    return {
      success: false as const,
      error: "Liquida los rollos de esta medida antes de quitarla.",
    };
  }

  const { error: historyError } = await supabase
    .from("precut_rolls")
    .delete()
    .eq("measure_id", parsed.data)
    .eq("status", "liquidated");

  if (historyError) {
    return { success: false as const, error: "No se pudo quitar el historial de la medida." };
  }

  const { error } = await supabase.from("precut_measures").delete().eq("id", parsed.data);
  if (error) {
    console.error("deletePrecutMeasure error:", error);
    return { success: false as const, error: "No se pudo eliminar la medida." };
  }

  revalidate();
  return { success: true as const };
}

export async function createPrecutRoll(input: unknown) {
  const parsed = precutRollCreateSchema.safeParse(input);

  if (!parsed.success) {
    return { success: false as const, error: formatZodError(parsed.error) };
  }

  const { supabase } = await requireUser();
  const { data: measure, error: measureError } = await supabase
    .from("precut_measures")
    .select("id, label")
    .eq("id", parsed.data.measureId)
    .maybeSingle();

  if (measureError || !measure) {
      return { success: false as const, error: "No encontramos esa medida." };
  }

  const weightKg = roundKg(parsed.data.weightKg);
  if (weightKg <= 0) {
    return { success: false as const, error: "El peso debe ser mayor que cero." };
  }
  const { data, error } = await supabase
    .from("precut_rolls")
    .insert({
      measure_id: parsed.data.measureId,
      measure_label: String((measure as { label: string }).label),
      weight_kg: weightKg,
      status: "active",
    })
    .select("id, measure_id, weight_kg, created_at")
    .single();

  if (error || !data) {
    console.error("createPrecutRoll error:", error);
    return { success: false as const, error: "No se pudo agregar el rollo." };
  }

  revalidate();
  const row = data as Record<string, unknown>;
  const roll: PrecutRoll = {
    id: String(row.id),
    measureId: String(row.measure_id),
    weightKg: roundKg(toNumber(row.weight_kg)),
    createdAt: String(row.created_at ?? ""),
  };
  return { success: true as const, roll };
}

export async function updatePrecutRollWeight(input: unknown) {
  const parsed = precutRollWeightSchema.safeParse(input);

  if (!parsed.success) {
    return { success: false as const, error: formatZodError(parsed.error) };
  }

  const { supabase } = await requireUser();
  const weightKg = roundKg(parsed.data.weightKg);
  if (weightKg <= 0) {
    return { success: false as const, error: "El peso debe ser mayor que cero." };
  }
  const { data, error } = await supabase
    .from("precut_rolls")
    .update({ weight_kg: weightKg, updated_at: new Date().toISOString() })
    .eq("id", parsed.data.rollId)
    .eq("status", "active")
    .select("id")
    .maybeSingle();

  if (error) {
    console.error("updatePrecutRollWeight error:", error);
    return { success: false as const, error: "No se pudo corregir el peso." };
  }
  if (!data) {
    return { success: false as const, error: "Ese rollo ya no está en inventario." };
  }

  revalidate();
  return { success: true as const, weightKg };
}

async function liquidateRoll(
  supabase: Awaited<ReturnType<typeof requireUser>>["supabase"],
  rollId: string,
  weightKg: number,
  pricePerKg: number
) {
  const capital = rollCapital(weightKg, pricePerKg);
  const { data, error } = await supabase
    .from("precut_rolls")
    .update({
      status: "liquidated",
      weight_kg: weightKg,
      capital_at_liquidation: capital,
      liquidated_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", rollId)
    .eq("status", "active")
    .select("id, measure_label, weight_kg, capital_at_liquidation, liquidated_at")
    .maybeSingle();

  if (error) {
    console.error("liquidateRoll error:", error);
    return { success: false as const, error: "No se pudo liquidar el rollo." };
  }
  if (!data) {
    return { success: false as const, error: "Ese rollo ya no está en inventario." };
  }

  const row = data as Record<string, unknown>;
  const liquidation: PrecutLiquidation = {
    id: String(row.id),
    measureLabel: String(row.measure_label ?? ""),
    weightKg: roundKg(toNumber(row.weight_kg)),
    capital: Math.round(toNumber(row.capital_at_liquidation)),
    liquidatedAt: String(row.liquidated_at ?? ""),
  };
  return { success: true as const, liquidation };
}

export async function discountPrecutRoll(input: unknown) {
  const parsed = precutRollDiscountSchema.safeParse(input);

  if (!parsed.success) {
    return { success: false as const, error: formatZodError(parsed.error) };
  }

  const { supabase } = await requireUser();
  const { data: current, error: readError } = await supabase
    .from("precut_rolls")
    .select("id, weight_kg")
    .eq("id", parsed.data.rollId)
    .eq("status", "active")
    .maybeSingle();

  if (readError || !current) {
    return { success: false as const, error: "Ese rollo ya no está en inventario." };
  }

  const currentKg = roundKg(toNumber((current as { weight_kg?: unknown }).weight_kg));
  const usedKg = roundKg(parsed.data.usedKg);
  const remaining = roundKg(currentKg - usedKg);

  if (remaining < -0.001) {
    return { success: false as const, error: "Ese rollo no tiene tantos kilos." };
  }

  if (remaining <= 0.001) {
    const pricePerKg = await readPricePerKg(supabase);
    const result = await liquidateRoll(supabase, parsed.data.rollId, currentKg, pricePerKg);
    if (!result.success) return result;
    revalidate();
    return { success: true as const, kind: "liquidated" as const, liquidation: result.liquidation };
  }

  const { error } = await supabase
    .from("precut_rolls")
    .update({ weight_kg: remaining, updated_at: new Date().toISOString() })
    .eq("id", parsed.data.rollId)
    .eq("status", "active");

  if (error) {
    console.error("discountPrecutRoll error:", error);
    return { success: false as const, error: "No se pudo descontar el peso." };
  }

  revalidate();
  return { success: true as const, kind: "partial" as const, weightKg: remaining };
}

export async function liquidatePrecutRoll(id: unknown) {
  const parsed = precutIdSchema.safeParse(id);
  if (!parsed.success) {
    return { success: false as const, error: formatZodError(parsed.error) };
  }

  const { supabase } = await requireUser();
  const { data: current, error: readError } = await supabase
    .from("precut_rolls")
    .select("weight_kg")
    .eq("id", parsed.data)
    .eq("status", "active")
    .maybeSingle();

  if (readError || !current) {
    return { success: false as const, error: "Ese rollo ya no está en inventario." };
  }

  const pricePerKg = await readPricePerKg(supabase);
  const result = await liquidateRoll(
    supabase,
    parsed.data,
    roundKg(toNumber((current as { weight_kg?: unknown }).weight_kg)),
    pricePerKg
  );
  if (!result.success) return result;
  revalidate();
  return result;
}

export async function restorePrecutRoll(id: unknown) {
  const parsed = precutIdSchema.safeParse(id);
  if (!parsed.success) {
    return { success: false as const, error: formatZodError(parsed.error) };
  }

  const { supabase } = await requireUser();
  const { data: row, error: readError } = await supabase
    .from("precut_rolls")
    .select("id, measure_id, weight_kg, created_at")
    .eq("id", parsed.data)
    .eq("status", "liquidated")
    .maybeSingle();

  if (readError || !row) {
    return { success: false as const, error: "No encontramos esa liquidación." };
  }

  const record = row as Record<string, unknown>;
  if (!record.measure_id) {
    return { success: false as const, error: "La medida de ese rollo ya no existe." };
  }

  const { error } = await supabase
    .from("precut_rolls")
    .update({
      status: "active",
      capital_at_liquidation: null,
      liquidated_at: null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", parsed.data)
    .eq("status", "liquidated");

  if (error) {
    console.error("restorePrecutRoll error:", error);
    return { success: false as const, error: "No se pudo devolver el rollo al inventario." };
  }

  revalidate();
  const roll: PrecutRoll = {
    id: String(record.id),
    measureId: String(record.measure_id),
    weightKg: roundKg(toNumber(record.weight_kg)),
    createdAt: String(record.created_at ?? ""),
  };
  return { success: true as const, roll };
}
