import { defineTool } from "@grok/agent-sdk/tools";
import * as z from "zod/v4";
import { callPlasticos } from "../lib/plasticos";

export default defineTool({
  description:
    "Lee la ficha de un proveedor por id y sus facturas por pagar pendientes.",
  effect: "read",
  inputSchema: z.object({
    id: z.string().uuid(),
  }),
  async execute(input) {
    return callPlasticos("get_supplier", input);
  },
});
