import { defineTool } from "@grok/agent-sdk/tools";
import { callPlasticos } from "../lib/plasticos";

export default defineTool({
  description:
    "Resume el inicio del panel: saldo por pagar, facturas vencidas, productos sin stock y cuentas por cobrar.",
  effect: "read",
  async execute() {
    return callPlasticos("get_dashboard_summary", {});
  },
});
