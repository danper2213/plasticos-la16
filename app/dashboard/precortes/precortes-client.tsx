"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import { es } from "date-fns/locale";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { toast } from "sonner";
import {
  Check,
  ChevronDown,
  CircleMinus,
  Cylinder,
  Pencil,
  Plus,
  RotateCcw,
  Scale,
  Trash2,
  Wallet,
} from "lucide-react";
import { DashboardPageHeader } from "@/components/layout/dashboard-page-header";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { formatCop } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  createPrecutMeasure,
  createPrecutRoll,
  deletePrecutMeasure,
  liquidatePrecutRoll,
  restorePrecutRoll,
  setPrecutPricePerKg,
  updatePrecutRollWeight,
  type PrecutBoard,
  type PrecutLiquidation,
  type PrecutLoad,
  type PrecutMeasure,
  type PrecutRoll,
} from "./actions";
import { formatKg, measureLabel, parseCopInput, parseKgInput, rollCapital, sumRolls } from "./calc";

function measurePreview(width: string, height: string): string | null {
  const widthCm = parseKgInput(width);
  const heightCm = parseKgInput(height);
  if (widthCm == null || heightCm == null || widthCm <= 0 || heightCm <= 0) return null;
  return measureLabel(widthCm, heightCm);
}

function formatMeasureTitle(label: string): string {
  return label.replace("×", " × ");
}

function formatWhen(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return format(date, "d MMM, HH:mm", { locale: es });
}

function Metric({
  label,
  value,
  hint,
  icon: Icon,
  children,
}: {
  label: string;
  value?: string;
  hint: string;
  icon: React.ComponentType<{ className?: string }>;
  children?: React.ReactNode;
}) {
  return (
    <Card className="border-border/80 bg-card shadow-sm">
      <CardHeader className="flex flex-row items-start justify-between space-y-0 pb-2">
        <CardDescription className="text-xs font-medium uppercase tracking-wide">
          {label}
        </CardDescription>
        <span className="flex size-8 items-center justify-center rounded-lg bg-muted text-muted-foreground">
          <Icon className="size-4" aria-hidden />
        </span>
      </CardHeader>
      <CardContent>
        {children ?? (
          <p className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-zinc-50">
            {value}
          </p>
        )}
        <p className="mt-1 text-xs text-muted-foreground">{hint}</p>
      </CardContent>
    </Card>
  );
}

export function PrecortesClient({ result }: { result: PrecutLoad }) {
  if (!result.ok) {
    return (
      <>
        <DashboardPageHeader
          title="Precortes"
          icon={Cylinder}
          description="Inventario de rollos por medida."
        />
        <Card>
          <CardHeader>
            <CardTitle>No se pudo abrir el inventario</CardTitle>
            <CardDescription>{result.error}</CardDescription>
          </CardHeader>
        </Card>
      </>
    );
  }

  return <PrecortesBoard initial={result.data} />;
}

