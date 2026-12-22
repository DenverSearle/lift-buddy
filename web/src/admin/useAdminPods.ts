import { doc, getDoc } from "firebase/firestore";
import { useEffect, useState } from "react";
import { db } from "../firebase";
import type { Membership } from "../session";

export interface AdminPod {
  podId: string;
  podName: string;
}

/**
 * The pods this parent is an admin of (adminUids on the pod doc, which every
 * member can read). Only decides whether to show the admin link: the server
 * checks again on every admin action.
 */
export function useAdminPods(uid: string | undefined, memberships: Membership[] | undefined) {
  const [pods, setPods] = useState<AdminPod[]>([]);
  const podKey = memberships?.map((m) => m.podId).join(",") ?? "";

  useEffect(() => {
    if (!uid || !memberships?.length) return setPods([]);
    let live = true;
    Promise.all(memberships.map((m) => getDoc(doc(db, "pods", m.podId))))
      .then((snaps) => {
        if (!live) return;
        setPods(
          snaps
            .filter((s) => ((s.get("adminUids") as string[] | undefined) ?? []).includes(uid))
            .map((s) => ({ podId: s.id, podName: (s.get("podName") as string) ?? "your pod" }))
            .sort((a, b) => a.podName.localeCompare(b.podName, undefined, { numeric: true })),
        );
      })
      .catch(() => live && setPods([]));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid, podKey]);

  return pods;
}
