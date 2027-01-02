"use client";

import { useEffect, useRef, useState } from "react";
import { Mail, MailCheck } from "lucide-react";
import { useRouter } from "next/navigation";

type Kind = "primka" | "register" | "delivery-note";
export type MailDocument = { kind: Kind; documentId: string; label: string };
type Status = {
  kind: Kind;
  documentId: string | null;
  status: "PENDING" | "SENT" | "FAILED";
  recipients: string[];
  at: string;
  error: string | null;
  retryJobId: string | null;
};

const labels = {
  PENDING: "Slanje je u tijeku",
  SENT: "Poslužitelj je prihvatio poruku",
  FAILED: "Slanje nije uspjelo",
  UNSENT: "Nije poslano",
  UNKNOWN: "Status slanja nije dostupan",
  LOADING: "Provjeravam status slanja…",
};

function mailUrl(workOrderId: string) {
  return `/api/work-orders/${workOrderId}/document-mail`;
}

export function useDocumentMail(workOrderId: string, active: boolean) {
  const [records, setRecords] = useState<Status[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    let timer: number | undefined;
    async function refresh() {
      try {
        const res = await fetch(mailUrl(workOrderId), { signal: controller.signal, cache: "no-store" });
        if (!res.ok) throw new Error();
        const { documents }: { documents: Status[] } = await res.json();
        if (controller.signal.aborted || !Array.isArray(documents)) return;
        setRecords(documents);
        setFailed(false);
        if (documents.some((doc) => doc.status === "PENDING")) {
          timer = window.setTimeout(refresh, 5000);
        }
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      }
    }
    void refresh();
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [active, revision, workOrderId]);

  return {
    refresh() {
      setRecords(null);
      setFailed(false);
      setRevision((value) => value + 1);
    },
    forDocument({ kind, documentId }: MailDocument) {
      const record = records?.find((row) => row.kind === kind && row.documentId === documentId);
      const state = failed ? "UNKNOWN" : !records ? "LOADING" : record?.status ?? "UNSENT";
      return { record, state, label: labels[state] };
    },
  };
}

type MailState = ReturnType<typeof useDocumentMail>;

export function DocumentMailButton({ doc, mail, disabled, onOpen }: {
  doc: MailDocument;
  mail: MailState;
  disabled?: string;
  onOpen: (doc: MailDocument) => void;
}) {
  const { state, label } = mail.forDocument(doc);
  const color = state === "FAILED" ? "text-red-700" : state === "SENT" ? "text-emerald-700"
    : state === "PENDING" ? "text-amber-700" : "text-[#55565c]";
  const Icon = state === "SENT" ? MailCheck : Mail;
  return (
    <button type="button" title={disabled ?? label} aria-label={`E-pošta: ${doc.label} — ${disabled ?? label}`}
      disabled={!!disabled} onClick={() => onOpen(doc)} aria-haspopup="dialog"
      className={`inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#dadadd] hover:bg-[#f6f6f5] disabled:opacity-40 ${color}`}>
      <Icon size={17} strokeWidth={1.8} aria-hidden />
    </button>
  );
}

type Props = {
  workOrderId: string;
  orderNumber: string;
  customerName: string;
  customerEmail: string | null;
  disabled?: string;
  doc: MailDocument;
  mail: MailState;
  onClose: () => void;
};

