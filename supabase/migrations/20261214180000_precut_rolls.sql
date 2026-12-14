-- Inventario de rollos de precorte, agrupados por medida.
-- El capital no se guarda en cada rollo: peso × valor del kilo (precut_settings).

CREATE TABLE IF NOT EXISTS public.precut_settings (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  price_per_kg numeric NOT NULL DEFAULT 0 CHECK (price_per_kg >= 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.precut_settings (id, price_per_kg)
VALUES (1, 0)
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.precut_measures (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  label text NOT NULL,
  width_cm numeric NOT NULL CHECK (width_cm > 0),
  height_cm numeric NOT NULL CHECK (height_cm > 0),
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT precut_measures_label_key UNIQUE (label)
);

CREATE TABLE IF NOT EXISTS public.precut_rolls (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  measure_id uuid REFERENCES public.precut_measures (id) ON DELETE RESTRICT,
  measure_label text NOT NULL,
  weight_kg numeric NOT NULL CHECK (weight_kg > 0),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'liquidated')),
  capital_at_liquidation numeric CHECK (
    capital_at_liquidation IS NULL OR capital_at_liquidation >= 0
  ),
  liquidated_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT precut_rolls_liquidation_shape CHECK (
    (
      status = 'active'
      AND liquidated_at IS NULL
      AND capital_at_liquidation IS NULL
      AND measure_id IS NOT NULL
    )
    OR (
      status = 'liquidated'
      AND liquidated_at IS NOT NULL
      AND capital_at_liquidation IS NOT NULL
    )
  )
);

CREATE INDEX IF NOT EXISTS precut_rolls_active_measure_idx
  ON public.precut_rolls (measure_id, created_at)
  WHERE status = 'active';

CREATE INDEX IF NOT EXISTS precut_rolls_liquidated_at_idx
  ON public.precut_rolls (liquidated_at DESC)
  WHERE status = 'liquidated';

ALTER TABLE public.precut_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.precut_measures ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.precut_rolls ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated full access precut_settings" ON public.precut_settings;
CREATE POLICY "Authenticated full access precut_settings"
  ON public.precut_settings
  FOR ALL TO authenticated
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "Authenticated full access precut_measures" ON public.precut_measures;
CREATE POLICY "Authenticated full access precut_measures"
  ON public.precut_measures
  FOR ALL TO authenticated
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "Authenticated full access precut_rolls" ON public.precut_rolls;
CREATE POLICY "Authenticated full access precut_rolls"
  ON public.precut_rolls
  FOR ALL TO authenticated
  USING (true)
  WITH CHECK (true);

-- Medida que ya usan en el papel. Los pesos se cargan rollo a rollo.
INSERT INTO public.precut_measures (label, width_cm, height_cm, sort_order)
VALUES ('20×30', 20, 30, 0)
ON CONFLICT (label) DO NOTHING;

COMMENT ON TABLE public.precut_settings IS
  'Valor del kilo para liquidar el capital de los rollos de precorte.';
COMMENT ON TABLE public.precut_measures IS
  'Medidas de precorte (ej. 20×30). Cada una agrupa sus rollos.';
COMMENT ON TABLE public.precut_rolls IS
  'Rollo físico de precorte. Activo en inventario o liquidado (sale por su peso).';
