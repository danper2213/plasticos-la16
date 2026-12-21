import "server-only";

import { z } from "zod";
import { formatCop } from "@/lib/format";
import {
  payableBalanceDue,
  roundMoney,
  sumPaymentAmounts,
} from "@/lib/payable-balance";
import { createAdminClient } from "@/utils/supabase/admin";
import { relationName } from "./relation-name";
import {
  isDashboardChatToolName,
  type DashboardChatToolName,
} from "./types";

const querySchema = z.object({
  query: z.string().trim().max(120).optional().default(""),
  limit: z.coerce.number().int().min(1).max(25).optional().default(10),
});

const idSchema = z.object({
  id: z.string().uuid(),
});

const payablesSchema = z.object({
  query: z.string().trim().max(120).optional().default(""),
  status: z.enum(["pending", "paid", "all"]).optional().default("pending"),
  overdueOnly: z
    .union([z.boolean(), z.enum(["true", "false", "1", "0"])])
    .optional()
    .default(false)
    .transform((value) => value === true || value === "true" || value === "1"),
  limit: z.coerce.number().int().min(1).max(40).optional().default(15),
});

const memoryListSchema = z.object({
  query: z.string().trim().max(120).optional().default(""),
  limit: z.coerce.number().int().min(1).max(40).optional().default(20),
});

const aliasSchema = z.object({
  phrase: z.string().trim().min(1).max(120),
  meaning: z.string().trim().min(1).max(300),
  entityType: z.enum(["product", "supplier", "payable", "other"]).optional(),
  entityId: z.string().uuid().optional(),
  createdBy: z.string().uuid().optional(),
});

type ToolResult = Record<string, unknown>;

function adminDb() {
  return createAdminClient();
}

function money(value: number): string {
  return formatCop(value);
}

async function searchProducts(input: unknown): Promise<ToolResult> {
  const parsed = querySchema.parse(input);
  const supabase = adminDb();
  let q = supabase
    .from("products")
    .select(
      "id, name, presentation, packaging, cost, selling_price, stock_quantity, scan_code, is_active, suppliers ( name ), product_categories ( name )",
    )
    .eq("is_active", true)
    .order("name", { ascending: true })
    .limit(parsed.limit);

  if (parsed.query) {
    const term = parsed.query.replace(/[%_,]/g, " ").trim();
    q = q.or(`name.ilike.%${term}%,presentation.ilike.%${term}%,scan_code.ilike.%${term}%`);
  }

  const { data, error } = await q;
  if (error) throw new Error(error.message);

  const products = (data ?? []).map((row) => {
    const record = row as Record<string, unknown>;
    return {
      id: record.id,
      name: record.name,
      presentation: record.presentation,
      packaging: record.packaging,
      cost: Number(record.cost) || 0,
      costLabel: money(Number(record.cost) || 0),
      sellingPrice: Number(record.selling_price) || 0,
      sellingPriceLabel: money(Number(record.selling_price) || 0),
      stockQuantity: record.stock_quantity,
      scanCode: record.scan_code,
      supplierName: relationName(
        record.suppliers as { name?: string | null } | { name?: string | null }[] | null,
      ),
      categoryName: relationName(
        record.product_categories as
          | { name?: string | null }
          | { name?: string | null }[]
          | null,
      ),
    };
  });

  return { count: products.length, products };
}

