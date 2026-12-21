import { defineTool } from "@grok/agent-sdk/tools";
import * as z from "zod/v4";
import { callPlasticos } from "../lib/plasticos";

export default defineTool({
  description:
    "Lee alias, correcciones y hechos compartidos del negocio. Usala cuando un apodo no aparece en la búsqueda.",
  effect: "read",
  inputSchema: z.object({
    query: z.string().optional(),
    limit: z.number().int().min(1).max(40).optional(),
  }),
  async execute(input) {
    return callPlasticos("list_business_memory", input);
  },
});
