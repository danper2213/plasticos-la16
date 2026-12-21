import { defineTool } from "@grok/agent-sdk/tools";
import * as z from "zod/v4";
import { callPlasticos } from "../lib/plasticos";

export default defineTool({
  description: "Lee una factura por pagar, con saldo, abonos y datos del proveedor.",
  effect: "read",
  inputSchema: z.object({
    id: z.string().uuid(),
  }),
  async execute(input) {
    return callPlasticos("get_payable", input);
  },
});
