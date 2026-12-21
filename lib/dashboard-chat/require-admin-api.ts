import { NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import type { User } from "@supabase/supabase-js";

export type AdminApiAuth = {
  supabase: Awaited<ReturnType<typeof createClient>>;
  user: User;
};

export async function requireAdminApi(): Promise<
  { ok: true; auth: AdminApiAuth } | { ok: false; response: NextResponse }
> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return {
      ok: false,
      response: NextResponse.json({ error: "No autenticado" }, { status: 401 }),
    };
  }

  const { data } = await supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", user.id)
    .maybeSingle();

  if (data?.role !== "admin") {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "El chat del panel es solo para administradores" },
        { status: 403 },
      ),
    };
  }

  return { ok: true, auth: { supabase, user } };
}