export function DocumentMailDialog({
  workOrderId, orderNumber, customerName, customerEmail, disabled, doc, mail, onClose,
}: Props) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const { state, label, record } = mail.forDocument(doc);
  const [email, setEmail] = useState(customerEmail ?? "");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [needsHistoricalConfirm, setNeedsHistoricalConfirm] = useState(false);
  const [historicalConfirmed, setHistoricalConfirmed] = useState(false);
  const retryJobId = state === "FAILED" && record?.retryJobId;
  const canSend = !disabled && !sending && !["PENDING", "LOADING", "UNKNOWN"].includes(state);

  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);

  async function send() {
    if (!canSend) return;
    if (!retryJobId && !email.trim()) {
      setError("Unesite barem jednu adresu e-pošte.");
      return;
    }
    if (needsHistoricalConfirm && !historicalConfirmed) {
      setError("Potvrdite prikazane adrese prije naknadnog slanja.");
      return;
    }
    setSending(true);
    setError("");
    try {
      const idKey = { primka: "primkaIssueId", register: "registerIssueId", "delivery-note": "deliveryNoteId" }[doc.kind];
      const res = await fetch(retryJobId ? mailUrl(workOrderId) : "/api/gmail/send-work-order-pdf", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(retryJobId ? { retryJobId, confirmHistorical: needsHistoricalConfirm } : {
          workOrderId, kind: doc.kind, toEmail: email.trim(), [idKey]: doc.documentId,
          confirmHistorical: needsHistoricalConfirm && historicalConfirmed,
        }),
      });
      const result = await res.json();
      if (!res.ok || result.error) {
        if (typeof result.error === "string" && result.error.includes("potvrdu")) {
          setNeedsHistoricalConfirm(true);
        }
        setError(result.error || "Slanje nije uspjelo.");
      } else {
        router.refresh();
        onClose();
      }
    } catch {
      setError("Nema potvrde o slanju. Provjerite status prije ponovnog slanja.");
    } finally {
      setSending(false);
      mail.refresh();
    }
  }

  return (
    <dialog ref={dialog} aria-labelledby="mail-title"
      className="m-auto w-[min(28rem,92vw)] rounded-lg bg-white p-5 text-sm text-[#1d1d1f] [overflow-wrap:anywhere] backdrop:bg-black/50"
      onCancel={(event) => { event.preventDefault(); if (!sending) onClose(); }}>
      <h3 id="mail-title" className="text-lg font-bold">E-pošta — {doc.label}</h3>
      <p className="my-2 text-[#55565c]">Nalog {orderNumber} · {customerName}</p>
      <div role="status" className="space-y-1 border-y border-[#dadadd] py-3">
        <strong>{label}</strong>
        {record && (
          <>
            <p>Primatelji: {record.recipients.join(", ") || "—"}</p>
            <p>Vrijeme: <time dateTime={record.at}>{new Date(record.at).toLocaleString("hr-HR", {
              timeZone: "Europe/Zagreb",
            })} (Zagreb)</time></p>
            {record.error && <p className="text-red-800">{record.error}</p>}
          </>
        )}
        {state === "UNKNOWN" && <button className="btn btn-outline block" onClick={mail.refresh}>Provjeri ponovno</button>}
      </div>
      {disabled ? <p className="mt-3">{disabled}</p> : retryJobId ? (
        <p className="mt-3">Pri ponovnom slanju koristit će se trenutačne adrese s naloga.</p>
      ) : canSend || sending ? (
        <label className="mt-3 block">
          Adresa e-pošte
          <input type="text" inputMode="email" value={email} disabled={sending} className="input"
            onChange={(event) => setEmail(event.target.value)} placeholder="email@primjer.hr" />
          <span className="help">Više adresa odvojite zarezom. Dokument se šalje kao PDF prilog.</span>
        </label>
      ) : null}
      {needsHistoricalConfirm ? (
        <label className="mt-3 flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            checked={historicalConfirmed}
            onChange={(event) => setHistoricalConfirmed(event.target.checked)}
          />
          <span>Potvrđujem prikazane adrese za naknadno slanje ovog izdanja.</span>
        </label>
      ) : null}
      {error && <p role="alert" className="mt-3 text-red-800">{error}</p>}
      <div className="mt-5 flex justify-end gap-2">
        <button type="button" className="btn btn-outline" disabled={sending} onClick={onClose}>Zatvori</button>
        {!disabled && <button type="button" className="btn btn-primary disabled:opacity-50"
          disabled={!canSend || (needsHistoricalConfirm && !historicalConfirmed)} onClick={() => void send()}>
          {sending ? "Šaljem…" : needsHistoricalConfirm ? "Potvrdi slanje" : state === "SENT" || state === "FAILED" ? "Pošalji ponovno" : "Pošalji"}
        </button>}
      </div>
    </dialog>
  );
}
