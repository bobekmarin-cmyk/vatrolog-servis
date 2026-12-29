"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import PendingSubmitForm from "@/components/PendingSubmitForm";
import ConfirmForm from "@/components/ConfirmForm";
import { useDialog } from "@/components/ui/useDialog";

type DocKind = "primka" | "register" | "delivery-note";

type PrimkaIssue = {
  id: string;
  version: number;
  issuedAtLabel: string;
  receiptDateLabel?: string;
  hasPdf: boolean;
};

type Props = {
  workOrderId: string;
  orderNumber: string;
  customerName: string;
  customerEmail: string | null;
  mailConnected: boolean;
  mailDisabledTitle?: string;
  isLocked: boolean;
  isAdmin: boolean;
  deliveryNoteIssued: boolean;
};

const DOC_LABELS: Record<DocKind, string> = {
  primka: "Primka",
  register: "Upisnik",
  "delivery-note": "Otpremnica",
};

function PdfIcon() {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <polyline points="14 2 14 8 20 8" />
    </svg>
  );
}

function PrintIcon() {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M6 9V2h12v7" />
      <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
      <path d="M6 14h12v8H6z" />
    </svg>
  );
}

function MailIcon() {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z" />
      <polyline points="22,6 12,13 2,6" />
    </svg>
  );
}

