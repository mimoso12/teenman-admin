export function isFounder(
  email: string | undefined,
  adminEmail: string | undefined,
  publicEmail: string | undefined,
) {
  return Boolean(
    email &&
    adminEmail &&
    publicEmail &&
    adminEmail === publicEmail &&
    email === adminEmail,
  );
}

export const reportStatuses = ["pending", "resolved", "dismissed"] as const;
export function pageNumber(value: string | null) {
  const page = Number(value ?? "1");
  return Number.isSafeInteger(page) && page >= 1 && page <= 100000
    ? page
    : null;
}
export function searchTerm(value: string) {
  return value.trim().replace(/^@/, "").slice(0, 80);
}
