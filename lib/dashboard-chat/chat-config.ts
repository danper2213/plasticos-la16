import "server-only";

export function isDashboardChatConfigured(): boolean {
  return Boolean(
    process.env.GEMINI_API_KEY?.trim() && process.env.SUPABASE_SERVICE_ROLE_KEY?.trim(),
  );
}

export function dashboardChatConfigError(): string | null {
  if (!process.env.GEMINI_API_KEY?.trim()) {
    return "Falta GEMINI_API_KEY en el servidor. El chat la usa para consultar el panel.";
  }
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) {
    return "Falta SUPABASE_SERVICE_ROLE_KEY en el servidor. El chat la usa para leer los datos del panel.";
  }
  return null;
}
