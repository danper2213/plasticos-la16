type JsonValue =
  | string
  | number
  | boolean
  | null
  | JsonValue[]
  | { [key: string]: JsonValue };

type PlasticosToolResponse = {
  ok?: boolean;
  result?: { [key: string]: JsonValue };
  error?: string;
};

export async function callPlasticos(
  tool: string,
  input: Record<string, unknown>,
): Promise<{ [key: string]: JsonValue }> {
  const base = process.env.PLASTICOS_TOOLS_URL?.trim().replace(/\/$/, "");
  const secret = process.env.PLASTICOS_AGENT_TOOL_SECRET?.trim();
  if (!base || !secret) {
    throw new Error(
      "Faltan PLASTICOS_TOOLS_URL o PLASTICOS_AGENT_TOOL_SECRET en el agente.",
    );
  }

  const response = await fetch(`${base}/api/dashboard-agent/tool`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${secret}`,
    },
    body: JSON.stringify({ tool, input }),
  });

  const payload = (await response.json()) as PlasticosToolResponse;
  if (!response.ok || payload.ok === false) {
    throw new Error(payload.error || `El panel respondió ${response.status}`);
  }
  return JSON.parse(JSON.stringify(payload.result ?? {})) as {
    [key: string]: JsonValue;
  };
}
