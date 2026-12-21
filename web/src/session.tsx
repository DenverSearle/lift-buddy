import { onAuthStateChanged, type User } from "firebase/auth";
import { collectionGroup, getDocs, query, where } from "firebase/firestore";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { auth, db } from "./firebase";

export interface Membership {
  podId: string;
}

interface Session {
  /** undefined while Firebase restores the session on load. */
  user: User | null | undefined;
  /** undefined until loaded for the signed-in user. */
  memberships: Membership[] | undefined;
  refreshMemberships: () => Promise<Membership[]>;
}

const SessionContext = createContext<Session | null>(null);

async function loadMemberships(uid: string): Promise<Membership[]> {
  const snap = await getDocs(query(collectionGroup(db, "members"), where("uid", "==", uid)));
  return snap.docs.map((d) => ({ podId: d.ref.parent.parent!.id }));
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [memberships, setMemberships] = useState<Membership[] | undefined>(undefined);

  useEffect(
    () =>
      onAuthStateChanged(auth, (u) => {
        setUser(u);
        setMemberships(undefined);
        if (u) loadMemberships(u.uid).then(setMemberships, () => setMemberships([]));
      }),
    [],
  );

  const refreshMemberships = useCallback(async () => {
    const u = auth.currentUser;
    const list = u ? await loadMemberships(u.uid) : [];
    setMemberships(list);
    return list;
  }, []);

  return <SessionContext.Provider value={{ user, memberships, refreshMemberships }}>{children}</SessionContext.Provider>;
}

export function useSession(): Session {
  const s = useContext(SessionContext);
  if (!s) throw new Error("useSession must be used inside SessionProvider");
  return s;
}
