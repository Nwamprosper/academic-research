/** Personal details are masked in admin lists; the owner can reveal them in a drawer, and each reveal is audited. */
export function maskEmail(email: string | null | undefined): string {
  if (!email) return "";
  const [local, domain] = email.split("@");
  if (!domain) return `${email.slice(0, 1)}***`;
  return `${local.slice(0, 1)}${"*".repeat(Math.max(2, Math.min(local.length - 1, 6)))}@${domain}`;
}

export function maskPhone(phone: string | null | undefined): string {
  if (!phone) return "";
  const digits = phone.replace(/\D/g, "");
  if (digits.length <= 4) return "****";
  return `${phone.startsWith("+") ? "+" : ""}${digits.slice(0, 3)} *** *** ${digits.slice(-4)}`;
}

export function maskName(name: string | null | undefined): string {
  if (!name) return "";
  return name
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => `${part.slice(0, 1)}${"*".repeat(Math.min(part.length - 1, 4))}`)
    .join(" ");
}
