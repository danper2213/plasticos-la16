import { defineTool } from "@grok/agent-sdk/tools";
import * as z from "zod/v4";
import { callPlasticos } from "../lib/plasticos";

export default defineTool({
  description:
    "Busca productos activos por nombre, presentación o código. Devuelve costo, precio, stock y proveedor.",
  effect: "read",
  inputSchema: z.object({
    query: z.string().optional(),
    limit: z.number().int().min(1).max(25).optional(),
  }),
  async execute(input) {
    return callPlasticos("search_products", input);
  },
});
