import { useCallback, useEffect, useRef, useState } from "react";
import { Link, Navigate, useParams } from "react-router";
import { createPodCode, listPodAdmin, removeMember, revokePodCode } from "../api";
import { Layout } from "../Layout";
import { Segmented } from "../Segmented";
import { useSession } from "../session";
import {
  adminErrorMessage,
  codeWarning,
  EXPIRY_DAYS,
  formatDate,
  joinLink,
  shareText,
  splitCodes,
  STATUS_LABEL,
  USE_CAPS,
  whatsAppShareLink,
  type AdminCode,
  type AdminData,
  type AdminMember,
} from "./admin";

/** "/admin/:podId": invite codes and members for one pod (SPEC §5.9). */
export function AdminPage() {
  const { podId = "" } = useParams();
  const { user, memberships } = useSession();
  const [data, setData] = useState<AdminData | null>(null);
  const [error, setError] = useState<{ message: string; denied: boolean } | null>(null);

  const load = useCallback(async () => {
    try {
      const { data } = await listPodAdmin({ podId });
      setData(data);
      setError(null);
    } catch (err) {
      setError({ message: adminErrorMessage(err), denied: (err as { code?: string }).code === "functions/permission-denied" });
    }
  }, [podId]);

  useEffect(() => {
    if (user) void load();
  }, [user, load]);

  if (user === undefined || (user && memberships === undefined)) return <Loading />;
  if (!user) return <Navigate to="/" replace />;

  if (error && !data) {
    return (
      <Layout>
        <div className="stack">
          <h1>{error.denied ? "This page is for pod admins" : "We couldn't load this page"}</h1>
          <p>{error.denied ? "Only the admins of this pod can manage its invite codes." : error.message}</p>
          <Link to="/">Back to the parents</Link>
        </div>
      </Layout>
    );
  }
  if (!data) return <Loading />;
  return <AdminView podId={podId} myUid={user.uid} data={data} reload={load} />;
}

function Loading() {
  return (
    <Layout>
      <p className="muted" aria-busy="true">
        Loading…
      </p>
    </Layout>
  );
}

type Pending =
  | { kind: "revoke" | "replace"; code: AdminCode }
  | { kind: "remove"; member: AdminMember };

interface Notice {
  text: string;
  /** Offer to replace this code (after removing someone who joined with it). */
  replace?: AdminCode;
}

