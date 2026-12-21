import { NextResponse } from "next/server";
import { z } from "zod";
import {
  collectAgentReply,
  continueAgentSession,
  getAgentStreamStartIndex,
  isDashboardAgentConfigured,
  startAgentSession,
} from "@/lib/dashboard-chat/agent-client";
import { buildAgentUserMessage, normalizePageContext } from "@/lib/dashboard-chat/page-context";
import { requireAdminApi } from "@/lib/dashboard-chat/require-admin-api";
import { checkRateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const maxDuration = 60;

const bodySchema = z.object({
  threadId: z.string().uuid().optional(),
  message: z.string().trim().min(1).max(4000),
  path: z.string().max(200).optional(),
  search: z.string().max(300).optional(),
});

export async function GET() {
  const gate = await requireAdminApi();
  if (!gate.ok) return gate.response;

  const { data, error } = await gate.auth.supabase
    .from("dashboard_chat_threads")
    .select("id, title, updated_at")
    .eq("user_id", gate.auth.user.id)
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    return NextResponse.json(
      { error: "No se pudo leer el chat. ¿Aplicaste la migración del chat?" },
      { status: 500 },
    );
  }

  if (!data) {
    return NextResponse.json({
      configured: isDashboardAgentConfigured(),
      thread: null,
      messages: [],
    });
  }

  const messagesRes = await gate.auth.supabase
    .from("dashboard_chat_messages")
    .select("id, role, content, created_at")
    .eq("thread_id", data.id)
    .order("created_at", { ascending: true });

  if (messagesRes.error) {
    return NextResponse.json({ error: messagesRes.error.message }, { status: 500 });
  }

  return NextResponse.json({
    configured: isDashboardAgentConfigured(),
    thread: { id: data.id, title: data.title, updatedAt: data.updated_at },
    messages: (messagesRes.data ?? []).map((row) => ({
      id: row.id,
      role: row.role,
      content: row.content,
      createdAt: row.created_at,
    })),
  });
}

export async function POST(request: Request) {
  const gate = await requireAdminApi();
  if (!gate.ok) return gate.response;

  const limit = checkRateLimit(`dashboard-chat:${gate.auth.user.id}`, 20, 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: `Esperá ${limit.retryAfterSeconds}s antes de otro mensaje.` },
      { status: 429 },
    );
  }

  if (!isDashboardAgentConfigured()) {
    return NextResponse.json(
      {
        error:
          "El agente de Cursor todavía no está conectado. Configurá CURSOR_AGENT_URL en el servidor.",
      },
      { status: 503 },
    );
  }

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "JSON inválido" }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: "Mensaje no válido" }, { status: 400 });
  }

  const page = normalizePageContext({
    path: parsed.data.path,
    search: parsed.data.search,
  });
  const agentMessage = buildAgentUserMessage({
    question: parsed.data.message,
    page,
    adminEmail: gate.auth.user.email ?? null,
  });

  const supabase = gate.auth.supabase;
  let threadId = parsed.data.threadId ?? null;
  let sessionId: string | null = null;
  let continuationToken: string | null = null;

  if (threadId) {
    const { data: thread, error } = await supabase
      .from("dashboard_chat_threads")
      .select("id, agent_session_id, continuation_token")
      .eq("id", threadId)
      .eq("user_id", gate.auth.user.id)
      .maybeSingle();
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    if (!thread) {
      return NextResponse.json({ error: "No se encontró el hilo" }, { status: 404 });
    }
    sessionId = thread.agent_session_id;
    continuationToken = thread.continuation_token;
  } else {
    const { data: created, error } = await supabase
      .from("dashboard_chat_threads")
      .insert({
        user_id: gate.auth.user.id,
        title: parsed.data.message.slice(0, 80),
      })
      .select("id")
      .single();
    if (error || !created) {
      return NextResponse.json(
        { error: error?.message ?? "No se pudo crear el hilo" },
        { status: 500 },
      );
    }
    threadId = created.id;
  }

  const { error: userMessageError } = await supabase.from("dashboard_chat_messages").insert({
    thread_id: threadId,
    role: "user",
    content: parsed.data.message,
  });
  if (userMessageError) {
    return NextResponse.json({ error: userMessageError.message }, { status: 500 });
  }

  try {
    let startIndex = 0;
    const session =
      sessionId && continuationToken
        ? await (async () => {
            startIndex = await getAgentStreamStartIndex(sessionId as string);
            try {
              return await continueAgentSession({
                sessionId: sessionId as string,
                continuationToken: continuationToken as string,
                message: agentMessage,
              });
            } catch (error) {
              if (!(error instanceof Error) || error.message !== "SESSION_STALE") throw error;
              startIndex = 0;
              return startAgentSession(agentMessage);
            }
          })()
        : await startAgentSession(agentMessage);

    const reply = await collectAgentReply(session.sessionId, startIndex);

    await supabase
      .from("dashboard_chat_threads")
      .update({
        agent_session_id: session.sessionId,
        continuation_token: session.continuationToken,
        updated_at: new Date().toISOString(),
      })
      .eq("id", threadId)
      .eq("user_id", gate.auth.user.id);

    const { data: assistantRow, error: assistantError } = await supabase
      .from("dashboard_chat_messages")
      .insert({
        thread_id: threadId,
        role: "assistant",
        content: reply,
      })
      .select("id, role, content, created_at")
      .single();

    if (assistantError || !assistantRow) {
      return NextResponse.json(
        { error: assistantError?.message ?? "No se pudo guardar la respuesta" },
        { status: 500 },
      );
    }

    return NextResponse.json({
      threadId,
      message: {
        id: assistantRow.id,
        role: assistantRow.role,
        content: assistantRow.content,
        createdAt: assistantRow.created_at,
      },
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "El agente no pudo responder.";
    return NextResponse.json({ error: message, threadId }, { status: 502 });
  }
}
