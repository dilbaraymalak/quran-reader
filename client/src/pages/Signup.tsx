import { useState, type FormEvent } from "react";
import { Link, Redirect } from "wouter";
import { useAuth } from "@/_core/useAuth";
import AuthLayout from "./AuthLayout";

/**
 * Create an account.
 *
 * Name is optional and is not shown in the reader; email and password are the
 * only required fields. The 8-character minimum matches the server's rule, so
 * this check is a courtesy rather than the real boundary.
 */
export default function Signup() {
  const { signup, user } = useAuth();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    if (password.length < 8) {
      setError("پاس ورڈ کم از کم 8 حروف کا ہونا چاہیے۔");
      return;
    }
    setBusy(true);
    try {
      await signup(email.trim(), password, name.trim() || undefined);
    } catch (err) {
      setError(err instanceof Error ? err.message : "اکاؤنٹ نہیں بن سکا");
    } finally {
      setBusy(false);
    }
  }

  if (user) return <Redirect to="/" />;

  return (
    <AuthLayout
      title="اکاؤنٹ بنائیں"
      subtitle="اکاؤنٹ بنانے سے آپ کی ترجیحات — تھیم، فونٹ سائز، قاری، وقفہ اور پڑھنے کی جگہ — محفوظ ہو جائیں گی اور ہر ڈیوائس پر دستیاب ہوں گی۔"
      footer={
        <>
          پہلے سے اکاؤنٹ ہے؟{" "}
          <Link className="auth-link" to="/login">
            سائن ان
          </Link>
        </>
      }
    >
      <form className="auth-form" onSubmit={onSubmit}>
        <label className="auth-field">
          <span>نام (اختیاری)</span>
          <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
        </label>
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
            autoComplete="new-password"
            minLength={8}
            required
            dir="ltr"
            placeholder="کم از کم 8 حروف"
          />
        </label>
        {error && (
          <p className="auth-error" role="alert">
            {error}
          </p>
        )}
        <button className="auth-submit" type="submit" disabled={busy}>
          {busy ? "اکاؤنٹ بن رہا ہے…" : "اکاؤنٹ بنائیں"}
        </button>
      </form>
      <Link className="auth-skip" to="/">Continue Without Account / Skip</Link>
    </AuthLayout>
  );
}
