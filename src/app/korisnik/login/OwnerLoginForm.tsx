"use client";

import { useState } from "react";
import LoginPendingOverlay from "@/components/LoginPendingOverlay";
import { loginFetchSignal, loginRequestErrorMessage } from "@/lib/loginRequest";

export default function OwnerLoginForm() {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [redirecting, setRedirecting] = useState(false);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const form = e.currentTarget;
    const fd = new FormData(form);
    setBusy(true);
    let willRedirect = false;
    try {
      const res = await fetch("/api/portal/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ email: fd.get("email"), password: fd.get("password") }),
        signal: loginFetchSignal(),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; redirect?: string; error?: string };
      if (res.ok && data.ok && data.redirect) {
        willRedirect = true;
        setRedirecting(true);
        window.location.assign(data.redirect);
        return;
      }
      setError(data.error ?? "Neispravni podaci za prijavu.");
    } catch (err) {
      setError(loginRequestErrorMessage(err));
    } finally {
      if (!willRedirect) setBusy(false);
    }
  }

  const pending = busy || redirecting;
  const overlayPhase = redirecting ? "success" : busy ? "pending" : null;

  return (
    <div className="vl-login-pending-host">
      <div inert={pending || undefined}>
        {error && (
          <div role="alert" className="mb-4 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            {error}
          </div>
        )}
        <form className="space-y-4" onSubmit={handleSubmit} aria-busy={pending}>
          <div>
            <label className="label" htmlFor="email">E-mail</label>
            <input id="email" name="email" type="email" autoComplete="username" className="input" required disabled={pending} />
          </div>
          <div>
            <label className="label" htmlFor="password">Lozinka</label>
            <input id="password" name="password" type="password" autoComplete="current-password" className="input" required disabled={pending} />
          </div>
          <button className="btn btn-primary h-10 w-full" type="submit" disabled={pending} aria-busy={pending}>
            {redirecting ? "Preusmjeravanje…" : busy ? "Prijava…" : "Prijavi se"}
          </button>
        </form>
      </div>
      <LoginPendingOverlay phase={overlayPhase} />
    </div>
  );
}
