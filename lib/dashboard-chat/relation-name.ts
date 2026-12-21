export function relationName(
  value: { name?: string | null } | { name?: string | null }[] | null | undefined,
): string | null {
  if (!value) return null;
  if (Array.isArray(value)) return value[0]?.name?.trim() || null;
  return value.name?.trim() || null;
}
