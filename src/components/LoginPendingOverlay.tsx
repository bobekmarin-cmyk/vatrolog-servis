"use client";

import { useEffect, useRef } from "react";

type Phase = "pending" | "success";

export default function LoginPendingOverlay({ phase }: { phase: Phase | null }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (phase) ref.current?.focus();
  }, [phase]);

  if (!phase) return null;

  const title = phase === "success" ? "Prijava uspjela. Preusmjeravamo vas…" : "Prijava u tijeku";
  const body = phase === "pending" ? "Provjeravamo podatke. Pričekajte." : null;

  return (
    <div
      ref={ref}
      className="vl-login-pending-overlay"
      role="status"
      aria-live="polite"
      tabIndex={-1}
    >
      <div className="vl-login-pending-card">
        {phase === "pending" ? <span className="vl-login-pending-spinner" aria-hidden="true" /> : null}
        <p className="vl-login-pending-title">{title}</p>
        {body ? <p className="vl-login-pending-body">{body}</p> : null}
      </div>
    </div>
  );
}
