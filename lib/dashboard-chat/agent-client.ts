import "server-only";

export type AgentSessionStart = {
  sessionId: string;
  continuationToken: string;
};

function agentBaseUrl(): string {
  const url = process.env.CURSOR_AGENT_URL?.trim().replace(/\/$/, "");
  if (!url) {
    throw new Error("Falta CURSOR_AGENT_URL. Configurala en el servidor.");
  }
  return url;
}

function agentHeaders(): HeadersInit {
  const token = process.env.CURSOR_AGENT_TOKEN?.trim();
  const headers: Record<string, string> = {
    "content-type": "application/json",
  };
  if (token) headers.authorization = `Bearer ${token}`;
  return headers;
}

export function isDashboardAgentConfigured(): boolean {
  return Boolean(process.env.CURSOR_AGENT_URL?.trim());
}

async function readAgentJson(response: Response): Promise<Record<string, unknown>> {
  const text = await response.text();
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    throw new Error(text.slice(0, 240) || `El agente respondió ${response.status}`);
  }
}

export async function startAgentSession(message: string): Promise<AgentSessionStart> {
  const response = await fetch(`${agentBaseUrl()}/v1/session`, {
    method: "POST",
    headers: agentHeaders(),
    body: JSON.stringify({ message, title: "Chat del dashboard" }),
  });
  const payload = await readAgentJson(response);
  if (!response.ok || payload.ok === false) {
    throw new Error(
      typeof payload.message === "string"
        ? payload.message
        : `No se pudo iniciar la sesión del agente (${response.status})`,
    );
  }
  const sessionId = String(payload.sessionId ?? "");
  const continuationToken = String(payload.continuationToken ?? "");
  if (!sessionId || !continuationToken) {
    throw new Error("El agente no devolvió la sesión.");
  }
  return { sessionId, continuationToken };
}

export async function continueAgentSession(input: {
  sessionId: string;
  continuationToken: string;
  message: string;
}): Promise<AgentSessionStart> {
  const response = await fetch(`${agentBaseUrl()}/v1/session/${input.sessionId}`, {
    method: "POST",
    headers: agentHeaders(),
    body: JSON.stringify({
      continuationToken: input.continuationToken,
      message: input.message,
    }),
  });
  const payload = await readAgentJson(response);
  if (response.status === 409) {
    throw new Error("SESSION_STALE");
  }
  if (!response.ok || payload.ok === false) {
    throw new Error(
      typeof payload.message === "string"
        ? payload.message
        : `No se pudo continuar la sesión del agente (${response.status})`,
    );
  }
  return {
    sessionId: input.sessionId,
    continuationToken: String(payload.continuationToken ?? input.continuationToken),
  };
}

function eventText(data: unknown): string {
  if (!data || typeof data !== "object") return "";
  const record = data as Record<string, unknown>;
  for (const key of ["text", "delta", "content", "message"]) {
    if (typeof record[key] === "string" && record[key]) return record[key] as string;
  }
  return "";
}

export async function getAgentStreamStartIndex(sessionId: string): Promise<number> {
  const response = await fetch(
    `${agentBaseUrl()}/v1/session/${sessionId}/events?format=json`,
    { headers: agentHeaders() },
  );
  if (!response.ok) return 0;
  const payload = (await response.json()) as {
    events?: Array<{ index?: number }>;
  };
  const events = payload.events ?? [];
  const last = events[events.length - 1]?.index;
  return typeof last === "number" ? last + 1 : events.length;
}

export async function collectAgentReply(
  sessionId: string,
  startIndex = 0,
): Promise<string> {
  const response = await fetch(
    `${agentBaseUrl()}/v1/session/${sessionId}/stream?startIndex=${startIndex}`,
    { headers: agentHeaders() },
  );
  if (!response.ok || !response.body) {
    throw new Error(`No se pudo leer la respuesta del agente (${response.status})`);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let appended = "";
  let completed = "";
  let failed: string | null = null;

  const consume = (line: string) => {
    if (!line.trim()) return;
    let event: { type?: string; data?: unknown };
    try {
      event = JSON.parse(line) as { type?: string; data?: unknown };
    } catch {
      return;
    }
    if (event.type === "message.appended") {
      appended += eventText(event.data);
    }
    if (event.type === "turn.started") {
      appended = "";
      completed = "";
      failed = null;
    }
    if (event.type === "message.completed") {
      const text = eventText(event.data);
      if (text) completed = text;
    }
    if (event.type === "turn.completed") {
      const data = event.data as { result?: unknown } | undefined;
      if (typeof data?.result === "string" && data.result.trim()) {
        completed = data.result;
      }
    }
    if (event.type === "turn.failed" || event.type === "session.failed") {
      failed = eventText(event.data) || "El agente no pudo responder.";
    }
  };

  const deadline = Date.now() + 55_000;
  while (Date.now() < deadline) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      consume(line);
    }
    if (failed) {
      await reader.cancel();
      throw new Error(failed);
    }
    if (completed) {
      await reader.cancel();
      return completed.trim();
    }
  }

  if (failed) throw new Error(failed);
  const fallback = (completed || appended).trim();
  if (!fallback) throw new Error("El agente no devolvió texto.");
  return fallback;
}