function InfoHover({ text }: { text: string }) {
  return (
    <span
      className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-[#dadadd] text-[10px] font-semibold leading-none text-[#55565c]"
      title={text}
      aria-label={text}
    >
      i
    </span>
  );
}

function IconBtn({
  disabled,
  title,
  ariaLabel,
  onClick,
  children,
}: {
  disabled?: boolean;
  title: string;
  ariaLabel: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[#dadadd] text-[#55565c] hover:bg-[#f6f6f5] disabled:cursor-not-allowed disabled:opacity-40"
      onClick={onClick}
      disabled={disabled}
      title={title}
      aria-label={ariaLabel}
    >
      {children}
    </button>
  );
}

export default function WorkOrderDocumentsMenu({
  workOrderId,
  orderNumber,
  customerName,
  customerEmail,
  mailConnected,
  mailDisabledTitle,
  isLocked,
  isAdmin,
  deliveryNoteIssued,
}: Props) {
  const router = useRouter();
  const dialog = useDialog();
  const wrapRef = useRef<HTMLDivElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);

  const [mailKind, setMailKind] = useState<DocKind | null>(null);
  const [mailPrimkaIssueId, setMailPrimkaIssueId] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [emailInput, setEmailInput] = useState(customerEmail ?? "");

  const [primkaIssues, setPrimkaIssues] = useState<PrimkaIssue[]>([]);
  const [canIssueNewPrimka, setCanIssueNewPrimka] = useState(false);
  const [primkaLoading, setPrimkaLoading] = useState(false);
  const [issuingPrimka, setIssuingPrimka] = useState(false);

  const loadPrimkaStatus = useCallback(async () => {
    setPrimkaLoading(true);
    try {
      const res = await fetch(`/api/work-orders/${workOrderId}/primka/issues`);
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setPrimkaIssues(data.issues ?? []);
        setCanIssueNewPrimka(!!data.canIssueNew);
      }
    } finally {
      setPrimkaLoading(false);
    }
  }, [workOrderId]);

  useEffect(() => {
    if (!menuOpen) return;
    function onDoc(e: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", onDoc);
    void loadPrimkaStatus();
    return () => document.removeEventListener("mousedown", onDoc);
  }, [menuOpen, loadPrimkaStatus]);

  const dnAvailable = isLocked && deliveryNoteIssued;
  const dnInfoText = !isLocked
    ? "Otpremnica je dostupna nakon zaključavanja naloga."
    : !deliveryNoteIssued
      ? "Prvo izdajte otpremnicu (gumb ispod)."
      : "Otpremnica je izdana — možete otvoriti PDF ili poslati mail.";
  const dnDisabledTitle = !isLocked
    ? "Zaključaj radni nalog prije izdavanja otpremnice."
    : "Prvo izdajte otpremnicu (opcija ispod).";

  const docUrl: Record<DocKind, string> = {
    primka: `/work-orders/${workOrderId}/primka/pdf`,
    register: `/work-orders/${workOrderId}/register/pdf`,
    "delivery-note": `/work-orders/${workOrderId}/delivery-note/pdf`,
  };

  function primkaUrl(issueId?: string) {
    return issueId
      ? `${docUrl.primka}?issue=${encodeURIComponent(issueId)}`
      : docUrl.primka;
  }

  function openPdf(kind: DocKind, issueId?: string) {
    const url = kind === "primka" ? primkaUrl(issueId) : docUrl[kind];
    window.open(url, "_blank", "noopener,noreferrer");
    setMenuOpen(false);
  }

  function printPdf(issueId?: string) {
    const url = primkaUrl(issueId);
    const win = window.open(url, "_blank", "noopener,noreferrer");
    if (win) {
      const tryPrint = () => {
        try {
          win.print();
        } catch {
          /* PDF preglednik može odbiti automatski ispis */
        }
      };
      win.addEventListener("load", tryPrint);
      window.setTimeout(tryPrint, 700);
    }
    setMenuOpen(false);
  }

  /** Izdaj novu primku i vrati issueId (ili null). */
  async function issueNewPrimka(): Promise<string | null> {
    if (!canIssueNewPrimka || issuingPrimka) return null;
    setIssuingPrimka(true);
    try {
      const res = await fetch(`/api/work-orders/${workOrderId}/primka/issues`, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        await dialog.alert({
          title: "Nova primka",
          message: data.error || "Izdavanje nije uspjelo.",
          variant: res.status === 409 ? "warning" : "error",
        });
        await loadPrimkaStatus();
        return data.latestIssueId ?? null;
      }
      await loadPrimkaStatus();
      router.refresh();
      return data.issueId as string;
    } finally {
      setIssuingPrimka(false);
    }
  }

  async function onNewPrimkaPdf() {
    const id = await issueNewPrimka();
    if (id) openPdf("primka", id);
  }

  function openMailModal(kind: DocKind, primkaIssueId?: string) {
    setEmailInput(customerEmail ?? "");
    setError(null);
    setMailPrimkaIssueId(primkaIssueId ?? null);
    setMailKind(kind);
    setMenuOpen(false);
  }

  async function handleSend() {
    if (!mailKind) return;
    const trimmed = emailInput.trim();
    if (!trimmed) {
      setError("Unesite barem jednu email adresu");
      return;
    }
    setSending(true);
    setError(null);
    try {
      const res = await fetch("/api/gmail/send-work-order-pdf", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workOrderId,
          kind: mailKind,
          toEmail: trimmed,
          ...(mailKind === "primka" && mailPrimkaIssueId
            ? { primkaIssueId: mailPrimkaIssueId }
            : {}),
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || `Greška ${res.status}`);
      }
      setMailKind(null);
      setMailPrimkaIssueId(null);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Nepoznata greška");
    } finally {
      setSending(false);
    }
  }

  function DocRow({
    kind,
    disabled,
    disabledTitle,
    infoText,
    onPdf,
    onMail,
  }: {
    kind: DocKind;
    disabled?: boolean;
    disabledTitle?: string;
    infoText?: string;
    onPdf?: () => void;
    onMail?: () => void;
  }) {
    const mailDisabled = disabled || !mailConnected;
    return (
      <div className="flex items-center justify-between gap-2 px-3 py-1.5">
        <span className={`flex items-center gap-1.5 text-sm ${disabled ? "text-[#55565c]" : "text-[#1d1d1f]"}`}>
          {DOC_LABELS[kind]}
          {infoText ? <InfoHover text={infoText} /> : null}
        </span>
        <span className="flex gap-1">
          <IconBtn
            disabled={disabled}
            title={disabled ? (disabledTitle ?? "") : `Otvori ${DOC_LABELS[kind].toLowerCase()} PDF`}
            ariaLabel={`Otvori ${DOC_LABELS[kind]} PDF`}
            onClick={onPdf ?? (() => openPdf(kind))}
          >
            <PdfIcon />
          </IconBtn>
          <IconBtn
            disabled={mailDisabled}
            title={
              disabled
                ? (disabledTitle ?? "")
                : !mailConnected
                  ? (mailDisabledTitle ?? "Mail nije konfiguriran (Postavke → Postavke maila)")
                  : `Pošalji ${DOC_LABELS[kind].toLowerCase()} na mail`
            }
            ariaLabel={`Pošalji ${DOC_LABELS[kind]} na mail`}
            onClick={onMail ?? (() => openMailModal(kind))}
          >
            <MailIcon />
          </IconBtn>
        </span>
      </div>
    );
  }

  const primkaNewDisabled = !canIssueNewPrimka || issuingPrimka || primkaLoading;
  const primkaNewTitle = canIssueNewPrimka
    ? "Izdaj novu primku (ima novih količina / aparata)"
    : primkaIssues.length > 0
      ? "Nema novih podataka — koristi postojeću primku ispod"
      : "Nema podataka za izdavanje primke";

  return (
    <>
      <div ref={wrapRef} className="relative inline-flex">
        <button
          type="button"
          className="btn btn-outline px-4"
          onClick={() => setMenuOpen((v) => !v)}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
        >
          Dokumenti
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="ml-1.5">
            <path d="M6 9l6 6 6-6" />
          </svg>
        </button>

        {menuOpen && (
          <div
            role="menu"
            className="absolute right-0 top-full z-30 mt-1 w-72 rounded-lg border border-[#dadadd] bg-white py-1.5"
          >
            <div className="pb-1">
              <div className="px-3 py-1.5 text-sm font-medium text-[#1d1d1f]">Primke</div>

              {primkaLoading ? (
                <div className="px-3 pb-0.5 text-[11px] text-[#55565c]">Učitavam…</div>
              ) : primkaIssues.length > 0 ? (
                <div className="space-y-0.5 pb-0.5">
                  {primkaIssues.map((issue) => (
                    <div
                      key={issue.id}
                      className="flex items-center justify-between gap-2 px-3 py-1"
                    >
                      <span className="min-w-0 text-sm text-[#1d1d1f]">
                        Primka #{issue.version}
                        <span className="ml-1.5 text-[11px] tabular-nums text-[#55565c]">
                          {issue.receiptDateLabel ?? issue.issuedAtLabel}
                        </span>
                      </span>
                      <span className="flex shrink-0 gap-1">
                        <IconBtn
                          title="Otvori PDF primke"
                          ariaLabel={`Otvori PDF primke ${issue.version}`}
                          onClick={() => openPdf("primka", issue.id)}
                        >
                          <PdfIcon />
                        </IconBtn>
                        <IconBtn
                          title="Ispiši primku"
                          ariaLabel={`Ispiši primku ${issue.version}`}
                          onClick={() => printPdf(issue.id)}
                        >
                          <PrintIcon />
                        </IconBtn>
                        <IconBtn
                          disabled={!mailConnected}
                          title={
                            mailConnected
                              ? "Pošalji ovu primku na mail"
                              : (mailDisabledTitle ?? "Mail nije konfiguriran")
                          }
                          ariaLabel={`Pošalji primku ${issue.version}`}
                          onClick={() => openMailModal("primka", issue.id)}
                        >
                          <MailIcon />
                        </IconBtn>
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="px-3 pb-1 text-[11px] text-[#55565c]">Primka još nije kreirana.</div>
              )}

              {canIssueNewPrimka && primkaIssues.length > 0 ? (
                <div className="px-3 pb-1">
                  <button
                    type="button"
                    className="btn btn-outline w-full text-xs"
                    disabled={primkaNewDisabled}
                    title={primkaNewTitle}
                    onClick={onNewPrimkaPdf}
                  >
                    {issuingPrimka ? "Izdajem…" : "Izdaj novu primku"}
                  </button>
                </div>
              ) : null}
            </div>

            <div className="my-1.5 h-[2px] bg-[#dadadd]" />
            <DocRow kind="register" />
            <div className="my-1.5 h-[2px] bg-[#dadadd]" />
            <DocRow
              kind="delivery-note"
              disabled={!dnAvailable}
              disabledTitle={dnDisabledTitle}
              infoText={dnInfoText}
            />

            {isLocked && !deliveryNoteIssued ? (
              <div className="px-3 pt-1 pb-1.5">
                <PendingSubmitForm
                  action={`/api/work-orders/${workOrderId}/delivery-notes/issue`}
                  method="post"
                  pendingTitle="Izdajem otpremnicu..."
                  pendingMessage="Molimo pričekajte, generira se PDF i broj otpremnice."
                >
                  <button type="submit" className="btn btn-primary w-full text-sm">
                    Izdaj otpremnicu
                  </button>
                </PendingSubmitForm>
              </div>
            ) : null}

            {isLocked && deliveryNoteIssued && isAdmin ? (
              <div className="px-3 pt-1 pb-1.5">
                <ConfirmForm
                  action={`/api/work-orders/${workOrderId}/delivery-notes/reissue`}
                  method="post"
                  confirmTitle="Nova otpremnica (zamjena)"
                  confirmMessage="Dodijelit će se novi službeni broj. Stara otpremnica ostaje u arhivi. Nastaviti?"
                  confirmLabel="Izdaj novu"
                  danger
                >
                  <button type="submit" className="btn btn-outline w-full text-sm text-amber-800 border-amber-300">
                    Nova otpremnica
                  </button>
                </ConfirmForm>
              </div>
            ) : null}
          </div>
        )}
      </div>

      {mailKind ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-md bg-white p-5">
            <h3 className="text-lg font-bold">Slanje — {DOC_LABELS[mailKind]}</h3>
            <div className="mt-3 space-y-2 text-sm">
              <div>
                <span className="text-[#55565c]">Nalog:</span>{" "}
                <span className="font-medium">{orderNumber}</span>
              </div>
              <div>
                <span className="text-[#55565c]">Kupac:</span>{" "}
                <span className="font-medium">{customerName}</span>
              </div>
              <div>
                <label className="text-[#55565c]">Email:</label>
                <input
                  type="text"
                  className="mt-1 w-full rounded-md border border-[#dadadd] px-3 py-1.5 text-sm focus:border-[#b41238] focus:outline-none focus:ring-2 focus:ring-[#fff2f4]"
                  value={emailInput}
                  onChange={(e) => setEmailInput(e.target.value)}
                  placeholder="email@primjer.hr, drugi@primjer.hr"
                />
                <p className="mt-1 text-[11px] text-[#55565c]">Više adresa odvojite zarezom</p>
              </div>
            </div>

            <p className="mt-3 text-sm text-[#55565c]">
              {DOC_LABELS[mailKind]} će biti poslan kao PDF prilog na navedene adrese.
            </p>

            {error && (
              <div className="mt-3 rounded border border-red-300 bg-red-50 p-2 text-sm text-red-800">
                {error}
              </div>
            )}

            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                className="btn btn-outline px-4"
                onClick={() => {
                  setMailKind(null);
                  setMailPrimkaIssueId(null);
                }}
                disabled={sending}
              >
                Odustani
              </button>
              <button type="button" className="btn btn-primary px-4" onClick={handleSend} disabled={sending}>
                {sending ? "Šaljem…" : "Pošalji"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
