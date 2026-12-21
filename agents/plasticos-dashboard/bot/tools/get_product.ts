import { defineTool } from "@grok/agent-sdk/tools";
import * as z from "zod/v4";
import { callPlasticos } from "../lib/plasticos";

export default defineTool({
  description: "Lee un producto por id, con costo, precio, stock, proveedor y categoría.",
  effect: "read",
  inputSchema: z.object({
    id: z.string().uuid(),
  }),
  async execute(input) {
    return callPlasticos("get_product", input);
  },
});
