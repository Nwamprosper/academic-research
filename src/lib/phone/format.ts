/** A Nigerian mobile number in E.164 form (+234 and 10 digits starting 7, 8 or 9), or null. */
export function normaliseNigerianPhone(input: string): string | null {
  let digits = input.replace(/[^\d+]/g, "");
  if (digits.startsWith("+")) digits = digits.slice(1);
  if (digits.startsWith("234")) digits = digits.slice(3);
  else if (digits.startsWith("0")) digits = digits.slice(1);
  if (!/^[789]\d{9}$/.test(digits)) return null;
  return `+234${digits}`;
}

/** "+234 803 *** 4567" for display. */
export function maskPhone(phone: string): string {
  const d = phone.replace(/\D/g, "");
  if (d.length < 8) return phone;
  return `+${d.slice(0, 3)} ${d.slice(3, 6)} *** ${d.slice(-4)}`;
}
