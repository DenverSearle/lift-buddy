/** Pod admin (SPEC §5.9): shapes returned by listPodAdmin, and text helpers. */

export type CodeStatus = "active" | "used-up" | "expired" | "revoked";

export interface AdminCode {
  id: string;
  code: string;
  status: CodeStatus;
  usedCount: number;
  maxUses: number;
  createdAt: number;
  expiresAt: number;
  revokedAt: number | null;
  /** uids of current members who joined with this code. */
  joined: string[];
}

export interface AdminMember {
  uid: string;
  name: string;
  joinedAt: number | null;
  viaCode: string | null;
  isAdmin: boolean;
}

export interface AdminData {
  schoolName: string;
  podName: string;
  codes: AdminCode[];
  members: AdminMember[];
}

export const USE_CAPS = ["25", "50", "100"] as const;
export const EXPIRY_DAYS = ["7", "30"] as const;

/** How close to expiry an active code starts warning (SPEC §6 lifecycle). */
export const WARN_DAYS = 3;

const DAY = 86_400_000;

export const joinLink = (origin: string, code: string) => `${origin}/join/${code}`;

export function formatDate(ms: number, nowMs = Date.now()) {
  const d = new Date(ms);
  const sameYear = d.getFullYear() === new Date(nowMs).getFullYear();
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", ...(sameYear ? {} : { year: "numeric" }) });
}

/** Whole calendar days from now to then, in local time (0 = later today). */
function calendarDaysUntil(ms: number, nowMs: number) {
  const day = (t: number) => {
    const d = new Date(t);
    return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  };
  return Math.round((day(ms) - day(nowMs)) / DAY);
}

/** Text for the grade's WhatsApp group. */
export function shareText(p: { schoolName: string; podName: string; code: string; link: string; expiresAt: number }, nowMs = Date.now()) {
  return (
    `Join the ${p.schoolName} ${p.podName} lift directory on Lift Buddy, to find parents nearby for lifts: ${p.link}\n` +
    `Code: ${p.code} (works until ${formatDate(p.expiresAt, nowMs)})`
  );
}

export const whatsAppShareLink = (text: string) => `https://wa.me/?text=${encodeURIComponent(text)}`;

/**
 * What the admin should know about a code, or null when nothing needs
 * attention. Used-up and nearly-expired codes are the "silent failure" the
 * spec wants surfaced as a prompt to make a new one.
 */
export function codeWarning(c: Pick<AdminCode, "status" | "expiresAt">, nowMs = Date.now()): string | null {
  if (c.status === "used-up") return "Used up: nobody else can join with this code. Make a new one to share.";
  if (c.status === "expired") return "Expired: nobody else can join with this code. Make a new one to share.";
  if (c.status !== "active") return null;
  const days = calendarDaysUntil(c.expiresAt, nowMs);
  if (days > WARN_DAYS) return null;
  const when = days <= 0 ? "today" : days === 1 ? "tomorrow" : `in ${days} days`;
  return `Expires ${when}. Replace it so the link in your group keeps working.`;
}

export const STATUS_LABEL: Record<CodeStatus, string> = {
  active: "Active",
  "used-up": "Used up",
  expired: "Expired",
  revoked: "Revoked",
};

/**
 * Codes the admin acts on (active ones, plus a newest code that just ran out
 * so they're prompted to replace it) and older ones kept for leak cleanup.
 */
export function splitCodes(codes: AdminCode[]) {
  const current = codes.filter((c) => c.status === "active");
  const newest = codes[0];
  if (current.length === 0 && newest && (newest.status === "used-up" || newest.status === "expired")) current.push(newest);
  const older = codes.filter((c) => !current.includes(c));
  return { current, older };
}

export function adminErrorMessage(err: unknown): string {
  const e = err as { code?: string; message?: string };
  switch (e?.code) {
    case "functions/permission-denied":
    case "functions/failed-precondition":
    case "functions/not-found":
    case "functions/invalid-argument":
      return e.message || "Something went wrong. Please try again.";
    case "functions/unavailable":
    case "functions/deadline-exceeded":
      return "We couldn't reach Lift Buddy. Check your connection and try again.";
    default:
      return "Something went wrong. Please try again.";
  }
}
