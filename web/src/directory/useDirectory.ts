import { collection, doc, getDoc, getDocs } from "firebase/firestore";
import { useCallback, useEffect, useState } from "react";
import { db } from "../firebase";
import type { ListingDoc } from "../listing/listing";
import type { MemberDoc } from "../profile/member";
import type { Membership } from "../session";
import type { PodData } from "./directory";

async function loadPod(podId: string): Promise<PodData> {
  const [pod, members, listings] = await Promise.all([
    getDoc(doc(db, "pods", podId)),
    getDocs(collection(db, "pods", podId, "members")),
    getDocs(collection(db, "pods", podId, "listings")),
  ]);
  return {
    podId,
    podName: (pod.data()?.podName as string | undefined) ?? "your",
    members: members.docs.map((d) => d.data() as MemberDoc),
    listings: listings.docs.map((d) => d.data() as ListingDoc),
  };
}

type State = { status: "loading" } | { status: "error" } | { status: "ready"; pods: PodData[] };

/** Members and listings of every pod the parent belongs to (the rules allow nothing wider). */
export function useDirectory(memberships: Membership[] | undefined) {
  const [state, setState] = useState<State>({ status: "loading" });
  const podKey = memberships?.map((m) => m.podId).join(",") ?? "";

  const load = useCallback(async () => {
    if (!memberships?.length) return;
    setState({ status: "loading" });
    try {
      const pods = await Promise.all(memberships.map((m) => loadPod(m.podId)));
      pods.sort((a, b) => a.podName.localeCompare(b.podName, undefined, { numeric: true }));
      setState({ status: "ready", pods });
    } catch {
      setState({ status: "error" });
    }
  }, [podKey]);

  useEffect(() => {
    void load();
  }, [load]);

  return { state, reload: load };
}
