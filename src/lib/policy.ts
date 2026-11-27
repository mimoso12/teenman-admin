export function isFounder(email: string | undefined, adminEmail: string | undefined) {
  return Boolean(adminEmail && email && email === adminEmail);
}
