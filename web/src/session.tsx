import { onAuthStateChanged, signOut, type User } from "firebase/auth";
import { collectionGroup, getDocsFromServer, query, where } from "firebase/firestore";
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
  /** True when the pod lookup couldn't reach the server; App shows a "can't connect" screen. */
  membershipsFailed: boolean;
}

const SessionContext = createContext<Session | null>(null);

/**
 * From the server only: when Firestore can't connect, plain getDocs quietly
 * answers from the (empty) cache, which looks exactly like "not in a pod" and
 * sends a member who just joined back to the code screen.
 */
async function loadMemberships(uid: string): Promise<Membership[]> {
  const snap = await getDocsFromServer(query(collectionGroup(db, "members"), where("uid", "==", uid)));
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
  const [membershipsFailed, setMembershipsFailed] = useState(false);

  const seq = useRef(0);
  // Only the latest lookup may set the result, so a slow earlier one can't
  // overwrite the fresh list read right after joining.
  const loadSeq = useRef(0);
  const load = useCallback(async (uid: string) => {
    const mine = ++loadSeq.current;
    try {
      const list = await loadMemberships(uid);
      if (mine === loadSeq.current) {
        setMemberships(list);
        setMembershipsFailed(false);
      }
      return list;
    } catch (err) {
      if (mine === loadSeq.current) setMembershipsFailed(true);
      throw err;
    }
  }, []);

  useEffect(
    () =>
      onAuthStateChanged(auth, async (u) => {
        const mine = ++seq.current;
        setMemberships(undefined);
        setMembershipsFailed(false);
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
        if (u) load(u.uid).catch(() => {}); // failure shows the "can't connect" screen
      }),
    [load],
  );

  const refreshMemberships = useCallback(async () => {
    const u = auth.currentUser;
    if (u) return load(u.uid);
    setMemberships([]);
    return [];
  }, [load]);

  return (
    <SessionContext.Provider value={{ user, memberships, refreshMemberships, membershipsFailed }}>
      {children}
    </SessionContext.Provider>
  );
}

export function useSession(): Session {
  const s = useContext(SessionContext);
  if (!s) throw new Error("useSession must be used inside SessionProvider");
  return s;
}
