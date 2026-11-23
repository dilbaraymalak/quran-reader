import { useState, type FormEvent } from "react";
import { Link, Redirect } from "wouter";
import { useAuth } from "@/_core/useAuth";
import AuthLayout from "./AuthLayout";

/**
 * Sign in.
 *
 * Redirects declaratively on the auth state rather than navigating right after
 * the await: the session query and this render are not the same tick, so an
 * imperative jump can land back on this page.
 */
export default function Login() {
  const { login, user } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await login(email.trim(), password);
    } catch (err) {
      setError(err instanceof Error ? err.message : "سائن ان نہیں ہو سکا");
    } finally {
      setBusy(false);
    }
  }

  if (user) return <Redirect to="/" />;

  return (
    <AuthLayout
      title="سائن ان"
      subtitle="اپنے اکاؤنٹ میں داخل ہوں تاکہ آپ کی ترجیحات ہر ڈیوائس پر دستیاب ہوں۔"
      footer={
        <>
          اکاؤنٹ نہیں ہے؟{" "}
          <Link className="auth-link" to="/signup">
            اکاؤنٹ بنائیں
          </Link>
        </>
      }
    >
      <form className="auth-form" onSubmit={onSubmit}>
        <label className="auth-field">
          <span>ای میل</span>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
            required
            dir="ltr"
            placeholder="you@example.com"
          />
        </label>
        <label className="auth-field">
          <span>پاس ورڈ</span>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
            required
            dir="ltr"
            placeholder="••••••••"
          />
        </label>
        <Link className="auth-link" to="/forgot-password">Forgot password?</Link>
        {error && (
          <p className="auth-error" role="alert">
            {error}
          </p>
        )}
        <button className="auth-submit" type="submit" disabled={busy}>
          {busy ? "سائن ان ہو رہا ہے…" : "سائن ان"}
        </button>
      </form>
    </AuthLayout>
  );
}
