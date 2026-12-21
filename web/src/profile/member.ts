import type { Timestamp } from "firebase/firestore";
import type { LatLng } from "./geo";

export interface Car {
  make: string;
  model: string;
  colour: string;
  plate: string;
}

/** pods/{podId}/members/{uid} (SPEC §4). */
export interface MemberDoc {
  uid: string;
  displayName: string;
  areaLabel: string | null;
  location: LatLng | null; // jittered, never the real pin
  car: Car | null;
  children: { grade: string }[];
  invitedBy: string | null;
  viaCode: string | null;
  joinedAt: Timestamp;
  lastConfirmedAt: Timestamp;
  consentAt?: Timestamp | null;
  consentVersion?: string | null;
}

export function isProfileComplete(m: MemberDoc): boolean {
  return Boolean(m.consentAt && m.location && m.areaLabel && m.children?.length);
}
