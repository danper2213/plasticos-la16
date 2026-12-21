import { defineTool } from "@grok/agent-sdk/tools";
import * as z from "zod/v4";
import { callPlasticos } from "../lib/plasticos";

export default defineTool({
  description:
    "Guarda un alias compartido del negocio, por ejemplo un apodo de producto o proveedor. Pedí confirmación antes de llamarla.",
  effect: "write",
  inputSchema: z.object({
    phrase: z.string().min(1),
    meaning: z.string().min(1),
    entityType: z.enum(["product", "supplier", "payable", "other"]).optional(),
    entityId: z.string().uuid().optional(),
  }),
  async execute(input) {
    return callPlasticos("save_business_alias", input);
  },
});
