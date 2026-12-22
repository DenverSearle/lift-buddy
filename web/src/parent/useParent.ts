import { doc, getDoc } from "firebase/firestore";
import { useEffect, useState } from "react";
import { buildDirectory, type DirectoryEntry, type PodData } from "../directory/directory";
import { db } from "../firebase";
import type { ListingDoc } from "../listing/listing";
import type { LatLng } from "../profile/geo";
import type { MemberDoc } from "../profile/member";
import type { Membership } from "../session";

/**
 * One parent as the directory would show them, read only from the caller's
 * own pods. undefined while loading, null if they aren't in any of them (or
 * have no listing).
 */
export function useParent(uid: string, myUid: string, myLocation: LatLng | null, memberships: Membership[]) {
  const [entry, setEntry] = useState<DirectoryEntry | null | undefined>(undefined);
  const podKey = memberships.map((m) => m.podId).join(",");

  useEffect(() => {
    let cancelled = false;
    setEntry(undefined);
    Promise.all(
      memberships.map(async (m): Promise<PodData> => {
        const [member, listing] = await Promise.all([
          getDoc(doc(db, "pods", m.podId, "members", uid)),
          getDoc(doc(db, "pods", m.podId, "listings", uid)),
        ]);
        return {
          podId: m.podId,
          podName: "",
          members: member.exists() ? [member.data() as MemberDoc] : [],
          listings: listing.exists() ? [listing.data() as ListingDoc] : [],
        };
      }),
    )
      .then((pods) => !cancelled && setEntry(buildDirectory(pods, myUid, myLocation)[0] ?? null))
      .catch(() => !cancelled && setEntry(null));
    return () => {
      cancelled = true;
    };
  }, [uid, myUid, podKey]);

  return entry;
}
