// Shared shell for the two auth pages, dressed in the reader's own palette so
// signing in reads as part of the reader rather than a bolted-on app screen.
import type { ReactNode } from "react";

export default function AuthLayout({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
  footer: ReactNode;
}) {
  return (
    <div className="auth-page">
      <div className="auth-card">
        <a className="auth-back" href="/">
          <span aria-hidden="true">→</span> قرآنِ کریم پر واپس
        </a>
        <div className="auth-mark">قرآنِ کریم</div>
        <h1 className="auth-title">{title}</h1>
        <p className="auth-sub">{subtitle}</p>
        {children}
        <div className="auth-foot">{footer}</div>
      </div>
    </div>
  );
}
