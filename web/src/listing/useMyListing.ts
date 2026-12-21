import { doc, getDoc } from "firebase/firestore";
import { useCallback, useEffect, useState } from "react";
import { db } from "../firebase";
import type { Membership } from "../session";
import type { ListingDoc } from "./listing";

/**
 * The parent's listing. It's kept the same in every pod they belong to, so
 * take the most recently updated copy. undefined while loading, null if none.
 */
export function useMyListing(uid: string | undefined, memberships: Membership[] | undefined) {
  const [listing, setListing] = useState<ListingDoc | null | undefined>(undefined);
  const podKey = memberships?.map((m) => m.podId).join(",") ?? "";

  const load = useCallback(async () => {
    if (!uid || !memberships?.length) return setListing(null);
    const snaps = await Promise.all(memberships.map((m) => getDoc(doc(db, "pods", m.podId, "listings", uid))));
    const found = snaps.filter((s) => s.exists()).map((s) => s.data() as ListingDoc);
    found.sort((a, b) => (b.updatedAt?.toMillis() ?? 0) - (a.updatedAt?.toMillis() ?? 0));
    setListing(found[0] ?? null);
  }, [uid, podKey]);

  useEffect(() => {
    load().catch(() => setListing(null));
  }, [load]);

  return { listing, reload: load };
}
