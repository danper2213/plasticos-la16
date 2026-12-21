"use client";

import * as React from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { Loader2, MessageCircle, Send, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import type { DashboardChatMessage } from "@/lib/dashboard-chat/types";

type ChatState = {
  configured: boolean;
  threadId: string | null;
  messages: DashboardChatMessage[];
};

function suggestionsForPath(path: string): string[] {
  if (path.startsWith("/dashboard/payables")) {
    return [
      "¿Qué facturas están vencidas?",
      "¿Cuánto debo en total a proveedores?",
    ];
  }
  if (path.startsWith("/dashboard/proveedores")) {
    return ["Buscá un proveedor por nombre", "¿Qué facturas abiertas tiene?"];
  }
  if (path.startsWith("/dashboard/products")) {
    return ["¿Qué productos están sin existencias?", "Precio y stock de un producto"];
  }
  return [
    "¿Cómo está el inicio hoy?",
    "Facturas por pagar vencidas",
    "Productos sin existencias",
  ];
}

export function DashboardChatPanel() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [open, setOpen] = React.useState(false);
  const [loading, setLoading] = React.useState(false);
  const [sending, setSending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [draft, setDraft] = React.useState("");
  const [state, setState] = React.useState<ChatState>({
    configured: true,
    threadId: null,
    messages: [],
  });
  const bottomRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    void fetch("/api/dashboard-chat")
      .then(async (response) => {
        const payload = (await response.json()) as {
          configured?: boolean;
          configError?: string | null;
          thread?: { id: string } | null;
          messages?: DashboardChatMessage[];
          error?: string;
        };
        if (!response.ok) throw new Error(payload.error ?? "No se pudo abrir el chat");
        if (cancelled) return;
        setState({
          configured: payload.configured !== false,
          threadId: payload.thread?.id ?? null,
          messages: payload.messages ?? [],
        });
        if (payload.configured === false && payload.configError) {
          setError(payload.configError);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "No se pudo abrir el chat");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  React.useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [state.messages, sending, open]);

  async function send(text: string) {
    const message = text.trim();
    if (!message || sending) return;
    setSending(true);
    setError(null);
    setDraft("");
    const optimistic: DashboardChatMessage = {
      id: `local-${Date.now()}`,
      role: "user",
      content: message,
      createdAt: new Date().toISOString(),
    };
    setState((prev) => ({ ...prev, messages: [...prev.messages, optimistic] }));

    try {
      const response = await fetch("/api/dashboard-chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          ...(state.threadId ? { threadId: state.threadId } : {}),
          message,
          path: pathname,
          search: searchParams.toString(),
        }),
      });
      const payload = (await response.json()) as {
        threadId?: string;
        message?: DashboardChatMessage;
        error?: string;
      };
      if (!response.ok || !payload.message) {
        throw new Error(payload.error ?? "No se pudo enviar el mensaje");
      }
      setState((prev) => ({
        ...prev,
        threadId: payload.threadId ?? prev.threadId,
        messages: [...prev.messages, payload.message as DashboardChatMessage],
      }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo enviar el mensaje");
    } finally {
      setSending(false);
    }
  }

  const suggestions = suggestionsForPath(pathname);

  return (
    <>
      <Button
        type="button"
        onClick={() => setOpen(true)}
        className="fixed bottom-4 right-4 z-40 h-12 rounded-full px-4 shadow-lg lg:bottom-6 lg:right-6"
        aria-label="Abrir chat del panel"
      >
        <MessageCircle className="size-5" />
        Chat
      </Button>

      {open ? (
        <div className="fixed inset-0 z-50 flex items-end justify-end bg-black/30 p-0 sm:p-4">
          <button
            type="button"
            className="absolute inset-0 cursor-default"
            aria-label="Cerrar chat"
            onClick={() => setOpen(false)}
          />
          <section
            className={cn(
              "relative flex h-[100dvh] w-full flex-col border border-border bg-card shadow-2xl",
              "sm:h-[min(720px,calc(100dvh-2rem))] sm:max-w-md sm:rounded-2xl",
            )}
          >
            <header className="flex items-start justify-between gap-3 border-b border-border px-4 py-3">
              <div>
                <h2 className="text-base font-semibold text-foreground">Asistente del panel</h2>
                <p className="text-xs text-muted-foreground">
                  Consulta productos, proveedores y facturas con el contexto de esta pantalla.
                </p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => setOpen(false)}
                aria-label="Cerrar chat"
              >
                <X className="size-4" />
              </Button>
            </header>

            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3">
              {loading ? (
                <p className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Loader2 className="size-4 animate-spin" />
                  Cargando conversación…
                </p>
              ) : null}

              {!loading && !state.configured ? (
                <p className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-foreground">
                  El chat todavía no está configurado en el servidor. Hace falta
                  GEMINI_API_KEY y SUPABASE_SERVICE_ROLE_KEY.
                </p>
              ) : null}

              {!loading && state.messages.length === 0 ? (
                <div className="space-y-2">
                  <p className="text-sm text-muted-foreground">
                    Preguntá por un producto, un proveedor o una factura. Uso la pantalla en la
                    que estás.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {suggestions.map((item) => (
                      <button
                        key={item}
                        type="button"
                        className="rounded-full border border-border bg-background px-3 py-1 text-xs text-foreground hover:bg-muted"
                        disabled={sending || !state.configured}
                        onClick={() => void send(item)}
                      >
                        {item}
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}

              {state.messages.map((message) => (
                <div
                  key={message.id}
                  className={cn(
                    "max-w-[90%] rounded-2xl px-3 py-2 text-sm whitespace-pre-wrap",
                    message.role === "user"
                      ? "ml-auto bg-primary text-primary-foreground"
                      : "bg-muted text-foreground",
                  )}
                >
                  {message.content}
                </div>
              ))}

              {sending ? (
                <p className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Loader2 className="size-3.5 animate-spin" />
                  Consultando el panel…
                </p>
              ) : null}

              {error ? (
                <p className="rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
                  {error}
                </p>
              ) : null}
              <div ref={bottomRef} />
            </div>

            <form
              className="border-t border-border p-3"
              onSubmit={(event) => {
                event.preventDefault();
                void send(draft);
              }}
            >
              <div className="flex items-end gap-2">
                <Textarea
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  placeholder="Escribí tu pregunta…"
                  rows={2}
                  className="min-h-[64px] resize-none"
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && !event.shiftKey) {
                      event.preventDefault();
                      void send(draft);
                    }
                  }}
                />
                <Button type="submit" size="icon" disabled={sending || !state.configured || !draft.trim()} aria-label="Enviar">
                  <Send className="size-4" />
                </Button>
              </div>
            </form>
          </section>
        </div>
      ) : null}
    </>
  );
}
