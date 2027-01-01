"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useDialog } from "@/components/ui/useDialog";

type DocKind = "primka" | "register" | "delivery-note";

type PrimkaIssue = {
  id: string;
  version: number;
  issuedAtLabel: string;
  receiptDateLabel?: string;
  hasPdf: boolean;
};

type RegisterIssue = {
  id: string;
  version: number;
  issuedAtLabel: string;
  hasPdf: boolean;
};

type DeliveryNoteRow = {
  id: string;
  number: string;
  issuedAtLabel: string;
  superseded: boolean;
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
  const [mailRegisterIssueId, setMailRegisterIssueId] = useState<string | null>(null);
  const [mailDeliveryNoteId, setMailDeliveryNoteId] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [emailInput, setEmailInput] = useState(customerEmail ?? "");

  const [primkaIssues, setPrimkaIssues] = useState<PrimkaIssue[]>([]);
  const [canIssueNewPrimka, setCanIssueNewPrimka] = useState(false);
  const [primkaLoading, setPrimkaLoading] = useState(false);
  const [issuingPrimka, setIssuingPrimka] = useState(false);

  const [registerIssues, setRegisterIssues] = useState<RegisterIssue[]>([]);
  const [deliveryNotes, setDeliveryNotes] = useState<DeliveryNoteRow[]>([]);
  const [docsLoading, setDocsLoading] = useState(false);
  const [registerIssueFailed, setRegisterIssueFailed] = useState(false);
  const [canReissueDeliveryNote, setCanReissueDeliveryNote] = useState(false);
  const [hasActiveDeliveryNote, setHasActiveDeliveryNote] = useState(deliveryNoteIssued);
  const [issuingDeliveryNote, setIssuingDeliveryNote] = useState(false);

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

  const loadIssuedDocs = useCallback(async () => {
    setDocsLoading(true);
    try {
      const res = await fetch(`/api/work-orders/${workOrderId}/register/issues`);
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setRegisterIssues(data.registerIssues ?? []);
        setDeliveryNotes(data.deliveryNotes ?? []);
        setRegisterIssueFailed(!!data.registerIssueFailed);
        setCanReissueDeliveryNote(!!data.canReissueDeliveryNote);
        setHasActiveDeliveryNote(!!data.hasActiveDeliveryNote);
      }
    } finally {
      setDocsLoading(false);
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
    void loadIssuedDocs();
    return () => document.removeEventListener("mousedown", onDoc);
  }, [menuOpen, loadPrimkaStatus, loadIssuedDocs]);

  const lockedTitle = "Dokument je dostupan nakon zaključavanja naloga.";

  function primkaUrl(issueId?: string) {
    return issueId
      ? `/work-orders/${workOrderId}/primka/pdf?issue=${encodeURIComponent(issueId)}`
      : `/work-orders/${workOrderId}/primka/pdf`;
  }

  function registerUrl(issueId: string) {
    return `/work-orders/${workOrderId}/register/pdf?issue=${encodeURIComponent(issueId)}`;
  }

  function deliveryNoteUrl(noteId: string) {
    return `/work-orders/${workOrderId}/delivery-note/pdf?note=${encodeURIComponent(noteId)}`;
  }

  function openUrl(url: string) {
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
    if (id) openUrl(primkaUrl(id));
  }

  async function issueDeliveryNote(kind: "first" | "reissue") {
    if (issuingDeliveryNote) return;
    if (kind === "reissue") {
      const ok = await dialog.confirm({
        title: "Izdaj otpremnicu",
        message: "Dodijelit će se novi službeni broj. Stara otpremnica ostaje u arhivi. Nastaviti?",
        confirmLabel: "Izdaj otpremnicu",
        danger: true,
      });
      if (!ok) return;
    }
    setIssuingDeliveryNote(true);
    try {
      const path =
        kind === "reissue"
          ? `/api/work-orders/${workOrderId}/delivery-notes/reissue`
          : `/api/work-orders/${workOrderId}/delivery-notes/issue`;
      const res = await fetch(path, {
        method: "POST",
        headers: { Accept: "application/json" },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        await dialog.alert({
          title: "Izdaj otpremnicu",
          message: data.error || "Izdavanje nije uspjelo.",
          variant: res.status === 409 ? "warning" : "error",
        });
        await loadIssuedDocs();
        return;
      }
      await loadIssuedDocs();
      router.refresh();
      if (data.deliveryNoteId) {
        openUrl(deliveryNoteUrl(data.deliveryNoteId));
      }
    } finally {
      setIssuingDeliveryNote(false);
    }
  }

  function openMailModal(
    kind: DocKind,
    ids?: { primkaIssueId?: string; registerIssueId?: string; deliveryNoteId?: string },
  ) {
    setEmailInput(customerEmail ?? "");
    setError(null);
    setMailPrimkaIssueId(ids?.primkaIssueId ?? null);
    setMailRegisterIssueId(ids?.registerIssueId ?? null);
    setMailDeliveryNoteId(ids?.deliveryNoteId ?? null);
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
          ...(mailKind === "primka" && mailPrimkaIssueId ? { primkaIssueId: mailPrimkaIssueId } : {}),
          ...(mailKind === "register" && mailRegisterIssueId
            ? { registerIssueId: mailRegisterIssueId }
            : {}),
          ...(mailKind === "delivery-note" && mailDeliveryNoteId
            ? { deliveryNoteId: mailDeliveryNoteId }
            : {}),
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || `Greška ${res.status}`);
      }
      setMailKind(null);
      setMailPrimkaIssueId(null);
      setMailRegisterIssueId(null);
      setMailDeliveryNoteId(null);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Nepoznata greška");
    } finally {
      setSending(false);
    }
  }

  const primkaNewDisabled = !canIssueNewPrimka || issuingPrimka || primkaLoading;
  const primkaNewTitle = canIssueNewPrimka
    ? "Izdaj novu primku (ima novih količina / aparata)"
    : primkaIssues.length > 0
      ? "Nema novih podataka — koristi postojeću primku ispod"
      : "Nema podataka za izdavanje primke";

  const issuedNotes = deliveryNotes.filter((n) => n.hasPdf);
  const showFirstIssue = isLocked && !hasActiveDeliveryNote;
  const showReissue = isLocked && hasActiveDeliveryNote && isAdmin;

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
            className="absolute right-0 top-full z-30 mt-1 w-80 rounded-lg border border-[#dadadd] bg-white py-1.5"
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
                          onClick={() => openUrl(primkaUrl(issue.id))}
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
                          onClick={() => openMailModal("primka", { primkaIssueId: issue.id })}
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
            <div className="pb-1">
              <div className="px-3 py-1.5 text-sm font-medium text-[#1d1d1f]">Upisnik</div>
              {docsLoading ? (
                <div className="px-3 pb-0.5 text-[11px] text-[#55565c]">Učitavam…</div>
              ) : registerIssues.length > 0 ? (
                <div className="space-y-0.5 pb-0.5">
                  {registerIssues.map((issue) => {
                    const disabled = !isLocked || !issue.hasPdf;
                    return (
                      <div
                        key={issue.id}
                        className="flex items-center justify-between gap-2 px-3 py-1"
                      >
                        <span className={`min-w-0 text-sm ${disabled ? "text-[#55565c]" : "text-[#1d1d1f]"}`}>
                          Upisnik #{issue.version}
                          <span className="ml-1.5 text-[11px] tabular-nums text-[#55565c]">
                            {issue.issuedAtLabel}
                          </span>
                        </span>
                        <span className="flex shrink-0 gap-1">
                          <IconBtn
                            disabled={disabled}
                            title={disabled ? lockedTitle : "Otvori PDF upisnika"}
                            ariaLabel={`Otvori PDF upisnika ${issue.version}`}
                            onClick={() => openUrl(registerUrl(issue.id))}
                          >
                            <PdfIcon />
                          </IconBtn>
                          <IconBtn
                            disabled={disabled || !mailConnected}
                            title={
                              disabled
                                ? lockedTitle
                                : !mailConnected
                                  ? (mailDisabledTitle ?? "Mail nije konfiguriran")
                                  : "Pošalji ovaj upisnik na mail"
                            }
                            ariaLabel={`Pošalji upisnik ${issue.version}`}
                            onClick={() => openMailModal("register", { registerIssueId: issue.id })}
                          >
                            <MailIcon />
                          </IconBtn>
                        </span>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="px-3 pb-1 text-[11px] text-[#55565c]">
                  {registerIssueFailed
                    ? "Upisnik još nije spremljen. Zatvorite i ponovno otvorite izbornik."
                    : isLocked
                      ? "Upisnik se izdaje pri zaključavanju naloga."
                      : "Upisnik se izdaje zaključavanjem naloga."}
                </div>
              )}
            </div>

            <div className="my-1.5 h-[2px] bg-[#dadadd]" />
            <div className="pb-1">
              <div className="px-3 py-1.5 text-sm font-medium text-[#1d1d1f]">Otpremnica</div>
              {docsLoading ? (
                <div className="px-3 pb-0.5 text-[11px] text-[#55565c]">Učitavam…</div>
              ) : issuedNotes.length > 0 ? (
                <div className="space-y-0.5 pb-0.5">
                  {issuedNotes.map((note) => {
                    const disabled = !isLocked;
                    return (
                      <div
                        key={note.id}
                        className="flex items-center justify-between gap-2 px-3 py-1"
                      >
                        <span className={`min-w-0 text-sm ${disabled ? "text-[#55565c]" : "text-[#1d1d1f]"}`}>
                          Otpremnica {note.number}
                          <span className="ml-1.5 text-[11px] tabular-nums text-[#55565c]">
                            {note.issuedAtLabel}
                            {note.superseded ? " · zamijenjena" : ""}
                          </span>
                        </span>
                        <span className="flex shrink-0 gap-1">
                          <IconBtn
                            disabled={disabled}
                            title={disabled ? lockedTitle : "Otvori PDF otpremnice"}
                            ariaLabel={`Otvori PDF otpremnice ${note.number}`}
                            onClick={() => openUrl(deliveryNoteUrl(note.id))}
                          >
                            <PdfIcon />
                          </IconBtn>
                          <IconBtn
                            disabled={disabled || !mailConnected}
                            title={
                              disabled
                                ? lockedTitle
                                : !mailConnected
                                  ? (mailDisabledTitle ?? "Mail nije konfiguriran")
                                  : "Pošalji ovu otpremnicu na mail"
                            }
                            ariaLabel={`Pošalji otpremnicu ${note.number}`}
                            onClick={() => openMailModal("delivery-note", { deliveryNoteId: note.id })}
                          >
                            <MailIcon />
                          </IconBtn>
                        </span>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="px-3 pb-1 text-[11px] text-[#55565c]">
                  {isLocked
                    ? "Otpremnica još nije izdana."
                    : "Otpremnica je dostupna nakon zaključavanja naloga."}
                </div>
              )}

              {showFirstIssue ? (
                <div className="px-3 pt-1 pb-1.5">
                  <button
                    type="button"
                    className="btn btn-primary w-full text-sm"
                    disabled={issuingDeliveryNote}
                    onClick={() => void issueDeliveryNote("first")}
                  >
                    {issuingDeliveryNote ? "Izdajem…" : "Izdaj otpremnicu"}
                  </button>
                </div>
              ) : null}

              {showReissue ? (
                <div className="px-3 pt-1 pb-1.5">
                  <button
                    type="button"
                    className="btn btn-outline w-full text-sm text-amber-800 border-amber-300"
                    disabled={issuingDeliveryNote || !canReissueDeliveryNote}
                    title={
                      canReissueDeliveryNote
                        ? "Izdaj otpremnicu s novim službenim brojem"
                        : "Otpremnica za trenutne podatke je već izdana."
                    }
                    onClick={() => void issueDeliveryNote("reissue")}
                  >
                    {issuingDeliveryNote ? "Izdajem…" : "Izdaj otpremnicu"}
                  </button>
                  {!canReissueDeliveryNote ? (
                    <p className="mt-1 text-[11px] text-[#55565c]">
                      Otpremnica za trenutne podatke je već izdana.
                    </p>
                  ) : null}
                </div>
              ) : null}
            </div>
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
                  setMailRegisterIssueId(null);
                  setMailDeliveryNoteId(null);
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
