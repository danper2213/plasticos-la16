import { defineEval } from "@grok/agent-sdk/evals";

export default defineEval({
  tags: ["smoke"],
  description: "Una pregunta de facturas vencidas consulta cuentas por pagar.",
  async test(t) {
    await t.send("¿Qué facturas por pagar están vencidas?");
    t.succeeded();
    t.calledTool("search_payables");
  },
});