function AdminView({ podId, myUid, data, reload }: { podId: string; myUid: string; data: AdminData; reload: () => Promise<void> }) {
  const [cap, setCap] = useState<(typeof USE_CAPS)[number]>("25");
  const [days, setDays] = useState<(typeof EXPIRY_DAYS)[number]>("30");
  const [fresh, setFresh] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const noticeRef = useRef<HTMLDivElement>(null);

  // Actions happen far down the page; bring their outcome into view.
  useEffect(() => {
    if (notice) noticeRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [notice]);

  const members = new Map(data.members.map((m) => [m.uid, m]));
  const { current, older } = splitCodes(data.codes);

  function ask(p: Pending) {
    setPending(p);
    setError(null);
    dialog.current?.showModal();
  }

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await action();
      dialog.current?.close();
      await reload();
    } catch (err) {
      setError(adminErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const makeCode = () =>
    run(async () => {
      const { data: made } = await createPodCode({ podId, maxUses: Number(cap), days: Number(days) });
      setFresh(made.id);
      setNotice(null);
    });

  function confirm() {
    const p = pending!;
    if (p.kind === "remove") {
      return run(async () => {
        const { data: out } = await removeMember({ podId, uid: p.member.uid });
        const via = data.codes.find((c) => c.id === out.viaCode && c.status === "active");
        setNotice({
          text:
            `${p.member.name} was removed from ${data.podName}.` +
            (via ? ` They joined with ${via.code}, which still works. Replace it if they shouldn't be able to rejoin.` : ""),
          replace: via,
        });
      });
    }
    return run(async () => {
      const { data: out } = await revokePodCode({ podId, codeId: p.code.id, replace: p.kind === "replace" });
      if (out.replacedBy) {
        setFresh(out.replacedBy.id);
        setNotice(null);
      } else {
        setNotice({ text: `${p.code.code} was revoked. Parents who joined with it stay in the pod.` });
      }
    });
  }

  const cardProps = {
    data,
    members,
    myUid,
    onRevoke: (code: AdminCode) => ask({ kind: "revoke", code }),
    onReplace: (code: AdminCode) => ask({ kind: "replace", code }),
    onRemove: (member: AdminMember) => ask({ kind: "remove", member }),
  };

  return (
    <Layout>
      <div className="stack" data-testid="admin-page">
        <Link to="/" className="back">
          ← Home
        </Link>
        <div>
          <h1>{data.podName} admin</h1>
          <p className="muted small">{data.schoolName}. Only this pod's admins see this page.</p>
        </div>

        <div role="status">
          {notice && (
            <div className="notice stack-tight" data-testid="admin-notice" ref={noticeRef}>
              <p>{notice.text}</p>
              {notice.replace && (
                <button type="button" className="link" onClick={() => ask({ kind: "replace", code: notice.replace! })}>
                  Replace {notice.replace.code}
                </button>
              )}
            </div>
          )}
        </div>

        <section className="stack" aria-labelledby="codes-heading">
          <h2 id="codes-heading">Invite codes</h2>
          {current.length === 0 ? (
            <p className="empty">No working code. Parents can't join until you make one below.</p>
          ) : (
            <ul className="cards" aria-label="Current codes">
              {current.map((c) => (
                <CodeCard key={c.id} code={c} fresh={c.id === fresh} actions {...cardProps} />
              ))}
            </ul>
          )}
        </section>

        <section className="stack new-code" aria-labelledby="new-code-heading">
          <h2 id="new-code-heading">Make a new code</h2>
          <Segmented
            legend="How many parents can join with it?"
            name="cap"
            value={cap}
            onChange={setCap}
            options={USE_CAPS.map((n) => [n, n] as [typeof n, string])}
          />
          <Segmented
            legend="How long does it work?"
            name="days"
            value={days}
            onChange={setDays}
            options={EXPIRY_DAYS.map((d) => [d, `${d} days`] as [typeof d, string])}
          />
          {error && !pending && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <button type="button" className="primary" onClick={makeCode} disabled={busy}>
            {busy && !pending ? "Making a code…" : "Make a new code"}
          </button>
        </section>

        {older.length > 0 && (
          <details className="older">
            <summary>Older codes ({older.length})</summary>
            <ul className="cards" aria-label="Older codes">
              {older.map((c) => (
                <CodeCard key={c.id} code={c} fresh={false} actions={false} {...cardProps} />
              ))}
            </ul>
          </details>
        )}

        <details className="older">
          <summary>Everyone in {data.podName} ({data.members.length})</summary>
          <ul className="plain people" aria-label="Members">
            {data.members.map((m) => (
              <Person key={m.uid} member={m} myUid={myUid} onRemove={cardProps.onRemove} />
            ))}
          </ul>
        </details>
      </div>

      <dialog
        ref={dialog}
        className="sheet"
        aria-labelledby="admin-dialog-title"
        onClose={() => {
          setPending(null);
          setError(null);
        }}
      >
        {pending && (
          <div className="stack">
            <h2 id="admin-dialog-title">{dialogTitle(pending, data.podName)}</h2>
            <p>{dialogBody(pending)}</p>
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            <button type="button" className={pending.kind === "replace" ? "primary" : "primary danger"} onClick={confirm} disabled={busy}>
              {busy ? "Saving…" : pending.kind === "remove" ? "Remove" : pending.kind === "revoke" ? "Revoke code" : "Replace code"}
            </button>
            <button type="button" className="link" onClick={() => dialog.current?.close()}>
              Cancel
            </button>
          </div>
        )}
      </dialog>
    </Layout>
  );
}

function dialogTitle(p: Pending, podName: string) {
  if (p.kind === "remove") return `Remove ${p.member.name} from ${podName}?`;
  return `${p.kind === "revoke" ? "Revoke" : "Replace"} ${p.code.code}?`;
}

function dialogBody(p: Pending) {
  if (p.kind === "remove") {
    return "They'll no longer see this pod's parents, and parents here won't see them. Their other pods aren't affected.";
  }
  if (p.kind === "revoke") return "Nobody new can join with it. Parents who already joined stay in the pod.";
  return p.code.status === "active"
    ? "It stops working straight away and you get a new code to share. Parents who already joined stay in the pod."
    : "You'll get a new code with the same limits to share.";
}

function CodeCard({
  code,
  fresh,
  actions,
  data,
  members,
  myUid,
  onRevoke,
  onReplace,
  onRemove,
}: {
  code: AdminCode;
  fresh: boolean;
  /** Revoke / replace: only on current codes, not the history. */
  actions: boolean;
  data: AdminData;
  members: Map<string, AdminMember>;
  myUid: string;
  onRevoke: (c: AdminCode) => void;
  onReplace: (c: AdminCode) => void;
  onRemove: (m: AdminMember) => void;
}) {
  const [copied, setCopied] = useState<string | null>(null);
  const ref = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (fresh) ref.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [fresh]);
  const active = code.status === "active";
  const link = joinLink(window.location.origin, code.code);
  const warning = codeWarning(code);
  const joined = code.joined.map((uid) => members.get(uid)).filter((m): m is AdminMember => !!m);

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied("Link copied.");
    } catch {
      setCopied("Couldn't copy. Press and hold the code to copy it instead.");
    }
  }

  const dated =
    code.status === "active"
      ? `works until ${formatDate(code.expiresAt)}`
      : code.status === "revoked"
        ? `revoked ${formatDate(code.revokedAt ?? code.expiresAt)}`
        : code.status === "expired"
          ? `expired ${formatDate(code.expiresAt)}`
          : "used up";

  return (
    <li ref={ref} className={`code-card${fresh ? " fresh" : ""}${active ? "" : " inactive"}`} aria-label={code.code} data-testid="code-card">
      <div className="card-top">
        <span className="code">{code.code}</span>
        <span className={`badge${active ? "" : " muted-badge"}`}>{STATUS_LABEL[code.status]}</span>
      </div>
      {fresh && <p className="fresh-note">New code ready. Share it in your grade's WhatsApp group.</p>}
      <p className="muted small">
        {code.usedCount} of {code.maxUses} joins used · {dated}
      </p>
      {warning && <p className="notice">{warning}</p>}

      {active && (
        <div className="share-row">
          <a
            className="button primary whatsapp"
            href={whatsAppShareLink(shareText({ ...data, code: code.code, link, expiresAt: code.expiresAt }))}
            target="_blank"
            rel="noopener noreferrer"
          >
            Share on WhatsApp
          </a>
          <button type="button" className="secondary" onClick={copy}>
            Copy link
          </button>
        </div>
      )}
      {copied && (
        <p className="muted small" role="status">
          {copied}
        </p>
      )}

      {/* Who joined, right beside revoke, so cleaning up a leaked code is obvious (SPEC §5.9). */}
      <div className="joined">
        <h3>Joined with this code ({joined.length})</h3>
        {joined.length === 0 ? (
          <p className="muted small">Nobody yet.</p>
        ) : (
          <ul className="plain people" aria-label={`Joined with ${code.code}`}>
            {joined.map((m) => (
              <Person key={m.uid} member={m} myUid={myUid} onRemove={onRemove} />
            ))}
          </ul>
        )}
        {actions && (
          <div className="code-actions">
            {active && (
              <button type="button" className="secondary" onClick={() => onRevoke(code)}>
                Revoke
              </button>
            )}
            <button type="button" className="secondary" onClick={() => onReplace(code)}>
              {active ? "Replace code" : "Make a replacement"}
            </button>
          </div>
        )}
      </div>
    </li>
  );
}

function Person({ member, myUid, onRemove }: { member: AdminMember; myUid: string; onRemove: (m: AdminMember) => void }) {
  const tag = member.uid === myUid ? "You" : member.isAdmin ? "Admin" : null;
  return (
    <li className="person">
      <span>
        {member.name}
        {member.joinedAt != null && <span className="muted small"> · joined {formatDate(member.joinedAt)}</span>}
      </span>
      {tag ? (
        <span className="muted small">{tag}</span>
      ) : (
        <button type="button" className="link danger-link" onClick={() => onRemove(member)} aria-label={`Remove ${member.name}`}>
          Remove
        </button>
      )}
    </li>
  );
}
