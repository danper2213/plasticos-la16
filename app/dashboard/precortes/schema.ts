import { z } from "zod";

export const precutMeasureSchema = z.object({
  widthCm: z.number().gt(0, "El ancho debe ser mayor que cero").max(500, "El ancho es demasiado grande"),
  heightCm: z.number().gt(0, "El alto debe ser mayor que cero").max(500, "El alto es demasiado grande"),
});

export const precutPriceSchema = z
  .number()
  .min(0, "El valor no puede ser negativo")
  .max(50_000_000, "El valor del kilo es demasiado alto");

export const precutWeightSchema = z
  .number()
  .gt(0, "El peso debe ser mayor que cero")
  .max(2_000, "El peso es demasiado alto");

export const precutIdSchema = z.string().uuid("Identificador no válido");

export const precutRollCreateSchema = z.object({
  measureId: precutIdSchema,
  weightKg: precutWeightSchema,
});

export const precutRollWeightSchema = z.object({
  rollId: precutIdSchema,
  weightKg: precutWeightSchema,
});

export const precutRollDiscountSchema = z.object({
  rollId: precutIdSchema,
  usedKg: precutWeightSchema,
});
