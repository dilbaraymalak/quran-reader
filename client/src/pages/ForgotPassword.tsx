import { useState, type FormEvent } from "react";
import { Link } from "wouter";
import { trpc } from "@/_core/trpc";
import AuthLayout from "./AuthLayout";

export default function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [token, setToken] = useState(() => new URLSearchParams(location.search).get("token") || "");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const request = trpc.auth.requestPasswordReset.useMutation();
  const reset = trpc.auth.resetPassword.useMutation();

  async function requestCode(event: FormEvent) {
    event.preventDefault(); setError(""); setMessage("");
    try {
      const result = await request.mutateAsync({ email: email.trim() });
      if (result.resetCode) { setToken(result.resetCode); setMessage("Local testing reset code (expires in 15 minutes):"); }
      else setMessage("If the account exists, a reset link has been sent to its email address.");
    } catch (e) { setError(e instanceof Error ? e.message : "Could not create a reset request."); }
  }

  async function changePassword(event: FormEvent) {
    event.preventDefault(); setError(""); setMessage("");
    try {
      await reset.mutateAsync({ token: token.trim(), password });
      setMessage("Password reset complete. You can log in now."); setToken(""); setPassword("");
      history.replaceState(null, "", "/forgot-password");
    } catch (e) { setError(e instanceof Error ? e.message : "Reset code is invalid or expired."); }
  }

  return <AuthLayout title="Reset password" subtitle="Use a one-time reset code to choose a new password." footer={<><Link className="auth-link" to="/login">Log in</Link> · <Link className="auth-link" to="/signup">Create account</Link></>}>
    {!token ? <form className="auth-form" onSubmit={requestCode}>
      <label className="auth-field"><span>Email</span><input type="email" value={email} onChange={e=>setEmail(e.target.value)} autoComplete="email" placeholder="you@example.com" dir="ltr" required /></label>
      {error && <p className="auth-error" role="alert">{error}</p>}{message && <p role="status">{message}</p>}
      <button className="auth-submit" type="submit" disabled={request.isPending}>{request.isPending ? "Requesting…" : "Get reset code"}</button>
    </form> : <form className="auth-form" onSubmit={changePassword}>
      {message && <p role="status">{message}</p>}
      <label className="auth-field"><span>Reset code</span><input value={token} onChange={e=>setToken(e.target.value)} autoComplete="one-time-code" required dir="ltr" /></label>
      <label className="auth-field"><span>New password</span><input type="password" value={password} onChange={e=>setPassword(e.target.value)} autoComplete="new-password" minLength={8} required dir="ltr" /></label>
      {error && <p className="auth-error" role="alert">{error}</p>}
      <button className="auth-submit" type="submit" disabled={reset.isPending}>{reset.isPending ? "Saving…" : "Set new password"}</button>
    </form>}
  </AuthLayout>;
}
