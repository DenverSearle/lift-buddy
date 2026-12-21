/**
 * Turn what a parent types into an E.164 number, or null if it can't be one.
 *
 * The country code defaults to +27 (SPEC §5.3). South African mobile numbers
 * are 9 digits after the country code, starting with 6, 7 or 8, and are
 * usually typed with a leading 0 ("082 123 4567").
 */
export function toE164(countryCode: string, national: string): string | null {
  const typed = national.trim();
  // A full international number typed into the number field wins.
  if (typed.startsWith("+")) return checkE164(`+${typed.replace(/\D/g, "")}`);

  const cc = countryCode.replace(/\D/g, "");
  if (!/^[1-9]\d{0,2}$/.test(cc)) return null;
  let digits = typed.replace(/\D/g, "");
  if (digits.startsWith("00")) return checkE164(`+${digits.slice(2)}`);
  if (digits.startsWith(cc) && digits.length > 10) digits = digits.slice(cc.length);
  if (digits.startsWith("0")) digits = digits.slice(1);

  if (cc === "27") return /^[678]\d{8}$/.test(digits) ? `+27${digits}` : null;
  return checkE164(`+${cc}${digits}`);
}

function checkE164(n: string): string | null {
  return /^\+[1-9]\d{7,14}$/.test(n) ? n : null;
}

/** "+27821234567" -> "+27 82 123 4567" for display. */
export function formatPhone(e164: string): string {
  const m = /^\+27(\d{2})(\d{3})(\d{4})$/.exec(e164);
  return m ? `+27 ${m[1]} ${m[2]} ${m[3]}` : e164;
}
