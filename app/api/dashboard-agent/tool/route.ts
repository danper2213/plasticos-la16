import { NextResponse } from "next/server";
import { runDashboardChatTool } from "@/lib/dashboard-chat/run-tool";
import { isDashboardChatToolName } from "@/lib/dashboard-chat/types";

export const runtime = "nodejs";
export const maxDuration = 30;

function authorized(request: Request): boolean {
  const secret = process.env.PLASTICOS_AGENT_TOOL_SECRET?.trim();
  if (!secret) return false;
  const header = request.headers.get("authorization") ?? "";
  return header === `Bearer ${secret}`;
}

export async function POST(request: Request) {
  if (!process.env.PLASTICOS_AGENT_TOOL_SECRET?.trim()) {
    return NextResponse.json(
      { error: "Falta PLASTICOS_AGENT_TOOL_SECRET en el servidor." },
      { status: 503 },
    );
  }
  if (!authorized(request)) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  let body: { tool?: unknown; input?: unknown };
  try {
    body = (await request.json()) as { tool?: unknown; input?: unknown };
  } catch {
    return NextResponse.json({ error: "JSON inválido" }, { status: 400 });
  }

  const tool = typeof body.tool === "string" ? body.tool : "";
  if (!isDashboardChatToolName(tool)) {
    return NextResponse.json({ error: "Herramienta desconocida" }, { status: 400 });
  }

  try {
    const result = await runDashboardChatTool(tool, body.input ?? {});
    return NextResponse.json({ ok: true, result });
  } catch (error) {
    const message = error instanceof Error ? error.message : "No se pudo consultar";
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}
