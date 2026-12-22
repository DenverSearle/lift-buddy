import type { ReactNode } from "react";
import { Link } from "react-router";

export function Layout({ children }: { children: ReactNode }) {
  return (
    <div className="shell">
      <header className="top">
        <Link to="/" className="wordmark">
          <img src="/icon.svg" alt="" width={28} height={28} />
          Lift Buddy
        </Link>
      </header>
      <main className="card">{children}</main>
      <footer className="foot">
        <Link to="/privacy">Privacy</Link>
        <span aria-hidden="true"> · </span>
        <Link to="/terms">Terms</Link>
      </footer>
    </div>
  );
}
