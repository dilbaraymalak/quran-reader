// Shared shell for the two auth pages, dressed in the reader's own palette so
// signing in reads as part of the reader rather than a bolted-on app screen.
import { useEffect, useRef, type ReactNode } from "react";
import { applyUiLanguage, type UiLanguage } from "@/reader/ui-translations";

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
  const pageRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let language: UiLanguage = "اردو";
    try { language = JSON.parse(localStorage.getItem("quran-pro-prefs") || "{}").appLanguage || "اردو"; } catch {}
    if (pageRef.current) applyUiLanguage(pageRef.current, language);
  }, []);
  return (
    <div className="auth-page" ref={pageRef}>
      <div className="auth-card">
        <a className="auth-back" href="/" onClick={(event) => { event.preventDefault(); window.location.assign("/"); }}>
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
