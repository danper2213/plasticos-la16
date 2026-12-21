import { describe, expect, it } from "vitest";
import { buildAgentUserMessage, normalizePageContext } from "./page-context";

describe("dashboard chat page context", () => {
  it("completa ruta vacía y recorta filtros", () => {
    expect(normalizePageContext({ path: "  ", search: "q=vaso" })).toEqual({
      path: "/dashboard",
      search: "q=vaso",
    });
  });

  it("arma el mensaje con la pantalla actual", () => {
    const message = buildAgentUserMessage({
      question: "¿Qué le debo a este proveedor?",
      page: { path: "/dashboard/payables", search: "month=3&year=2026" },
      adminEmail: "admin@plasticos.test",
    });
    expect(message).toContain("ruta: /dashboard/payables");
    expect(message).toContain("filtros: month=3&year=2026");
    expect(message).toContain("¿Qué le debo a este proveedor?");
  });
});
