import type { DashboardChatPageContext } from "./types";

const MAX_PATH = 200;
const MAX_SEARCH = 300;

export function normalizePageContext(
  input: Partial<DashboardChatPageContext> | null | undefined,
): DashboardChatPageContext {
  const path = typeof input?.path === "string" ? input.path.trim() : "";
  const search = typeof input?.search === "string" ? input.search.trim() : "";
  return {
    path: path.slice(0, MAX_PATH) || "/dashboard",
    search: search.slice(0, MAX_SEARCH),
  };
}

export function buildAgentUserMessage(input: {
  question: string;
  page: DashboardChatPageContext;
  adminEmail: string | null;
}): string {
  const lines = [
    "[Contexto del panel]",
    `ruta: ${input.page.path}`,
    input.page.search ? `filtros: ${input.page.search}` : "filtros: ninguno",
    `admin: ${input.adminEmail ?? "desconocido"}`,
    "",
    "[Pregunta]",
    input.question.trim(),
  ];
  return lines.join("\n");
}
