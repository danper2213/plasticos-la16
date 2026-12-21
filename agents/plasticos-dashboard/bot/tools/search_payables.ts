import { defineTool } from "@grok/agent-sdk/tools";
import * as z from "zod/v4";
import { callPlasticos } from "../lib/plasticos";

export default defineTool({
  description:
    "Lista facturas por pagar. Puede filtrar por texto, estado o solo vencidas, y calcula el saldo pendiente.",
  effect: "read",
  inputSchema: z.object({
    query: z.string().optional(),
    status: z.enum(["pending", "paid", "all"]).optional(),
    overdueOnly: z.boolean().optional(),
    limit: z.number().int().min(1).max(40).optional(),
  }),
  async execute(input) {
    return callPlasticos("search_payables", input);
  },
});
