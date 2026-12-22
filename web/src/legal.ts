/**
 * The facts the privacy notice and terms depend on, kept in one place.
 *
 * Anything still in [square brackets] is a placeholder: `npm run deploy`
 * refuses to publish while one is left (scripts/deploy.mjs).
 */

/** The POPIA responsible party (SPEC §7). */
export const RESPONSIBLE_PARTY = {
  legalName: "[Your full legal name]",
  /** Where parents send access, correction and deletion requests. */
  contactEmail: "[contact email address]",
};

/** When a parent must re-confirm by, after the January reminder (SPEC §9). */
export const RECONFIRM_DEADLINE = "31 March";

/** How long we take, at most, to act on a deletion request. */
export const DELETION_DAYS = 30;

/**
 * Version of the privacy notice and terms a parent agrees to at profile setup,
 * stored with their consent timestamp. Change it whenever either page changes
 * in a way parents should agree to again.
 */
export const PRIVACY_NOTICE_VERSION = "2026-12-22";
export const LAST_UPDATED = "22 December 2026";
