import "server-only";

import { GoogleGenAI, type Content, type Part } from "@google/genai";
import {
  geminiUserFacingMessage,
  isMissingGeminiModelError,
  isRetryableGeminiError,
} from "@/lib/gemini-errors";
import { geminiModelChain } from "@/lib/gemini-generate";
import { DASHBOARD_CHAT_FUNCTION_DECLARATIONS } from "./gemini-tools";
import { runDashboardChatTool } from "./run-tool";
import type { DashboardChatMessage, DashboardChatPageContext } from "./types";

const DEFAULT_CHAT_MODEL = "gemini-3.6-flash";
const MAX_TOOL_ROUNDS = 6;

const SYSTEM_INSTRUCTION = `Sos el asistente del panel de Plasticos LA 16.
Respondé en español, breve y con cifras en pesos colombianos.
Solo hablás con administradores.

1. No inventes precios, stock, saldos ni datos de un proveedor. Si no consultaste una herramienta, no des el dato.
2. Usá list_business_memory cuando un nombre corto o un apodo no coincida con una búsqueda directa.
3. Productos: search_products y get_product. Proveedores: search_suppliers y get_supplier. Facturas por pagar: search_payables y get_payable. Resumen del día: get_dashboard_summary.
4. El último mensaje trae la ruta y los filtros de la pantalla. Si dicen «esta factura» o «este proveedor», usá ese contexto.
5. save_business_alias solo después de que el administrador confirme que quiere guardar el apodo.
6. En esta etapa el chat consulta. Si piden registrar un pago o crear un registro, explicá que esa acción todavía no está disponible.

Si una consulta falla, decilo. No completes con supuestos.`;

function chatModel(): string {
  return (
    process.env.GEMINI_CHAT_MODEL?.trim() ||
    process.env.GEMINI_INVOICE_MODEL?.trim() ||
    DEFAULT_CHAT_MODEL
  );
}

function historyContents(messages: DashboardChatMessage[]): Content[] {
  return messages.map((message) => ({
    role: message.role === "assistant" ? "model" : "user",
    parts: [{ text: message.content }],
  }));
}

function pageContextText(page: DashboardChatPageContext, adminEmail: string | null): string {
  return [
    "[Contexto del panel]",
    `ruta: ${page.path}`,
    page.search ? `filtros: ${page.search}` : "filtros: ninguno",
    `admin: ${adminEmail ?? "desconocido"}`,
  ].join("\n");
}

async function generateTurn(input: {
  ai: GoogleGenAI;
  model: string;
  contents: Content[];
}): Promise<{ calls: Array<{ name: string; args: Record<string, unknown>; id?: string }>; text: string; content: Content | null }> {
  const response = await input.ai.models.generateContent({
    model: input.model,
    contents: input.contents,
    config: {
      systemInstruction: SYSTEM_INSTRUCTION,
      tools: [{ functionDeclarations: DASHBOARD_CHAT_FUNCTION_DECLARATIONS }],
    },
  });

  const calls = (response.functionCalls ?? [])
    .filter((call) => typeof call.name === "string" && call.name)
    .map((call) => ({
      name: call.name as string,
      args: (call.args ?? {}) as Record<string, unknown>,
      id: call.id,
    }));

  return {
    calls,
    text: response.text?.trim() ?? "",
    content: response.candidates?.[0]?.content ?? null,
  };
}

async function generateWithFallback(input: {
  ai: GoogleGenAI;
  contents: Content[];
}): Promise<{ calls: Array<{ name: string; args: Record<string, unknown>; id?: string }>; text: string; content: Content | null }> {
  const models = geminiModelChain(chatModel());
  let lastError: unknown;

  for (let index = 0; index < models.length; index += 1) {
    const model = models[index];
    try {
      return await generateTurn({ ai: input.ai, model, contents: input.contents });
    } catch (error) {
      lastError = error;
      const hasNext = index < models.length - 1;
      const canSkip = isRetryableGeminiError(error) || isMissingGeminiModelError(error);
      if (!hasNext || !canSkip) {
        throw new Error(geminiUserFacingMessage(error, "El chat no pudo responder."));
      }
    }
  }

  throw new Error(geminiUserFacingMessage(lastError, "El chat no pudo responder."));
}

export async function answerDashboardChat(input: {
  messages: DashboardChatMessage[];
  page: DashboardChatPageContext;
  adminEmail: string | null;
  adminUserId: string;
}): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("Falta GEMINI_API_KEY en el servidor.");
  }

  const ai = new GoogleGenAI({ apiKey });
  const contents = historyContents(input.messages);
  const last = contents[contents.length - 1];
  if (last?.role === "user") {
    const previous = last.parts?.[0] && "text" in last.parts[0] ? String(last.parts[0].text ?? "") : "";
    last.parts = [{ text: `${pageContextText(input.page, input.adminEmail)}\n\n[Pregunta]\n${previous}` }];
  }

  for (let round = 0; round < MAX_TOOL_ROUNDS; round += 1) {
    const turn = await generateWithFallback({ ai, contents });
    if (turn.calls.length === 0) {
      if (!turn.text) throw new Error("El chat no devolvió texto.");
      return turn.text;
    }

    if (turn.content) contents.push(turn.content);
    else {
      contents.push({
        role: "model",
        parts: turn.calls.map((call) => ({
          functionCall: { name: call.name, args: call.args, id: call.id },
        })),
      });
    }

    const responseParts: Part[] = [];
    for (const call of turn.calls) {
      try {
        const result = await runDashboardChatTool(call.name, call.args, {
          userId: input.adminUserId,
        });
        responseParts.push({
          functionResponse: {
            name: call.name,
            id: call.id,
            response: result,
          },
        });
      } catch (error) {
        responseParts.push({
          functionResponse: {
            name: call.name,
            id: call.id,
            response: {
              error: error instanceof Error ? error.message : "No se pudo consultar el panel.",
            },
          },
        });
      }
    }
    contents.push({ role: "user", parts: responseParts });
  }

  throw new Error("El chat hizo demasiadas consultas. Probá con una pregunta más concreta.");
}
