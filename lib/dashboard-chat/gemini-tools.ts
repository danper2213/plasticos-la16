import { Type, type FunctionDeclaration } from "@google/genai";
import { DASHBOARD_CHAT_TOOL_NAMES } from "./types";

const queryLimit = {
  query: {
    type: Type.STRING,
    description: "Texto de búsqueda. Vacío lista los primeros resultados.",
  },
  limit: {
    type: Type.INTEGER,
    description: "Cantidad máxima de resultados.",
  },
};

const idParam = {
  id: {
    type: Type.STRING,
    description: "Identificador UUID del registro.",
  },
};

export const DASHBOARD_CHAT_FUNCTION_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: "search_products",
    description:
      "Busca productos activos por nombre, presentación o código. Devuelve costo, precio, stock y proveedor.",
    parameters: {
      type: Type.OBJECT,
      properties: queryLimit,
    },
  },
  {
    name: "get_product",
    description: "Lee un producto por id, con costo, precio, stock, proveedor y categoría.",
    parameters: {
      type: Type.OBJECT,
      properties: idParam,
      required: ["id"],
    },
  },
  {
    name: "search_suppliers",
    description: "Busca proveedores activos por nombre o NIT. Incluye teléfono y datos bancarios.",
    parameters: {
      type: Type.OBJECT,
      properties: queryLimit,
    },
  },
  {
    name: "get_supplier",
    description: "Lee la ficha de un proveedor por id y sus facturas por pagar pendientes.",
    parameters: {
      type: Type.OBJECT,
      properties: idParam,
      required: ["id"],
    },
  },
  {
    name: "search_payables",
    description:
      "Lista facturas por pagar. Puede filtrar por texto, estado o solo vencidas, y calcula el saldo pendiente.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: { type: Type.STRING, description: "Número de factura o nombre del proveedor." },
        status: {
          type: Type.STRING,
          description: "pending, paid o all. Por defecto pending.",
        },
        overdueOnly: {
          type: Type.BOOLEAN,
          description: "Si es verdadero, solo facturas pendientes ya vencidas.",
        },
        limit: { type: Type.INTEGER, description: "Cantidad máxima de facturas." },
      },
    },
  },
  {
    name: "get_payable",
    description: "Lee una factura por pagar, con saldo, abonos y datos del proveedor.",
    parameters: {
      type: Type.OBJECT,
      properties: idParam,
      required: ["id"],
    },
  },
  {
    name: "get_dashboard_summary",
    description:
      "Resume el inicio del panel: saldo por pagar, facturas vencidas, productos sin stock y cuentas por cobrar.",
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: "list_business_memory",
    description:
      "Lee alias, correcciones y hechos compartidos del negocio. Usala cuando un apodo no aparece en la búsqueda.",
    parameters: {
      type: Type.OBJECT,
      properties: queryLimit,
    },
  },
  {
    name: "save_business_alias",
    description:
      "Guarda un alias compartido del negocio. Llamala solo después de que el administrador confirme el apodo.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        phrase: { type: Type.STRING, description: "Apodo o nombre corto." },
        meaning: { type: Type.STRING, description: "A qué producto, proveedor o dato corresponde." },
        entityType: {
          type: Type.STRING,
          description: "product, supplier, payable u other.",
        },
        entityId: { type: Type.STRING, description: "UUID del registro, si se conoce." },
      },
      required: ["phrase", "meaning"],
    },
  },
];

export function dashboardChatToolNamesFromDeclarations(): string[] {
  return DASHBOARD_CHAT_FUNCTION_DECLARATIONS.map((item) => item.name ?? "");
}

export function dashboardChatDeclarationsCoverTools(): boolean {
  const declared = new Set(dashboardChatToolNamesFromDeclarations());
  return DASHBOARD_CHAT_TOOL_NAMES.every((name) => declared.has(name));
}
