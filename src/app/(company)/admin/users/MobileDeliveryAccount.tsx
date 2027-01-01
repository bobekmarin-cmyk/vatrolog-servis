"use client";

import { useState, type FormEvent } from "react";
import { Smartphone } from "lucide-react";

type Account = { username: string; active: boolean };

export default function MobileDeliveryAccount({ initial }: { initial: Account | null }) {
  const [account, setAccount] = useState(initial);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const actionLabel = account?.active ? "Promijeni lozinku" : "Aktiviraj pristup";

  async function save(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    if (busy) return;
    const form = event && new FormData(event.currentTarget);
    if (!form && !window.confirm("Isključiti mobilni pristup i odjaviti sve mobilne uređaje?")) return;
    setError("");
    setMessage("");
    if (form && form.get("password") !== form.get("repeat")) {
      setError("Lozinke se ne podudaraju.");
      return;
    }
    setBusy(true);
    try {
      const response = await fetch("/api/admin/users/mobile-delivery", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form
          ? { action: "activate", username: form.get("username"), password: form.get("password") }
          : { action: "disable" }),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data.error ?? "Promjena nije spremljena.");
        return;
      }
      setAccount(data);
      setEditing(false);
      setMessage(data.active ? "Pristup je aktivan. Za prijavu koristite novu lozinku." : "Svi mobilni uređaji su odjavljeni.");
    } catch {
      setError("Provjerite vezu i pokušajte ponovno.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="surface space-y-3 p-4 text-sm">
      <h2 className="flex flex-wrap items-center gap-2 text-lg font-semibold">
        <Smartphone size={21} /> Mobilni potpis otpremnica
        <span className={`badge ${account?.active ? "badge-success" : "badge-neutral"}`}>
          {account?.active ? "Aktivan" : "Neaktivan"}
        </span>
      </h2>
      <p className="max-w-2xl text-[#55565c]">
        Zaseban račun za sve dostavljače na adresi <strong>/mob-otpr</strong>. Omogućuje samo pregled i potpis
        nedavnih otpremnica. Promjena lozinke odjavljuje sve mobilne uređaje.
      </p>
      {account && !editing && <p>Korisničko ime: <strong>{account.username}</strong></p>}
      {message && <p role="status" className="text-emerald-800">{message}</p>}
      {error && <p role="alert" className="text-rose-800">{error}</p>}
      {editing ? (
        <form className="max-w-sm space-y-3" onSubmit={save}>
          <label className="block">Mobilno korisničko ime
            <input className="input" name="username" defaultValue={account?.username}
              autoComplete="off" autoCapitalize="none" required minLength={4} maxLength={50} />
            <span className="help">4–50 znakova: slova a–z, brojke, točka, crtica ili podvlaka.</span>
          </label>
          <label className="block">Nova lozinka
            <input type="password" className="input" name="password" autoComplete="new-password"
              required minLength={10} maxLength={72} />
            <span className="help">Najmanje 10 znakova. Nemojte koristiti lozinku iz glavne aplikacije.</span>
          </label>
          <label className="block">Ponovite lozinku
            <input type="password" className="input" name="repeat" autoComplete="new-password" required />
          </label>
          <div className="flex gap-2">
            <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? "Spremam…" : "Spremi"}</button>
            <button type="button" disabled={busy} className="btn btn-outline"
              onClick={() => { setEditing(false); setError(""); }}>Odustani</button>
          </div>
        </form>
      ) : (
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn btn-outline" disabled={busy}
            onClick={() => { setEditing(true); setMessage(""); setError(""); }}>{actionLabel}</button>
          {account?.active && <button type="button" className="btn btn-danger" onClick={() => save()} disabled={busy}>
            Isključi pristup
          </button>}
        </div>
      )}
    </section>
  );
}
