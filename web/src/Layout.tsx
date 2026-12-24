import type { ReactNode } from "react";
import { Link } from "react-router";

export function Layout({ children }: { children: ReactNode }) {
  return (
    <div className="shell">
      <header className="top">
        <Link to="/" className="wordmark">
          <img src="/logo.svg" alt="" width={32} height={32} />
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
