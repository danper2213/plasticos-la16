import { defineAgent } from "@grok/agent-sdk";

export default defineAgent({
  name: "Plasticos LA 16",
  description:
    "Asistente del panel de Plasticos LA 16. Consulta productos, proveedores y facturas por pagar.",
  model: {
    id: "grok-4.7",
    params: [
      { id: "reasoning_effort", value: "high" },
      { id: "fast", value: "true" },
    ],
  },
  tools: [],
  local: {
    sandbox: true,
  },
  hosting: {
    // Agregar el host público del panel cuando exista, p. ej. "panel.ejemplo.com".
    egressDomains: [],
    secretNames: ["PLASTICOS_TOOLS_URL", "PLASTICOS_AGENT_TOOL_SECRET"],
  },
});
