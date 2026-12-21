export type DashboardChatRole = "user" | "assistant";

export type DashboardChatMessage = {
  id: string;
  role: DashboardChatRole;
  content: string;
  createdAt: string;
};

export type DashboardChatThread = {
  id: string;
  title: string | null;
  updatedAt: string;
};

export type DashboardChatPageContext = {
  path: string;
  search: string;
};

export type DashboardChatToolName =
  | "search_products"
  | "get_product"
  | "search_suppliers"
  | "get_supplier"
  | "search_payables"
  | "get_payable"
  | "get_dashboard_summary"
  | "list_business_memory"
  | "save_business_alias";

export const DASHBOARD_CHAT_TOOL_NAMES: readonly DashboardChatToolName[] = [
  "search_products",
  "get_product",
  "search_suppliers",
  "get_supplier",
  "search_payables",
  "get_payable",
  "get_dashboard_summary",
  "list_business_memory",
  "save_business_alias",
];

export function isDashboardChatToolName(value: string): value is DashboardChatToolName {
  return (DASHBOARD_CHAT_TOOL_NAMES as readonly string[]).includes(value);
}