function PrecortesBoard({ initial }: { initial: PrecutBoard }) {
  const router = useRouter();
  const [board, setBoard] = React.useState(initial);
  const [pending, setPending] = React.useState<string | null>(null);
  const [composerOpen, setComposerOpen] = React.useState(false);
  const [width, setWidth] = React.useState("20");
  const [height, setHeight] = React.useState("30");
  const [measureToDelete, setMeasureToDelete] = React.useState<PrecutMeasure | null>(null);
  const [measureFilter, setMeasureFilter] = React.useState<string | null>(null);

  React.useEffect(() => {
    setBoard(initial);
  }, [initial]);

  const totals = React.useMemo(() => {
    const rolls = board.measures.flatMap((measure) => measure.rolls);
    return sumRolls(rolls, board.pricePerKg);
  }, [board]);

  const selectedMeasureId =
    measureFilter && board.measures.some((measure) => measure.id === measureFilter)
      ? measureFilter
      : null;
  const visibleMeasures = selectedMeasureId
    ? board.measures.filter((measure) => measure.id === selectedMeasureId)
    : board.measures;

  async function run(key: string, task: () => Promise<boolean | void>) {
    setPending(key);
    try {
      return await task();
    } finally {
      setPending(null);
      router.refresh();
    }
  }

  async function savePrice(raw: string) {
    const price = parseCopInput(raw);
    if (price == null) {
      toast.error("Escribe el valor del kilo, por ejemplo 15.000.");
      return;
    }
    await run("price", async () => {
      const result = await setPrecutPricePerKg(price);
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      setBoard((prev) => ({ ...prev, pricePerKg: result.pricePerKg }));
      toast.success("Valor del kilo actualizado. El capital de cada rollo ya cambió.");
    });
  }

  async function addMeasure(event: React.FormEvent) {
    event.preventDefault();
    const widthCm = parseKgInput(width);
    const heightCm = parseKgInput(height);
    if (widthCm == null || heightCm == null || widthCm <= 0 || heightCm <= 0) {
      toast.error("Escribe el ancho y el alto en centímetros.");
      return;
    }
    await run("measure", async () => {
      const result = await createPrecutMeasure({ widthCm, heightCm });
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      setBoard((prev) => ({ ...prev, measures: [...prev.measures, result.measure] }));
      setMeasureFilter(result.measure.id);
      setComposerOpen(false);
      toast.success(`Medida ${formatMeasureTitle(result.measure.label)} lista.`);
    });
  }

  return (
    <>
      <DashboardPageHeader
        title="Precortes"
        icon={Cylinder}
        description="Cada rollo queda en su medida, con su peso. El capital es ese peso por el valor del kilo. Al darlo de baja, sale del stock."
        actions={
          <Button type="button" onClick={() => setComposerOpen((open) => !open)}>
            <Plus className="size-4" aria-hidden />
            Nueva medida
          </Button>
        }
      />

      {board.pricePerKg <= 0 ? (
        <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-950 dark:text-amber-100">
          Define el valor del kilo para ver el capital. Mientras esté en cero, los rollos se controlan por peso pero no suman dinero.
        </p>
      ) : null}

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Metric
          label="Capital en rollos"
          value={board.pricePerKg > 0 ? formatCop(totals.capital) : "Sin valor"}
          hint={
            board.pricePerKg > 0
              ? "Peso de lo que hay en bodega × valor del kilo."
              : "Aparece cuando guardes el valor del kilo."
          }
          icon={Wallet}
        />
        <Metric label="Kilos" value={formatKg(totals.weightKg)} hint="Suma del peso de los rollos activos." icon={Scale} />
        <Metric
          label="Rollos"
          value={String(totals.count)}
          hint={`${board.measures.length} ${board.measures.length === 1 ? "medida" : "medidas"} en el tablero.`}
          icon={Cylinder}
        />
        <Metric
          label="Valor del kilo"
          hint="Con este número se liquida el capital de cada rollo."
          icon={Wallet}
        >
          <PriceField pricePerKg={board.pricePerKg} pending={pending === "price"} onSave={savePrice} />
        </Metric>
      </section>

      <MeasureFilter
        measures={board.measures}
        selectedId={selectedMeasureId}
        onSelect={setMeasureFilter}
      />

      <AnimatePresence initial={false}>
        {composerOpen ? (
          <motion.form
            key="composer"
            onSubmit={addMeasure}
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="grid gap-3 rounded-2xl border border-border bg-card p-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
          >
            <label className="grid gap-1.5 text-sm font-medium">
              Ancho (cm)
              <Input
                inputMode="decimal"
                value={width}
                onChange={(event) => setWidth(event.target.value)}
                placeholder="20"
                autoFocus
              />
            </label>
            <label className="grid gap-1.5 text-sm font-medium">
              Alto (cm)
              <Input
                inputMode="decimal"
                value={height}
                onChange={(event) => setHeight(event.target.value)}
                placeholder="30"
              />
            </label>
            <Button type="submit" disabled={pending === "measure"}>
              Crear {measurePreview(width, height) ?? "medida"}
            </Button>
          </motion.form>
        ) : null}
      </AnimatePresence>

      <section className="grid gap-4 xl:grid-cols-2">
        {visibleMeasures.map((measure) => (
          <MeasureCard
            key={measure.id}
            measure={measure}
            pricePerKg={board.pricePerKg}
            expanded={selectedMeasureId === measure.id}
            pending={pending}
            onAddRoll={(weightKg) =>
              run(`add:${measure.id}`, async () => {
                const result = await createPrecutRoll({ measureId: measure.id, weightKg });
                if (!result.success) {
                  toast.error(result.error);
                  return false;
                }
                setBoard((prev) => ({
                  ...prev,
                  measures: prev.measures.map((item) =>
                    item.id === measure.id ? { ...item, rolls: [...item.rolls, result.roll] } : item
                  ),
                }));
                return true;
              })
            }
            onCorrect={(rollId, weightKg) =>
              run(`roll:${rollId}`, async () => {
                const result = await updatePrecutRollWeight({ rollId, weightKg });
                if (!result.success) {
                  toast.error(result.error);
                  return false;
                }
                setBoard((prev) => ({
                  ...prev,
                  measures: prev.measures.map((item) => ({
                    ...item,
                    rolls: item.rolls.map((roll) =>
                      roll.id === rollId ? { ...roll, weightKg: result.weightKg } : roll
                    ),
                  })),
                }));
                toast.success("Producto actualizado.");
                return true;
              })
            }
            onDarDeBaja={async (roll) => {
              const result = await liquidatePrecutRoll(roll.id);
              if (!result.success) {
                toast.error(result.error);
                return null;
              }
              return result.liquidation;
            }}
            onBajaCommitted={(rollId, liquidation) => {
              setBoard((prev) => ({
                ...prev,
                liquidations: [liquidation, ...prev.liquidations].slice(0, 12),
                measures: prev.measures.map((item) => ({
                  ...item,
                  rolls: item.rolls.filter((roll) => roll.id !== rollId),
                })),
              }));
              router.refresh();
              toast.success("Rollo dado de baja.");
            }}
            onAskDelete={() => setMeasureToDelete(measure)}
          />
        ))}
      </section>

      <Liquidations
        items={board.liquidations}
        pending={pending}
        onRestore={(item) =>
          run(`restore:${item.id}`, async () => {
            const result = await restorePrecutRoll(item.id);
            if (!result.success) {
              toast.error(result.error);
              return;
            }
            setBoard((prev) => ({
              ...prev,
              liquidations: prev.liquidations.filter((row) => row.id !== item.id),
              measures: prev.measures.map((measure) =>
                measure.id === result.roll.measureId
                  ? { ...measure, rolls: [...measure.rolls, result.roll] }
                  : measure
              ),
            }));
            toast.success("Rollo devuelto al inventario.");
          })
        }
      />

      <AlertDialog open={measureToDelete != null} onOpenChange={(open) => !open && setMeasureToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {measureToDelete
                ? `Quitar la medida ${formatMeasureTitle(measureToDelete.label)}`
                : ""}
            </AlertDialogTitle>
            <AlertDialogDescription>
              Solo se puede quitar si no tiene rollos activos. También se borra el historial dado de baja de esta medida.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (!measureToDelete) return;
                const measure = measureToDelete;
                void run(`delete:${measure.id}`, async () => {
                  const result = await deletePrecutMeasure(measure.id);
                  if (!result.success) {
                    toast.error(result.error);
                    return;
                  }
                  setBoard((prev) => ({
                    ...prev,
                    measures: prev.measures.filter((item) => item.id !== measure.id),
                    liquidations: prev.liquidations.filter((item) => item.measureLabel !== measure.label),
                  }));
                  toast.success("Medida eliminada.");
                });
                setMeasureToDelete(null);
              }}
            >
              Quitar medida
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function MeasureFilter({
  measures,
  selectedId,
  onSelect,
}: {
  measures: PrecutMeasure[];
  selectedId: string | null;
  onSelect: (measureId: string | null) => void;
}) {
  if (measures.length === 0) return null;

  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar por medida">
      <button
        type="button"
        aria-pressed={selectedId == null}
        onClick={() => onSelect(null)}
        className={cn(
          "rounded-full border px-3 py-1.5 text-sm font-medium transition-colors",
          selectedId == null
            ? "border-primary bg-primary text-primary-foreground shadow-sm"
            : "border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground"
        )}
      >
        Todas
      </button>
      {measures.map((measure) => {
        const selected = selectedId === measure.id;
        return (
          <button
            key={measure.id}
            type="button"
            aria-pressed={selected}
            onClick={() => onSelect(selected ? null : measure.id)}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium transition-colors",
              selected
                ? "border-primary bg-primary text-primary-foreground shadow-sm"
                : "border-border bg-card text-foreground hover:bg-muted"
            )}
          >
            {formatMeasureTitle(measure.label)}
            <span
              className={cn(
                "rounded-full px-1.5 text-xs tabular-nums",
                selected ? "bg-primary-foreground/20" : "bg-muted text-muted-foreground"
              )}
            >
              {measure.rolls.length}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function PriceField({
  pricePerKg,
  pending,
  onSave,
}: {
  pricePerKg: number;
  pending: boolean;
  onSave: (raw: string) => void;
}) {
  const [draft, setDraft] = React.useState(
    pricePerKg > 0 ? new Intl.NumberFormat("es-CO").format(pricePerKg) : ""
  );

  React.useEffect(() => {
    setDraft(pricePerKg > 0 ? new Intl.NumberFormat("es-CO").format(pricePerKg) : "");
  }, [pricePerKg]);

  return (
    <form
      className="flex gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        onSave(draft);
      }}
    >
      <Input
        inputMode="numeric"
        aria-label="Valor del kilo en pesos"
        value={draft}
        placeholder="15.000"
        disabled={pending}
        onChange={(event) => setDraft(event.target.value)}
        className="h-10 text-base font-semibold"
      />
      <Button type="submit" size="icon" disabled={pending} aria-label="Guardar valor del kilo">
        <Check className="size-4" />
      </Button>
    </form>
  );
}

function MeasureCard({
  measure,
  pricePerKg,
  expanded,
  pending,
  onAddRoll,
  onCorrect,
  onDarDeBaja,
  onBajaCommitted,
  onAskDelete,
}: {
  measure: PrecutMeasure;
  pricePerKg: number;
  expanded: boolean;
  pending: string | null;
  onAddRoll: (weightKg: number) => Promise<boolean | void>;
  onCorrect: (rollId: string, weightKg: number) => Promise<boolean | void>;
  onDarDeBaja: (roll: PrecutRoll) => Promise<PrecutLiquidation | null>;
  onBajaCommitted: (rollId: string, liquidation: PrecutLiquidation) => void;
  onAskDelete: () => void;
}) {
  const [weight, setWeight] = React.useState("");
  const [open, setOpen] = React.useState(false);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const totals = sumRolls(measure.rolls, pricePerKg);

  React.useEffect(() => {
    if (expanded) setOpen(true);
  }, [expanded]);
  const draftKg = parseKgInput(weight);

  async function submitRoll(event: React.FormEvent) {
    event.preventDefault();
    const weightKg = parseKgInput(weight);
    if (weightKg == null || weightKg <= 0) {
      toast.error("Escribe el peso del rollo.");
      return;
    }
    const added = await onAddRoll(weightKg);
    if (added === false) return;
    setWeight("");
    inputRef.current?.focus();
  }

  return (
    <Card className="border-border/80 shadow-sm">
      <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0">
        <button
          type="button"
          className="flex min-w-0 flex-1 items-start gap-3 text-left"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
        >
          <ChevronDown
            className={cn("mt-1.5 size-5 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")}
            aria-hidden
          />
          <span className="min-w-0">
            <CardTitle className="text-3xl font-black tracking-tight">
              {formatMeasureTitle(measure.label)}
            </CardTitle>
            <CardDescription className="mt-1">
              {totals.count} {totals.count === 1 ? "rollo" : "rollos"} · {formatKg(totals.weightKg)} ·{" "}
              {pricePerKg > 0 ? formatCop(totals.capital) : "sin valor de capital"}
              <span className="mt-1 block font-medium text-foreground/80">{open ? "Cerrar" : "Mostrar"}</span>
            </CardDescription>
          </span>
        </button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={`Quitar medida ${formatMeasureTitle(measure.label)}`}
          onClick={onAskDelete}
        >
          <Trash2 className="size-4" />
        </Button>
      </CardHeader>
      <AnimatePresence initial={false}>
      {open ? (
      <motion.div
        key="rolls"
        initial={{ height: 0, opacity: 0 }}
        animate={{ height: "auto", opacity: 1 }}
        exit={{ height: 0, opacity: 0 }}
        transition={{ duration: 0.22, ease: "easeOut" }}
        className="overflow-hidden"
      >
      <CardContent className="space-y-4 pt-0">
        {measure.rolls.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border px-4 py-6 text-sm text-muted-foreground">
            Todavía no hay rollos. En el papel cada uno tiene su peso: anótalo aquí y queda su capital.
          </p>
        ) : (
          <ul className="grid gap-2 sm:grid-cols-2">
            <AnimatePresence initial={false}>
              {measure.rolls.map((roll, index) => (
                <RollTile
                  key={roll.id}
                  index={index + 1}
                  roll={roll}
                  pricePerKg={pricePerKg}
                  busy={pending === `roll:${roll.id}`}
                  onCorrect={onCorrect}
                  onDarDeBaja={onDarDeBaja}
                  onBajaCommitted={onBajaCommitted}
                />
              ))}
            </AnimatePresence>
          </ul>
        )}

        <form onSubmit={submitRoll} className="space-y-2">
          <div className="flex gap-2">
            <Input
              ref={inputRef}
              inputMode="decimal"
              aria-label={`Peso del nuevo rollo ${formatMeasureTitle(measure.label)}`}
              placeholder="Peso del rollo, ej. 12,4"
              value={weight}
              onChange={(event) => setWeight(event.target.value)}
              disabled={pending === `add:${measure.id}`}
            />
            <Button type="submit" disabled={pending === `add:${measure.id}`}>
              <Plus className="size-4" aria-hidden />
              Agregar
            </Button>
          </div>
          {draftKg != null && draftKg > 0 ? (
            <p className="text-xs text-muted-foreground">
              Entra con {formatKg(draftKg)}
              {pricePerKg > 0 ? ` · capital ${formatCop(rollCapital(draftKg, pricePerKg))}` : ""}. Enter
              para agregarlo.
            </p>
          ) : (
            <p className="text-xs text-muted-foreground">Un peso por rollo. Enter para agregarlo.</p>
          )}
        </form>
      </CardContent>
      </motion.div>
      ) : null}
      </AnimatePresence>
    </Card>
  );
}

function weightInputValue(weightKg: number): string {
  return new Intl.NumberFormat("es-CO", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(weightKg);
}

function RollTile({
  index,
  roll,
  pricePerKg,
  busy,
  onCorrect,
  onDarDeBaja,
  onBajaCommitted,
}: {
  index: number;
  roll: PrecutRoll;
  pricePerKg: number;
  busy: boolean;
  onCorrect: (rollId: string, weightKg: number) => Promise<boolean | void>;
  onDarDeBaja: (roll: PrecutRoll) => Promise<PrecutLiquidation | null>;
  onBajaCommitted: (rollId: string, liquidation: PrecutLiquidation) => void;
}) {
  const reduceMotion = useReducedMotion();
  const [editing, setEditing] = React.useState(false);
  const [draft, setDraft] = React.useState("");
  const [phase, setPhase] = React.useState<"idle" | "underline" | "leave">("idle");
  const requestRef = React.useRef<Promise<PrecutLiquidation | null> | null>(null);
  const liquidationRef = React.useRef<PrecutLiquidation | null>(null);
  const finishedRef = React.useRef(false);
  const underlineHandledRef = React.useRef(false);
  const commitRef = React.useRef(onBajaCommitted);
  React.useEffect(() => {
    commitRef.current = onBajaCommitted;
  }, [onBajaCommitted]);
  const capital = rollCapital(roll.weightKg, pricePerKg);
  const retiring = phase !== "idle";

  React.useEffect(() => {
    if (phase !== "leave") return;
    const timer = window.setTimeout(() => {
      const liquidation = liquidationRef.current;
      if (!liquidation || finishedRef.current) return;
      finishedRef.current = true;
      commitRef.current(roll.id, liquidation);
    }, 1520);
    return () => window.clearTimeout(timer);
  }, [phase, roll.id]);

  function beginBaja() {
    if (phase !== "idle" || busy) return;
    setEditing(false);
    underlineHandledRef.current = false;
    finishedRef.current = false;
    requestRef.current = onDarDeBaja(roll);
    if (reduceMotion) {
      void requestRef.current.then((liquidation) => {
        if (liquidation) onBajaCommitted(roll.id, liquidation);
      });
      return;
    }
    setPhase("underline");
  }

  async function afterUnderline() {
    const liquidation = await requestRef.current;
    if (!liquidation) {
      setPhase("idle");
      underlineHandledRef.current = false;
      return;
    }
    liquidationRef.current = liquidation;
    setPhase("leave");
  }

  return (
    <motion.li
      layout
      initial={{ opacity: 0, height: "auto" }}
      animate={
        phase === "leave"
          ? { opacity: 0, height: 0, marginTop: 0, marginBottom: 0 }
          : { opacity: 1, height: "auto" }
      }
      transition={
        phase === "leave"
          ? {
              opacity: { duration: 1.05, ease: "easeInOut", delay: 0.12 },
              height: { duration: 0.9, ease: "easeInOut", delay: 0.55 },
            }
          : { duration: 0.22 }
      }
      className="overflow-hidden"
    >
      <div
        className={cn(
          "rounded-xl border bg-background",
          retiring ? "border-foreground/25" : "border-border"
        )}
      >
        <div className="flex items-center gap-3 px-3.5 py-3.5">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">
            {index}
          </span>
          <div className="relative min-w-0 flex-1">
            <span className="block text-lg font-semibold leading-none tracking-tight">
              {formatKg(roll.weightKg)}
            </span>
            <span className="mt-1.5 block text-xs text-muted-foreground">
              {pricePerKg > 0 ? formatCop(capital) : "Capital pendiente del valor del kilo"}
            </span>
            {retiring ? (
              <motion.span
                aria-hidden
                className="absolute -bottom-1 left-0 h-0.5 w-full origin-left rounded-full bg-foreground"
                initial={{ scaleX: 0 }}
                animate={{ scaleX: 1 }}
                transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
                onAnimationComplete={() => {
                  if (underlineHandledRef.current) return;
                  underlineHandledRef.current = true;
                  void afterUnderline();
                }}
              />
            ) : null}
          </div>
        </div>
        <AnimatePresence initial={false}>
          {editing && !retiring ? (
            <motion.form
              key="edit"
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className="overflow-hidden"
              onSubmit={async (event) => {
                event.preventDefault();
                const weightKg = parseKgInput(draft);
                if (weightKg == null || weightKg <= 0) {
                  toast.error("Escribe el peso del rollo.");
                  return;
                }
                const saved = await onCorrect(roll.id, weightKg);
                if (saved === false) return;
                setEditing(false);
              }}
            >
              <div className="space-y-2 border-t border-border/80 bg-muted/40 px-3 py-3">
                <label className="grid gap-1.5 text-xs font-medium text-muted-foreground">
                  Peso del rollo
                  <Input
                    inputMode="decimal"
                    aria-label="Peso del producto"
                    value={draft}
                    disabled={busy}
                    onChange={(event) => setDraft(event.target.value)}
                    autoFocus
                    className="bg-background"
                  />
                </label>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="flex-1"
                    disabled={busy}
                    onClick={() => setEditing(false)}
                  >
                    Cancelar
                  </Button>
                  <Button type="submit" size="sm" className="flex-1" disabled={busy}>
                    Guardar
                  </Button>
                </div>
              </div>
            </motion.form>
          ) : (
            <motion.div
              key="actions"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="grid grid-cols-2 border-t border-border/80"
            >
              <button
                type="button"
                disabled={retiring || busy}
                onClick={() => {
                  setDraft(weightInputValue(roll.weightKg));
                  setEditing(true);
                }}
                className="inline-flex items-center justify-center gap-1.5 px-2 py-2.5 text-xs font-medium text-slate-600 transition-colors hover:bg-sky-500/10 hover:text-sky-800 disabled:pointer-events-none disabled:opacity-40 dark:text-zinc-300 dark:hover:bg-sky-500/15 dark:hover:text-sky-200"
              >
                <Pencil className="size-3.5" aria-hidden />
                Editar
              </button>
              <button
                type="button"
                disabled={retiring || busy}
                onClick={beginBaja}
                className="inline-flex items-center justify-center gap-1.5 border-l border-border/80 px-2 py-2.5 text-xs font-medium text-rose-700 transition-colors hover:bg-rose-500/10 disabled:pointer-events-none disabled:opacity-40 dark:text-rose-300"
              >
                <CircleMinus className="size-3.5" aria-hidden />
                Dar de baja
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.li>
  );
}

function Liquidations({
  items,
  pending,
  onRestore,
}: {
  items: PrecutLiquidation[];
  pending: string | null;
  onRestore: (item: PrecutLiquidation) => void;
}) {
  const [open, setOpen] = React.useState(false);
  if (items.length === 0) return null;

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0">
        <div>
          <CardTitle className="text-base">Dados de baja recientes</CardTitle>
          <CardDescription>Si diste de baja un rollo por error, puedes devolverlo.</CardDescription>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={() => setOpen((value) => !value)}>
          {open ? "Ocultar" : `Ver ${items.length}`}
        </Button>
      </CardHeader>
      {open ? (
        <CardContent>
          <ul className="divide-y divide-border">
            {items.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div>
                  <p className="text-sm font-medium">
                    {formatMeasureTitle(item.measureLabel)} · {formatKg(item.weightKg)}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {formatCop(item.capital)} · {formatWhen(item.liquidatedAt)}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={pending === `restore:${item.id}`}
                  onClick={() => onRestore(item)}
                >
                  <RotateCcw className="size-4" aria-hidden />
                  Devolver
                </Button>
              </li>
            ))}
          </ul>
        </CardContent>
      ) : null}
    </Card>
  );
}
