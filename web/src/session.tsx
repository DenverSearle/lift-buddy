import { onAuthStateChanged, signOut, type User } from "firebase/auth";
import { collectionGroup, getDocs, query, where } from "firebase/firestore";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { isDeadSignIn } from "./deadSignIn";
import { auth, db } from "./firebase";
import type { MemberDoc } from "./profile/member";

export interface Membership {
  podId: string;
  data: MemberDoc;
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
  return snap.docs.map((d) => ({ podId: d.ref.parent.parent!.id, data: d.data() as MemberDoc }));
}

/** The parent's profile: the same in every pod, so take the most recently confirmed copy. */
export function currentProfile(memberships: Membership[]): MemberDoc | undefined {
  return [...memberships]
    .sort((a, b) => (b.data.lastConfirmedAt?.toMillis() ?? 0) - (a.data.lastConfirmedAt?.toMillis() ?? 0))
    .at(0)?.data;
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [memberships, setMemberships] = useState<Membership[] | undefined>(undefined);

  const seq = useRef(0);

  useEffect(
    () =>
      onAuthStateChanged(auth, async (u) => {
        const mine = ++seq.current;
        setMemberships(undefined);
        if (u) {
          // A remembered sign-in may belong to an account that no longer
          // exists. Check before trusting it; this refreshes only when the
          // cached token has expired, so it's usually instant.
          try {
            await u.getIdToken();
          } catch (err) {
            if (isDeadSignIn(err)) {
              await signOut(auth); // fires this listener again with null
              return;
            }
            // Anything else (e.g. offline): carry on with what we have.
          }
          if (mine !== seq.current) return;
        }
        setUser(u);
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
