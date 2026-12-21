import { randomInt } from "node:crypto";

/**
 * Invite code format (SPEC §6): SCHOOL-POD-TAIL, e.g. "VPHS-G8-7X2MPQ".
 *
 * The tail is the only secret. It uses Crockford base32 with 0/O and 1/I/L
 * also removed (U is already absent from Crockford), leaving 30 symbols.
 */
export const TAIL_ALPHABET = "23456789ABCDEFGHJKMNPQRSTVWXYZ";
export const MIN_TAIL_LENGTH = 6;
export const MAX_TAIL_LENGTH = 8;

const SLUG = /^[A-Z0-9]{1,10}$/;
const CODE_PATTERN = new RegExp(
  `^[A-Z0-9]{1,10}-[A-Z0-9]{1,10}-[${TAIL_ALPHABET}]{${MIN_TAIL_LENGTH},${MAX_TAIL_LENGTH}}$`,
);

/** Generate a new code. Uses crypto.randomInt, so the tail is unbiased. */
export function generateCode(schoolSlug: string, podSlug: string, tailLength = MIN_TAIL_LENGTH): string {
  const school = schoolSlug.toUpperCase();
  const pod = podSlug.toUpperCase();
  if (!SLUG.test(school) || !SLUG.test(pod)) {
    throw new Error("School and pod slugs must be 1–10 letters or digits.");
  }
  if (!Number.isInteger(tailLength) || tailLength < MIN_TAIL_LENGTH || tailLength > MAX_TAIL_LENGTH) {
    throw new Error(`Tail length must be ${MIN_TAIL_LENGTH}–${MAX_TAIL_LENGTH}.`);
  }
  let tail = "";
  for (let i = 0; i < tailLength; i++) {
    tail += TAIL_ALPHABET[randomInt(TAIL_ALPHABET.length)];
  }
  return `${school}-${pod}-${tail}`;
}

/**
 * Normalise user input (trim, uppercase, drop internal spaces) and check the
 * format. Returns null when the input can't be a valid code.
 */
export function normalizeCode(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length > 64) return null;
  const code = raw.replace(/\s+/g, "").toUpperCase();
  return CODE_PATTERN.test(code) ? code : null;
}
