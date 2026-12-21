import { describe, expect, it } from "vitest";
import { dashboardChatDeclarationsCoverTools } from "./gemini-tools";

describe("dashboard chat gemini tools", () => {
  it("declara una función por cada herramienta del panel", () => {
    expect(dashboardChatDeclarationsCoverTools()).toBe(true);
  });
});
