import type { Period } from "../listing/listing";

/** "Sarah" from "Sarah van der Merwe". */
export const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;

function sharedRuns(mine: Period | null, theirs: Period | null): string | null {
  if (!mine || !theirs) return null;
  const am = mine !== "pm" && theirs !== "pm";
  const pm = mine !== "am" && theirs !== "am";
  if (am && pm) return "morning and afternoon";
  return am ? "morning" : pm ? "afternoon" : null;
}

export interface IntroInput {
  toName: string;
  myName: string;
  school: string;
  myArea: string | null;
  theirArea: string | null;
  myPeriod: Period | null;
  theirPeriod: Period | null;
}

/**
 * The prefilled WhatsApp intro (SPEC §5.7). The second sentence only says
 * what's true: a shared suburb and/or shared runs.
 */
export function buildIntro(i: IntroInput): string {
  const intro = `Hi ${firstName(i.toName)}, I'm ${i.myName} — found you on Lift Buddy for ${i.school}.`;
  const area = i.myArea && i.myArea === i.theirArea && i.myArea !== "Other area" ? i.myArea : null;
  const runs = sharedRuns(i.myPeriod, i.theirPeriod);
  if (area && runs) return `${intro} We're both in ${area} and both do ${runs} runs.`;
  if (area) return `${intro} We're both in ${area}.`;
  if (runs) return `${intro} We both do ${runs} runs.`;
  return intro;
}

/** wa.me wants the number as digits only, with the country code. */
export function whatsAppLink(phoneE164: string, text: string): string {
  return `https://wa.me/${phoneE164.replace(/\D/g, "")}?text=${encodeURIComponent(text)}`;
}

/** "today", "yesterday", "3 days ago". */
export function daysAgo(ms: number, nowMs: number): string {
  const startOfDay = (t: number) => new Date(t).setHours(0, 0, 0, 0);
  const days = Math.round((startOfDay(nowMs) - startOfDay(ms)) / 86_400_000);
  if (days <= 0) return "today";
  return days === 1 ? "yesterday" : `${days} days ago`;
}

/** Messages for revealContact failures (the server writes most of them). */
export function contactErrorMessage(err: unknown): string {
  const e = err as { code?: string; message?: string };
  switch (e?.code) {
    case "functions/permission-denied":
    case "functions/failed-precondition":
    case "functions/not-found":
    case "functions/resource-exhausted":
      return e.message || GENERIC;
    case "functions/unavailable":
    case "functions/deadline-exceeded":
      return "We couldn't reach Lift Buddy. Check your connection and try again.";
    default:
      return GENERIC;
  }
}

const GENERIC = "Something went wrong. Please try again.";
