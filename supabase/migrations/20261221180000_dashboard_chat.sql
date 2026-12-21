-- Chat del dashboard: hilos personales por admin y memoria compartida del negocio.

CREATE TABLE IF NOT EXISTS public.dashboard_chat_threads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  agent_session_id text,
  continuation_token text,
  title text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS dashboard_chat_threads_user_updated_idx
  ON public.dashboard_chat_threads (user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS public.dashboard_chat_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  thread_id uuid NOT NULL REFERENCES public.dashboard_chat_threads (id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('user', 'assistant')),
  content text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS dashboard_chat_messages_thread_created_idx
  ON public.dashboard_chat_messages (thread_id, created_at);

CREATE TABLE IF NOT EXISTS public.dashboard_chat_memories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL CHECK (kind IN ('alias', 'fact', 'correction')),
  phrase text NOT NULL,
  meaning text NOT NULL,
  entity_type text,
  entity_id uuid,
  created_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS dashboard_chat_memories_kind_phrase_uidx
  ON public.dashboard_chat_memories (kind, lower(phrase));

ALTER TABLE public.dashboard_chat_threads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dashboard_chat_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dashboard_chat_memories ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admin owns dashboard chat threads" ON public.dashboard_chat_threads;
CREATE POLICY "Admin owns dashboard chat threads"
  ON public.dashboard_chat_threads
  FOR ALL
  TO authenticated
  USING (public.current_user_is_admin() AND user_id = auth.uid())
  WITH CHECK (public.current_user_is_admin() AND user_id = auth.uid());

DROP POLICY IF EXISTS "Admin owns dashboard chat messages" ON public.dashboard_chat_messages;
CREATE POLICY "Admin owns dashboard chat messages"
  ON public.dashboard_chat_messages
  FOR ALL
  TO authenticated
  USING (
    public.current_user_is_admin()
    AND EXISTS (
      SELECT 1
      FROM public.dashboard_chat_threads t
      WHERE t.id = thread_id AND t.user_id = auth.uid()
    )
  )
  WITH CHECK (
    public.current_user_is_admin()
    AND EXISTS (
      SELECT 1
      FROM public.dashboard_chat_threads t
      WHERE t.id = thread_id AND t.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Only admin can manage dashboard chat memories" ON public.dashboard_chat_memories;
CREATE POLICY "Only admin can manage dashboard chat memories"
  ON public.dashboard_chat_memories
  FOR ALL
  TO authenticated
  USING (public.current_user_is_admin())
  WITH CHECK (public.current_user_is_admin());

COMMENT ON TABLE public.dashboard_chat_threads IS
  'Hilos del chat del dashboard. Cada admin ve solo los suyos.';
COMMENT ON TABLE public.dashboard_chat_messages IS
  'Mensajes de un hilo del chat del dashboard.';
COMMENT ON TABLE public.dashboard_chat_memories IS
  'Alias, correcciones y hechos compartidos entre administradores.';