async function getProduct(input: unknown): Promise<ToolResult> {
  const parsed = idSchema.parse(input);
  const supabase = adminDb();
  const { data, error } = await supabase
    .from("products")
    .select(
      "id, name, presentation, packaging, cost, selling_price, stock_quantity, scan_code, is_active, suppliers ( name ), product_categories ( name )",
    )
    .eq("id", parsed.id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return { found: false };
  const record = data as Record<string, unknown>;
  return {
    found: true,
    product: {
      id: record.id,
      name: record.name,
      presentation: record.presentation,
      packaging: record.packaging,
      cost: Number(record.cost) || 0,
      costLabel: money(Number(record.cost) || 0),
      sellingPrice: Number(record.selling_price) || 0,
      sellingPriceLabel: money(Number(record.selling_price) || 0),
      stockQuantity: record.stock_quantity,
      scanCode: record.scan_code,
      isActive: record.is_active,
      supplierName: relationName(
        record.suppliers as { name?: string | null } | { name?: string | null }[] | null,
      ),
      categoryName: relationName(
        record.product_categories as
          | { name?: string | null }
          | { name?: string | null }[]
          | null,
      ),
    },
  };
}

async function searchSuppliers(input: unknown): Promise<ToolResult> {
  const parsed = querySchema.parse(input);
  const supabase = adminDb();
  let q = supabase
    .from("suppliers")
    .select("id, name, tax_id, phone, bank_name, account_type, account_number, is_active")
    .eq("is_active", true)
    .order("name", { ascending: true })
    .limit(parsed.limit);

  if (parsed.query) {
    const term = parsed.query.replace(/[%_,]/g, " ").trim();
    q = q.or(`name.ilike.%${term}%,tax_id.ilike.%${term}%`);
  }

  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return { count: (data ?? []).length, suppliers: data ?? [] };
}

async function getSupplier(input: unknown): Promise<ToolResult> {
  const parsed = idSchema.parse(input);
  const supabase = adminDb();
  const { data, error } = await supabase
    .from("suppliers")
    .select(
      "id, name, tax_id, phone, bank_name, account_type, account_number, bank_agreement, is_active",
    )
    .eq("id", parsed.id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return { found: false };

  const { data: payables, error: payablesError } = await supabase
    .from("accounts_payable")
    .select("id, invoice_number, invoice_amount, due_date, status")
    .eq("supplier_id", parsed.id)
    .eq("status", "pending")
    .order("due_date", { ascending: true })
    .limit(20);
  if (payablesError) throw new Error(payablesError.message);

  const payableIds = (payables ?? []).map((row) => String((row as { id: string }).id));
  const paidByPayable = await loadPaidByPayable(payableIds);

  const openPayables = (payables ?? []).map((row) => {
    const record = row as {
      id: string;
      invoice_number: string;
      invoice_amount: number;
      due_date: string | null;
      status: string;
    };
    const paid = paidByPayable.get(record.id) ?? 0;
    const balance = payableBalanceDue(Number(record.invoice_amount) || 0, paid);
    return {
      id: record.id,
      invoiceNumber: record.invoice_number,
      invoiceAmount: Number(record.invoice_amount) || 0,
      invoiceAmountLabel: money(Number(record.invoice_amount) || 0),
      balanceDue: balance,
      balanceDueLabel: money(balance),
      dueDate: record.due_date,
      status: record.status,
    };
  });

  return { found: true, supplier: data, openPayables };
}

async function loadPaidByPayable(ids: string[]): Promise<Map<string, number>> {
  const paidByPayable = new Map<string, number>();
  if (ids.length === 0) return paidByPayable;
  const supabase = adminDb();
  const { data, error } = await supabase
    .from("payable_payments")
    .select("account_payable_id, amount_paid")
    .in("account_payable_id", ids);
  if (error) throw new Error(error.message);
  for (const payment of data ?? []) {
    const id = String((payment as { account_payable_id?: string }).account_payable_id ?? "");
    if (!id) continue;
    paidByPayable.set(
      id,
      roundMoney(
        (paidByPayable.get(id) ?? 0) +
          (Number((payment as { amount_paid?: number }).amount_paid) || 0),
      ),
    );
  }
  return paidByPayable;
}

async function searchPayables(input: unknown): Promise<ToolResult> {
  const parsed = payablesSchema.parse(input);
  const supabase = adminDb();
  let q = supabase
    .from("accounts_payable")
    .select(
      "id, invoice_number, invoice_amount, reception_date, due_date, status, payment_note, suppliers ( name )",
    )
    .order("due_date", { ascending: true })
    .limit(parsed.limit);

  if (parsed.status !== "all") q = q.eq("status", parsed.status);
  if (parsed.overdueOnly) {
    const today = new Date().toISOString().slice(0, 10);
    q = q.eq("status", "pending").lt("due_date", today);
  }
  if (parsed.query) {
    const term = parsed.query.replace(/[%_,]/g, " ").trim();
    q = q.ilike("invoice_number", `%${term}%`);
  }

  const { data, error } = await q;
  if (error) throw new Error(error.message);

  let rows = (data ?? []) as Array<Record<string, unknown>>;
  if (parsed.query) {
    const needle = parsed.query.toLowerCase();
    const supplierMatches = rows.filter((row) => {
      const name = relationName(
        row.suppliers as { name?: string | null } | { name?: string | null }[] | null,
      );
      return (
        String(row.invoice_number ?? "").toLowerCase().includes(needle) ||
        (name ?? "").toLowerCase().includes(needle)
      );
    });
    if (supplierMatches.length > 0) rows = supplierMatches;
    else {
      const { data: suppliers } = await supabase
        .from("suppliers")
        .select("id")
        .ilike("name", `%${parsed.query.replace(/[%_,]/g, " ").trim()}%`)
        .limit(10);
      const supplierIds = (suppliers ?? []).map((row) => String((row as { id: string }).id));
      if (supplierIds.length > 0) {
        let bySupplier = supabase
          .from("accounts_payable")
          .select(
            "id, invoice_number, invoice_amount, reception_date, due_date, status, payment_note, suppliers ( name )",
          )
          .in("supplier_id", supplierIds)
          .order("due_date", { ascending: true })
          .limit(parsed.limit);
        if (parsed.status !== "all") bySupplier = bySupplier.eq("status", parsed.status);
        const second = await bySupplier;
        if (second.error) throw new Error(second.error.message);
        rows = (second.data ?? []) as Array<Record<string, unknown>>;
      }
    }
  }

  const paidByPayable = await loadPaidByPayable(rows.map((row) => String(row.id)));
  const payables = rows.map((row) => {
    const amount = Number(row.invoice_amount) || 0;
    const paid = paidByPayable.get(String(row.id)) ?? 0;
    const balance = payableBalanceDue(amount, paid);
    return {
      id: row.id,
      invoiceNumber: row.invoice_number,
      supplierName: relationName(
        row.suppliers as { name?: string | null } | { name?: string | null }[] | null,
      ),
      invoiceAmount: amount,
      invoiceAmountLabel: money(amount),
      amountPaid: paid,
      amountPaidLabel: money(paid),
      balanceDue: balance,
      balanceDueLabel: money(balance),
      receptionDate: row.reception_date,
      dueDate: row.due_date,
      status: row.status,
      paymentNote: row.payment_note,
    };
  });

  const pendingBalance = sumPaymentAmounts(payables.map((row) => row.balanceDue));
  return {
    count: payables.length,
    pendingBalance,
    pendingBalanceLabel: money(pendingBalance),
    payables,
  };
}

async function getPayable(input: unknown): Promise<ToolResult> {
  const parsed = idSchema.parse(input);
  const supabase = adminDb();
  const { data, error } = await supabase
    .from("accounts_payable")
    .select(
      "id, supplier_id, invoice_number, invoice_amount, reception_date, due_date, status, payment_note, suppliers ( name, tax_id, phone, bank_name, account_number )",
    )
    .eq("id", parsed.id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return { found: false };

  const record = data as Record<string, unknown>;
  const { data: payments, error: paymentsError } = await supabase
    .from("payable_payments")
    .select("id, payment_date, amount_paid, source_of_funds")
    .eq("account_payable_id", parsed.id)
    .order("payment_date", { ascending: false });
  if (paymentsError) throw new Error(paymentsError.message);

  const paid = sumPaymentAmounts(
    (payments ?? []).map((row) => (row as { amount_paid?: number }).amount_paid),
  );
  const amount = Number(record.invoice_amount) || 0;
  const balance = payableBalanceDue(amount, paid);
  const supplierRaw = record.suppliers;
  const supplier = Array.isArray(supplierRaw) ? supplierRaw[0] : supplierRaw;

  return {
    found: true,
    payable: {
      id: record.id,
      supplierId: record.supplier_id,
      invoiceNumber: record.invoice_number,
      invoiceAmount: amount,
      invoiceAmountLabel: money(amount),
      amountPaid: paid,
      amountPaidLabel: money(paid),
      balanceDue: balance,
      balanceDueLabel: money(balance),
      receptionDate: record.reception_date,
      dueDate: record.due_date,
      status: record.status,
      paymentNote: record.payment_note,
      supplier: supplier ?? null,
      payments: payments ?? [],
    },
  };
}

async function getDashboardSummary(): Promise<ToolResult> {
  const supabase = adminDb();
  const today = new Date().toISOString().slice(0, 10);
  const [payablesRes, overdueRes, outOfStockRes, receivablesRes] = await Promise.all([
    supabase.from("accounts_payable").select("id, invoice_amount").eq("status", "pending"),
    supabase
      .from("accounts_payable")
      .select("id", { count: "exact", head: true })
      .eq("status", "pending")
      .lt("due_date", today),
    supabase
      .from("products")
      .select("id", { count: "exact", head: true })
      .eq("is_active", true)
      .not("stock_quantity", "is", null)
      .eq("stock_quantity", 0),
    supabase.from("accounts_receivable").select("total_amount").eq("status", "pending"),
  ]);

  if (payablesRes.error) throw new Error(payablesRes.error.message);
  const paidByPayable = await loadPaidByPayable(
    (payablesRes.data ?? []).map((row) => String((row as { id: string }).id)),
  );
  const pendingPayables = sumPaymentAmounts(
    (payablesRes.data ?? []).map((row) => {
      const record = row as { id: string; invoice_amount?: number };
      return payableBalanceDue(Number(record.invoice_amount) || 0, paidByPayable.get(record.id) ?? 0);
    }),
  );
  const pendingReceivables = sumPaymentAmounts(
    (receivablesRes.data ?? []).map((row) => (row as { total_amount?: number }).total_amount),
  );

  return {
    pendingPayables,
    pendingPayablesLabel: money(pendingPayables),
    overduePayablesCount: overdueRes.count ?? 0,
    outOfStockCount: outOfStockRes.count ?? 0,
    pendingReceivables,
    pendingReceivablesLabel: money(pendingReceivables),
  };
}

async function listBusinessMemory(input: unknown): Promise<ToolResult> {
  const parsed = memoryListSchema.parse(input);
  const supabase = adminDb();
  let q = supabase
    .from("dashboard_chat_memories")
    .select("id, kind, phrase, meaning, entity_type, entity_id, updated_at")
    .order("updated_at", { ascending: false })
    .limit(parsed.limit);
  if (parsed.query) {
    const term = parsed.query.replace(/[%_,]/g, " ").trim();
    q = q.or(`phrase.ilike.%${term}%,meaning.ilike.%${term}%`);
  }
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return { count: (data ?? []).length, memories: data ?? [] };
}

async function saveBusinessAlias(input: unknown): Promise<ToolResult> {
  const parsed = aliasSchema.parse(input);
  const supabase = adminDb();
  const { data: existing, error: existingError } = await supabase
    .from("dashboard_chat_memories")
    .select("id")
    .eq("kind", "alias")
    .ilike("phrase", parsed.phrase)
    .maybeSingle();
  if (existingError) throw new Error(existingError.message);

  const payload = {
    kind: "alias",
    phrase: parsed.phrase,
    meaning: parsed.meaning,
    entity_type: parsed.entityType ?? null,
    entity_id: parsed.entityId ?? null,
    created_by: parsed.createdBy ?? null,
    updated_at: new Date().toISOString(),
  };

  if (existing?.id) {
    const { error } = await supabase
      .from("dashboard_chat_memories")
      .update(payload)
      .eq("id", existing.id);
    if (error) throw new Error(error.message);
    return { saved: true, id: existing.id, updated: true };
  }

  const { data, error } = await supabase
    .from("dashboard_chat_memories")
    .insert(payload)
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  return { saved: true, id: data.id, updated: false };
}

export async function runDashboardChatTool(
  tool: string,
  input: unknown,
  actor?: { userId: string },
): Promise<ToolResult> {
  if (!isDashboardChatToolName(tool)) {
    throw new Error(`Herramienta desconocida: ${tool}`);
  }
  const runners: Record<DashboardChatToolName, (value: unknown) => Promise<ToolResult>> = {
    search_products: searchProducts,
    get_product: getProduct,
    search_suppliers: searchSuppliers,
    get_supplier: getSupplier,
    search_payables: searchPayables,
    get_payable: getPayable,
    get_dashboard_summary: async () => getDashboardSummary(),
    list_business_memory: listBusinessMemory,
    save_business_alias: (value) => {
      const record =
        value && typeof value === "object" ? (value as Record<string, unknown>) : {};
      return saveBusinessAlias({
        ...record,
        createdBy: actor?.userId ?? record.createdBy,
      });
    },
  };
  return runners[tool](input ?? {});
}
