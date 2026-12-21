import { defineTool } from "@grok/agent-sdk/tools";
import * as z from "zod/v4";
import { callPlasticos } from "../lib/plasticos";

export default defineTool({
  description: "Busca proveedores activos por nombre o NIT. Incluye teléfono y datos bancarios.",
  effect: "read",
  inputSchema: z.object({
    query: z.string().optional(),
    limit: z.number().int().min(1).max(25).optional(),
  }),
  async execute(input) {
    return callPlasticos("search_suppliers", input);
  },
});
