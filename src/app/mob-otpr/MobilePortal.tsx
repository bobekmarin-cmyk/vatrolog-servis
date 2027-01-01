"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { CircleCheck, LockKeyhole, LogOut, RefreshCw, Search, Smartphone } from "lucide-react";
import DeliverySignaturePanel from "@/components/DeliverySignaturePanel";
import VatroLogLogo from "@/components/VatroLogLogo";
import { formatDateDdMmYyyy } from "@/lib/dateFormat";
import type { DeliverySignatureInput } from "@/lib/deliverySignatureContract";

type Note = { id: string; number: string; signed: boolean };
type Row = Note & { customerName: string; issuedAt: string };
type Locked = { kind: "locked"; note: Note | null; expiresAt: string };
type State =
  | { kind: "loading" | "login" | "retry" }
  | { kind: "list"; notes: Row[]; expiresAt: string }
  | Locked;

const channelName = "vatrolog-mobile-session";
const offline = "Provjerite internetsku vezu i pokušajte ponovno.";

class RequestError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

async function request<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  try {
    const response = await fetch(`/api/mob-otpr/${path}`, {
      method, cache: "no-store", mode: "same-origin",
      ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}),
    });
    const data = await response.json();
    if (!response.ok) throw new RequestError(data.error ?? "Pokušajte ponovno.", response.status);
    return data;
  } catch (err) {
    if (err instanceof RequestError) throw err;
    throw new RequestError(offline, 0);
  }
}

export default function MobilePortal() {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [error, setError] = useState("");
  const [signing, setSigning] = useState(false);
  const [busy, setBusy] = useState(false);
  const channel = useRef<BroadcastChannel | null>(null);
  const generation = useRef(0);
  const expiresAt = "expiresAt" in state ? state.expiresAt : null;

  const refresh = useCallback(async () => {
    const key = ++generation.current;
    setState({ kind: "loading" });
    setSigning(false);
    setError("");
    try {
      const next = await request<State>("notes");
      if (key === generation.current) setState(next);
    } catch (err) {
      if (key !== generation.current) return;
      if (err instanceof RequestError && err.status === 401) setState({ kind: "login" });
      else {
        setState({ kind: "retry" });
        setError(err instanceof Error ? err.message : offline);
      }
    }
  }, []);

  useEffect(() => {
    const messages = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel(channelName) : null;
    channel.current = messages;
    if (messages) messages.onmessage = refresh;
    const restore = (event: PageTransitionEvent) => { if (event.persisted) void refresh(); };
    window.addEventListener("pageshow", restore);
    queueMicrotask(refresh);
    return () => {
      window.removeEventListener("pageshow", restore);
      messages?.close();
    };
  }, [refresh]);

  useEffect(() => {
    if (!expiresAt) return;
    const expiry = window.setTimeout(() => {
      ++generation.current;
      setState({ kind: "login" });
      setSigning(false);
      setError("Prijava je istekla. Ponovno se prijavite.");
    }, Math.max(0, Date.parse(expiresAt) - Date.now()));
    return () => window.clearTimeout(expiry);
  }, [expiresAt]);

  useEffect(() => {
    if (state.kind !== "list") return;
    function recheck() {
      if (!document.hidden) void refresh();
    }
    document.addEventListener("visibilitychange", recheck);
    window.addEventListener("offline", refresh);
    return () => {
      document.removeEventListener("visibilitychange", recheck);
      window.removeEventListener("offline", refresh);
    };
  }, [state.kind, refresh]);

  async function authenticate(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    const form = event && new FormData(event.currentTarget);
    if (event) event.currentTarget.reset();
    setBusy(true);
    setError("");
    try {
      await request("session", form ? "POST" : "DELETE", form && Object.fromEntries(form));
      channel.current?.postMessage("changed");
      await refresh();
    } catch (err) {
      if (err instanceof RequestError && err.status === 401) setState({ kind: "login" });
      setError(err instanceof Error ? err.message : offline);
    } finally {
      setBusy(false);
    }
  }

  async function handOver(id: string) {
    // Discard the entire staff view before sending the request. If its response is
    // lost, only a fresh server check may restore a list.
    const key = ++generation.current;
    setState({ kind: "loading" });
    setError("");
    try {
      const locked = await request<Locked>("notes", "POST", { id });
      if (generation.current !== key) return;
      setState(locked);
      setSigning(true);
    } catch (err) {
      if (generation.current !== key) return;
      setState({ kind: "retry" });
      setError(err instanceof Error ? err.message : offline);
    } finally {
      channel.current?.postMessage("changed");
    }
  }

  async function submit(signature: DeliverySignatureInput) {
    if (state.kind !== "locked" || !state.note) return;
    const key = generation.current;
    try {
      await request(`notes/${state.note.id}`, "POST", signature);
      if (generation.current !== key) return;
      setState({ ...state, note: { ...state.note, signed: true } });
      setSigning(false);
      channel.current?.postMessage("changed");
    } catch (err) {
      // Leave the exact drawing and confirmation intact on retryable failures.
      if (!(err instanceof RequestError) || ![401, 403, 404, 409].includes(err.status)) throw err;
      if (generation.current !== key) return;
      setSigning(false);
      setState(err.status === 401 ? { kind: "login" } : { ...state, note: null });
      setError(err.message);
    }
  }

  return (
    <main className="vl-app">
      <div className="mx-auto min-h-dvh max-w-xl bg-white px-5 pb-12">
        <header className="flex min-h-16 items-center justify-between border-b border-[#dadadd]">
          <VatroLogLogo size="md" />
          {state.kind === "list" && (
            <button className="btn btn-ghost min-h-11" disabled={busy} onClick={() => authenticate()}>
              <LogOut size={17} /> Odjava
            </button>
          )}
          {state.kind === "locked" && <LockKeyhole aria-label="Zaključan prikaz" size={20} />}
        </header>
        {error && <p className="mt-4 rounded-md bg-rose-50 p-3 text-rose-800" role="alert">{error}</p>}
        {state.kind === "loading" && <p className="py-8" role="status">Učitavam otpremnice…</p>}
        {state.kind === "retry" && (
          <button className="btn btn-outline mt-5 min-h-12" onClick={refresh}><RefreshCw size={18} /> Pokušaj ponovno</button>
        )}
        {state.kind === "login" && (
          <section className="mx-auto max-w-sm pt-[9dvh]">
            <h1 className="text-3xl font-bold">Potpis otpremnica</h1>
            <p className="mb-7 mt-2 text-[#55565c]">Prijavite se mobilnim računom svoje tvrtke.</p>
            <form className="space-y-4" onSubmit={authenticate} autoComplete="off">
              <label className="block font-medium">Korisničko ime
                <input className="input min-h-12 text-base" name="username" required maxLength={50}
                  autoCapitalize="none" spellCheck={false} />
              </label>
              <label className="block font-medium">Lozinka
                <input className="input min-h-12 text-base" type="password" name="password" required maxLength={72} />
              </label>
              <button className="btn btn-primary min-h-12 w-full text-base" disabled={busy}>
                {busy ? "Prijavljujem…" : "Prijavi se"}
              </button>
            </form>
            <p className="mt-5 text-sm text-[#55565c]">Potrebna je internetska veza. Automatska odjava je u 05:00 po zagrebačkom vremenu.</p>
          </section>
        )}
        {state.kind === "list" && <NoteList notes={state.notes} onSelect={handOver} refresh={refresh} />}
        {state.kind === "locked" && (
          <section className="space-y-4 pt-8">
            <h1 className="text-2xl font-bold">{state.note ? `Otpremnica ${state.note.number}` : "Pregled nije dostupan"}</h1>
            {state.note?.signed ? (
              <p className="flex items-center gap-2 font-semibold text-emerald-800" role="status"><CircleCheck /> Otpremnica je potpisana.</p>
            ) : state.note && (
              <button type="button" className="btn btn-primary min-h-12 w-full text-base" onClick={() => setSigning(true)}>
                Pregledaj i potpiši
              </button>
            )}
            <p>Vratite uređaj dostavljaču.</p>
            <form className="space-y-3 border-t border-[#dadadd] pt-5" onSubmit={authenticate} autoComplete="off">
              <label className="block font-medium">Lozinka dostavljača
                <input className="input min-h-12 text-base" type="password" name="password"
                  required maxLength={72} autoComplete="new-password" />
              </label>
              <button className="btn btn-outline min-h-12 w-full text-base" disabled={busy}>
                <LockKeyhole size={17} /> Povratak na popis
              </button>
            </form>
            {signing && state.note && !state.note.signed && (
              <DeliverySignaturePanel source="mobile" pdfUrl={`/api/mob-otpr/notes/${state.note.id}`}
                onCancel={() => setSigning(false)} onSubmit={submit} />
            )}
          </section>
        )}
      </div>
    </main>
  );
}

