"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import { es } from "date-fns/locale";
import { AnimatePresence, motion } from "framer-motion";
import { toast } from "sonner";
import {
  Check,
  Cylinder,
  Minus,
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
  discountPrecutRoll,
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
  const [confirm, setConfirm] = React.useState<
    | { kind: "roll"; roll: PrecutRoll; label: string }
    | { kind: "measure"; measure: PrecutMeasure }
    | null
  >(null);

  React.useEffect(() => {
    setBoard(initial);
  }, [initial]);

  const totals = React.useMemo(() => {
    const rolls = board.measures.flatMap((measure) => measure.rolls);
    return sumRolls(rolls, board.pricePerKg);
  }, [board]);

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
      setComposerOpen(false);
      toast.success(`Medida ${formatMeasureTitle(result.measure.label)} lista.`);
    });
  }

  return (
    <>
      <DashboardPageHeader
        title="Precortes"
        icon={Cylinder}
        description="Cada rollo queda en su medida, con su peso. El capital es ese peso por el valor del kilo: al descontar o liquidar, sale del inventario."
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
        {board.measures.map((measure) => (
          <MeasureCard
            key={measure.id}
            measure={measure}
            pricePerKg={board.pricePerKg}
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
                  return;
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
                toast.success("Peso corregido.");
              })
            }
            onDiscount={(rollId, usedKg) =>
              run(`roll:${rollId}`, async () => {
                const result = await discountPrecutRoll({ rollId, usedKg });
                if (!result.success) {
                  toast.error(result.error);
                  return;
                }
                if (result.kind === "partial") {
                  setBoard((prev) => ({
                    ...prev,
                    measures: prev.measures.map((item) => ({
                      ...item,
                      rolls: item.rolls.map((roll) =>
                        roll.id === rollId ? { ...roll, weightKg: result.weightKg } : roll
                      ),
                    })),
                  }));
                  toast.success("Peso descontado. El capital bajó con esos kilos.");
                  return;
                }
                setBoard((prev) => ({
                  ...prev,
                  liquidations: [result.liquidation, ...prev.liquidations].slice(0, 12),
                  measures: prev.measures.map((item) => ({
                    ...item,
                    rolls: item.rolls.filter((roll) => roll.id !== rollId),
                  })),
                }));
                toast.success("Rollo liquidado. Ya no queda peso.");
              })
            }
            onAskLiquidate={(roll) => setConfirm({ kind: "roll", roll, label: measure.label })}
            onAskDelete={() => setConfirm({ kind: "measure", measure })}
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

      <AlertDialog open={confirm != null} onOpenChange={(open) => !open && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirm?.kind === "roll"
                ? `Liquidar rollo de ${formatKg(confirm.roll.weightKg)}`
                : confirm?.kind === "measure"
                  ? `Quitar la medida ${formatMeasureTitle(confirm.measure.label)}`
                  : ""}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirm?.kind === "roll"
                ? `Sale del inventario ${formatKg(confirm.roll.weightKg)} de ${formatMeasureTitle(confirm.label)}. El capital que se liquida es ${formatCop(rollCapital(confirm.roll.weightKg, board.pricePerKg))}.`
                : "Solo se puede quitar si no tiene rollos activos. También se borra el historial liquidado de esta medida."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (!confirm) return;
                if (confirm.kind === "roll") {
                  const rollId = confirm.roll.id;
                  void run(`roll:${rollId}`, async () => {
                    const result = await liquidatePrecutRoll(rollId);
                    if (!result.success) {
                      toast.error(result.error);
                      return;
                    }
                    setBoard((prev) => ({
                      ...prev,
                      liquidations: [result.liquidation, ...prev.liquidations].slice(0, 12),
                      measures: prev.measures.map((item) => ({
                        ...item,
                        rolls: item.rolls.filter((roll) => roll.id !== rollId),
                      })),
                    }));
                    toast.success("Rollo liquidado.");
                  });
                } else {
                  const measure = confirm.measure;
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
                }
                setConfirm(null);
              }}
            >
              {confirm?.kind === "measure" ? "Quitar medida" : "Liquidar"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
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
  pending,
  onAddRoll,
  onCorrect,
  onDiscount,
  onAskLiquidate,
  onAskDelete,
}: {
  measure: PrecutMeasure;
  pricePerKg: number;
  pending: string | null;
  onAddRoll: (weightKg: number) => Promise<boolean | void>;
  onCorrect: (rollId: string, weightKg: number) => void;
  onDiscount: (rollId: string, usedKg: number) => void;
  onAskLiquidate: (roll: PrecutRoll) => void;
  onAskDelete: () => void;
}) {
  const [weight, setWeight] = React.useState("");
  const [openRoll, setOpenRoll] = React.useState<string | null>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const totals = sumRolls(measure.rolls, pricePerKg);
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
        <div>
          <CardTitle className="text-3xl font-black tracking-tight">
            {formatMeasureTitle(measure.label)}
          </CardTitle>
          <CardDescription className="mt-1">
            {totals.count} {totals.count === 1 ? "rollo" : "rollos"} · {formatKg(totals.weightKg)} ·{" "}
            {pricePerKg > 0 ? formatCop(totals.capital) : "sin valor de capital"}
          </CardDescription>
        </div>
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
      <CardContent className="space-y-4">
        {measure.rolls.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border px-4 py-6 text-sm text-muted-foreground">
            Todavía no hay rollos. En el papel cada uno tiene su peso: anótalo aquí y queda su capital.
          </p>
        ) : (
          <ul className="grid gap-2 sm:grid-cols-2">
            <AnimatePresence initial={false}>
              {measure.rolls.map((roll, index) => (
                <motion.li
                  key={roll.id}
                  layout
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.96 }}
                >
                  <RollTile
                    index={index + 1}
                    roll={roll}
                    pricePerKg={pricePerKg}
                    open={openRoll === roll.id}
                    busy={pending === `roll:${roll.id}`}
                    onToggle={() => setOpenRoll((current) => (current === roll.id ? null : roll.id))}
                    onCorrect={onCorrect}
                    onDiscount={onDiscount}
                    onLiquidate={() => onAskLiquidate(roll)}
                  />
                </motion.li>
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
    </Card>
  );
}

function RollTile({
  index,
  roll,
  pricePerKg,
  open,
  busy,
  onToggle,
  onCorrect,
  onDiscount,
  onLiquidate,
}: {
  index: number;
  roll: PrecutRoll;
  pricePerKg: number;
  open: boolean;
  busy: boolean;
  onToggle: () => void;
  onCorrect: (rollId: string, weightKg: number) => void;
  onDiscount: (rollId: string, usedKg: number) => void;
  onLiquidate: () => void;
}) {
  const [nextWeight, setNextWeight] = React.useState("");
  const [used, setUsed] = React.useState("");
  const capital = rollCapital(roll.weightKg, pricePerKg);
  const usedKg = parseKgInput(used);
  const leaving = usedKg != null && usedKg > 0 ? rollCapital(Math.min(usedKg, roll.weightKg), pricePerKg) : 0;

  return (
    <div
      className={cn(
        "overflow-hidden rounded-xl border bg-background transition-colors",
        open ? "border-primary/40 shadow-sm" : "border-border"
      )}
    >
      <button
        type="button"
        onClick={onToggle}
        className="flex w-full items-center gap-3 px-3 py-3 text-left"
        aria-expanded={open}
      >
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">
          {index}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-lg font-semibold leading-none tracking-tight">
            {formatKg(roll.weightKg)}
          </span>
          <span className="mt-1 block text-xs text-muted-foreground">
            {pricePerKg > 0 ? formatCop(capital) : "Capital pendiente del valor del kilo"}
          </span>
        </span>
      </button>
      <AnimatePresence initial={false}>
        {open ? (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="overflow-hidden"
          >
            <div className="space-y-3 border-t border-border px-3 py-3">
              <form
                className="flex gap-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  const weightKg = parseKgInput(nextWeight);
                  if (weightKg == null || weightKg <= 0) {
                    toast.error("Escribe el peso correcto.");
                    return;
                  }
                  onCorrect(roll.id, weightKg);
                  setNextWeight("");
                }}
              >
                <Input
                  inputMode="decimal"
                  aria-label="Corregir peso del rollo"
                  placeholder="Corregir peso"
                  value={nextWeight}
                  disabled={busy}
                  onChange={(event) => setNextWeight(event.target.value)}
                />
                <Button type="submit" variant="outline" size="sm" disabled={busy}>
                  Guardar
                </Button>
              </form>
              <form
                className="space-y-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  const parsed = parseKgInput(used);
                  if (parsed == null || parsed <= 0) {
                    toast.error("Escribe cuántos kilos salen.");
                    return;
                  }
                  onDiscount(roll.id, parsed);
                  setUsed("");
                }}
              >
                <div className="flex gap-2">
                  <Input
                    inputMode="decimal"
                    aria-label="Kilos que salen del rollo"
                    placeholder="Kilos que salen"
                    value={used}
                    disabled={busy}
                    onChange={(event) => setUsed(event.target.value)}
                  />
                  <Button type="submit" size="sm" disabled={busy}>
                    <Minus className="size-4" aria-hidden />
                    Descontar
                  </Button>
                </div>
                {leaving > 0 ? (
                  <p className="text-xs text-muted-foreground">
                    Sale {formatCop(leaving)} de capital
                    {usedKg != null && usedKg >= roll.weightKg ? " y se liquida el rollo." : "."}
                  </p>
                ) : null}
              </form>
              <Button type="button" variant="ghost" size="sm" className="w-full" disabled={busy} onClick={onLiquidate}>
                Liquidar el rollo completo
              </Button>
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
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
          <CardTitle className="text-base">Liquidados recientes</CardTitle>
          <CardDescription>Si liquidaste un rollo por error, puedes devolverlo.</CardDescription>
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
