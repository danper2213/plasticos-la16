import { describe, expect, it } from "vitest";
import { dashboardChatBodySchema } from "./chat-request";

describe("dashboard chat request", () => {
  it("acepta el primer mensaje cuando todavía no hay hilo", () => {
    const parsed = dashboardChatBodySchema.safeParse({
      threadId: null,
      message: "¿Qué productos están sin existencias?",
      path: "/dashboard/products",
      search: "q=mezclador+plano",
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.threadId ?? null).toBeNull();
  });
});