function NoteList({ notes, onSelect, refresh }: {
  notes: Row[]; onSelect: (id: string) => void; refresh: () => void;
}) {
  const [search, setSearch] = useState("");
  const key = search.trim().toLocaleLowerCase("hr");
  const rows = notes.filter((note) => [note.number, note.customerName].some((v) => v.toLocaleLowerCase("hr").includes(key)));
  return (
    <section>
      <div className="flex items-center justify-between gap-3 py-4">
        <h1 className="text-2xl font-bold">Otpremnice</h1>
        <button className="btn btn-ghost min-h-11" onClick={refresh}><RefreshCw size={17} /> Osvježi</button>
      </div>
      <label className="relative block">
        <Search className="absolute left-3 top-4 text-[#55565c]" size={19} />
        <input type="search" aria-label="Broj otpremnice ili kupac" placeholder="Broj otpremnice ili kupac"
          className="input mt-0 min-h-12 pl-10 text-base" autoComplete="off" value={search} onChange={(e) => setSearch(e.target.value)} />
      </label>
      {!rows.length && <p className="py-6">{key ? "Nema rezultata za upisani pojam." : "Nema nedavnih otpremnica."}</p>}
      <ul className="divide-y divide-[#dadadd]">
        {rows.map((note) => (
          <li key={note.id} className="space-y-2 py-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xl font-bold">{note.number}</h2>
              <time className="text-sm text-[#55565c]">{formatDateDdMmYyyy(new Date(note.issuedAt))}</time>
            </div>
            <p className="break-words">{note.customerName}</p>
            <div className="flex flex-wrap items-center justify-between gap-2">
              {note.signed ? (
                <span className="flex items-center gap-1 text-sm font-medium text-emerald-800"><CircleCheck size={16} /> Potpisana</span>
              ) : (
                <>
                  <span className="text-sm font-medium text-[#8c293f]">Čeka potpis</span>
                  <button className="btn btn-primary min-h-11" onClick={() => onSelect(note.id)}>
                    <Smartphone size={18} /> Predaj kupcu
                  </button>
                </>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
