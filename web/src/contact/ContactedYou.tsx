import { collection, doc, getDoc, getDocs, limit, orderBy, query, Timestamp, where } from "firebase/firestore";
import { useEffect, useState } from "react";
import { db } from "../firebase";
import { daysAgo } from "./intro";

/** How far back "recently in touch" looks. */
const RECENT_DAYS = 30;

interface Contact {
  fromUid: string;
  name: string;
  at: number;
}

/**
 * The recipient's side of a reveal (SPEC §5.7 "notify the recipient"): parents
 * who opened WhatsApp to message you, newest first, one line per parent.
 */
export function ContactedYou({ uid }: { uid: string }) {
  const [contacts, setContacts] = useState<Contact[]>([]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const since = Timestamp.fromMillis(Date.now() - RECENT_DAYS * 86_400_000);
      const snap = await getDocs(
        query(collection(db, "contactEvents"), where("toUid", "==", uid), orderBy("createdAt", "desc"), limit(50)),
      );
      const latest = new Map<string, { podId: string; at: number }>();
      for (const d of snap.docs) {
        const e = d.data() as { fromUid: string; podId: string; createdAt: Timestamp };
        if (e.createdAt.toMillis() < since.toMillis() || latest.has(e.fromUid)) continue;
        latest.set(e.fromUid, { podId: e.podId, at: e.createdAt.toMillis() });
      }
      const list = await Promise.all(
        [...latest].slice(0, 5).map(async ([fromUid, { podId, at }]) => {
          const m = await getDoc(doc(db, "pods", podId, "members", fromUid)).catch(() => null);
          const name = (m?.exists() && (m.data().displayName as string)) || "A parent who has since left your pod";
          return { fromUid, name, at };
        }),
      );
      if (!cancelled) setContacts(list);
    })().catch(() => {
      // Nice to have: the directory works without it.
    });
    return () => {
      cancelled = true;
    };
  }, [uid]);

  if (contacts.length === 0) return null;
  const now = Date.now();
  return (
    <section className="summary" data-testid="contacted-you" aria-labelledby="contacted-heading">
      <h2 id="contacted-heading" className="section-label">
        Recently in touch
      </h2>
      <p className="muted small">These parents opened WhatsApp to message you. Look out for their message.</p>
      <ul className="plain">
        {contacts.map((c) => (
          <li key={c.fromUid}>
            {c.name} <span className="muted small">· {daysAgo(c.at, now)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
