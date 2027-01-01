"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { FileText } from "lucide-react";
import { useDialog } from "@/components/ui/useDialog";
import { formatDateDdMmYyyy } from "@/lib/dateFormat";
import DeliverySignaturePanel from "./DeliverySignaturePanel";
import ExistingDeliverySignatureButton from "./ExistingDeliverySignatureButton";
import { deliveryPdfUrl, issueWorkshopDelivery, WorkshopIssueError } from "./issueWorkshopDelivery";
import { DocumentMailButton, DocumentMailDialog, useDocumentMail, type MailDocument } from "./WorkOrderDocumentMail";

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
  signedAt: string | null;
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
  role: "ADMIN" | "WORKSHOP";
};

function PdfIcon() {
  return <FileText size={15} strokeWidth={1.75} aria-hidden />;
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
      className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#dadadd] text-[#55565c] hover:bg-[#f6f6f5] disabled:cursor-not-allowed disabled:opacity-40"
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
  role,
}: Props) {
  const router = useRouter();
  const dialog = useDialog();
  const wrapRef = useRef<HTMLDivElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [docsRevision, setDocsRevision] = useState(0);

  const [mailDoc, setMailDoc] = useState<MailDocument | null>(null);
  const mail = useDocumentMail(workOrderId, menuOpen || !!mailDoc);

  const [primkaIssues, setPrimkaIssues] = useState<PrimkaIssue[]>([]);
  const [canIssueNewPrimka, setCanIssueNewPrimka] = useState(false);
  const [primkaLoading, setPrimkaLoading] = useState(false);
  const [issuingPrimka, setIssuingPrimka] = useState(false);

  const [registerIssues, setRegisterIssues] = useState<RegisterIssue[]>([]);
  const [deliveryNotes, setDeliveryNotes] = useState<DeliveryNoteRow[]>([]);
  const [signableId, setSignableId] = useState<string | null>(null);
  const [docsLoading, setDocsLoading] = useState(false);
  const [registerIssueFailed, setRegisterIssueFailed] = useState(false);
  const [issueKind, setIssueKind] = useState<"first" | "reissue" | null>(null);
  const [signing, setSigning] = useState<"first" | "reissue" | null>(null);
  const [docsError, setDocsError] = useState(false);
  const [issuingDeliveryNote, setIssuingDeliveryNote] = useState(false);

  const loadPrimkaStatus = useCallback(async (signal?: AbortSignal) => {
    setPrimkaLoading(true);
    try {
      const res = await fetch(`/api/work-orders/${workOrderId}/primka/issues`, { signal });
      const data = await res.json().catch(() => ({}));
      if (res.ok && !signal?.aborted) {
        setPrimkaIssues(data.issues ?? []);
        setCanIssueNewPrimka(!!data.canIssueNew);
      }
    } catch {
      if (!signal?.aborted) setCanIssueNewPrimka(false);
    } finally {
      if (!signal?.aborted) setPrimkaLoading(false);
    }
  }, [workOrderId]);

  const loadIssuedDocs = useCallback(async (signal: AbortSignal) => {
    setDocsLoading(true);
    setDocsError(false);
    setIssueKind(null);
    setSignableId(null);
    try {
      const base = `/api/work-orders/${workOrderId}`;
      const res = await fetch(`${base}/register/issues`, { signal, cache: "no-store" });
      if (!res.ok) throw new Error();
      const data = await res.json();
      if (signal.aborted) return;
      setRegisterIssues(data.registerIssues ?? []);
      setDeliveryNotes(data.deliveryNotes ?? []);
      setRegisterIssueFailed(!!data.registerIssueFailed);
      if (!isLocked || !data.locked) return;
      const status = await fetch(`${base}/delivery-notes/status`, { signal, cache: "no-store" });
      if (!status.ok) throw new Error();
      const { active, canIssue, canReissue, canSign } = await status.json();
      if (signal.aborted) return;
      if (!active && !data.hasActiveDeliveryNote && canIssue) setIssueKind("first");
      if (active && data.hasActiveDeliveryNote && active.signedAt === null && canSign === true &&
          (role === "ADMIN" || role === "WORKSHOP")) {
        setSignableId(active.id);
      }
      if (active && data.hasActiveDeliveryNote && role === "ADMIN" && canReissue && data.canReissueDeliveryNote) {
        setIssueKind("reissue");
      }
    } catch {
      if (!signal.aborted) setDocsError(true);
    } finally {
      if (!signal.aborted) setDocsLoading(false);
    }
  }, [workOrderId, isLocked, role]);

  useEffect(() => {
    if (!menuOpen) return;
    function onDoc(e: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    const controller = new AbortController();
    document.addEventListener("mousedown", onDoc);
    void loadPrimkaStatus(controller.signal);
    void loadIssuedDocs(controller.signal);
    return () => {
      controller.abort();
      document.removeEventListener("mousedown", onDoc);
    };
  }, [menuOpen, docsRevision, loadPrimkaStatus, loadIssuedDocs]);

  function showDocuments() {
    setDocsLoading(true);
    setDocsRevision((value) => value + 1);
    mail.refresh();
    setMenuOpen(true);
  }

  const lockedTitle = "Dokument je dostupan nakon zaključavanja naloga.";

  function primkaUrl(issueId?: string) {
    return issueId
      ? `/work-orders/${workOrderId}/primka/pdf?issue=${encodeURIComponent(issueId)}`
      : `/work-orders/${workOrderId}/primka/pdf`;
  }

  function registerUrl(issueId: string) {
    return `/work-orders/${workOrderId}/register/pdf?issue=${encodeURIComponent(issueId)}`;
  }

  function openUrl(url: string) {
    window.open(url, "_blank", "noopener,noreferrer");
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

  async function issueDeliveryNote(withSignature: boolean) {
    if (issuingDeliveryNote || !issueKind || !isLocked || docsLoading) return;
    setMenuOpen(false);
    setIssuingDeliveryNote(true);
    try {
      if (issueKind === "reissue") {
        const ok = await dialog.confirm({
          title: "Zamijeni otpremnicu",
          message: "Dodijelit će se novi službeni broj. Stara otpremnica ostaje u arhivi. Nastaviti?",
          confirmLabel: withSignature ? "Nastavi na potpis" : "Izdaj otpremnicu bez potpisa",
          danger: true,
        });
        if (!ok) return;
      }
      if (withSignature) {
        setSigning(issueKind);
        return;
      }
      await issueWorkshopDelivery(workOrderId, issueKind);
      showDocuments();
      router.refresh();
    } catch (error) {
      await dialog.alert({
        title: "Izdaj otpremnicu",
        message: error instanceof Error ? error.message : "Izdavanje nije uspjelo.",
        variant: error instanceof WorkshopIssueError && error.status === 409 ? "warning" : "error",
      });
      router.refresh();
    } finally {
      setIssuingDeliveryNote(false);
    }
  }

  function openMailModal(doc: MailDocument) {
    setMailDoc(doc);
    setMenuOpen(false);
    mail.refresh();
  }

  const primkaNewDisabled = !canIssueNewPrimka || issuingPrimka || primkaLoading;
  const primkaNewTitle = canIssueNewPrimka
    ? "Izdaj novu primku (ima novih količina / aparata)"
    : primkaIssues.length > 0
      ? "Nema novih podataka — koristi postojeću primku ispod"
      : "Nema podataka za izdavanje primke";

  const issuedNotes = deliveryNotes.filter((n) => n.hasPdf);

  return (
    <>
      <div ref={wrapRef} className="relative inline-flex">
        <button
          type="button"
          className="btn btn-outline px-4"
          disabled={issuingDeliveryNote}
          onClick={() => menuOpen ? setMenuOpen(false) : showDocuments()}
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
            className="absolute right-0 top-full z-30 mt-1 max-h-[70dvh] w-80 overflow-y-auto rounded-lg border border-[#dadadd] bg-white py-1.5 max-sm:fixed max-sm:inset-x-3 max-sm:top-16 max-sm:w-auto"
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
                        <DocumentMailButton mail={mail} onOpen={openMailModal}
                          doc={{ kind: "primka", documentId: issue.id, label: `Primka #${issue.version}` }} />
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
                          <DocumentMailButton mail={mail} onOpen={openMailModal} disabled={disabled ? lockedTitle : undefined}
                            doc={{ kind: "register", documentId: issue.id, label: `Upisnik #${issue.version}` }} />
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
                        <div className={`min-w-0 text-sm ${disabled ? "text-[#55565c]" : "text-[#1d1d1f]"}`}>
                          Otpremnica {note.number}
                          <span className="block text-xs tabular-nums text-[#55565c]">
                            <span>Izdana {note.issuedAtLabel}</span>
                            {note.superseded ? " · zamijenjena" : ""}
                            {note.signedAt ? (
                              <time className="block text-emerald-700" dateTime={note.signedAt}>
                                Potpisana {formatDateDdMmYyyy(new Date(note.signedAt))}
                              </time>
                            ) : " · bez potpisa"}
                          </span>
                          {!disabled && !note.superseded && note.signedAt === null && note.id === signableId && (
                            <div className="mt-1">
                              <ExistingDeliverySignatureButton workOrderId={workOrderId} deliveryNoteId={note.id}
                                onRefresh={showDocuments} />
                            </div>
                          )}
                        </div>
                        <span className="flex shrink-0 gap-1">
                          <IconBtn
                            disabled={disabled}
                            title={disabled ? lockedTitle : "Otvori PDF otpremnice"}
                            ariaLabel={`Otvori PDF otpremnice ${note.number}`}
                            onClick={() => openUrl(deliveryPdfUrl(workOrderId, note.id))}
                          >
                            <PdfIcon />
                          </IconBtn>
                          <DocumentMailButton mail={mail} onOpen={openMailModal} disabled={disabled ? lockedTitle : undefined}
                            doc={{ kind: "delivery-note", documentId: note.id, label: `Otpremnica ${note.number}` }} />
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

              {docsError ? (
                <p role="alert" className="px-3 text-xs text-red-800">Nije moguće provjeriti dokumente. Ponovno otvorite izbornik.</p>
              ) : null}
              {isLocked && !docsLoading && issueKind ? (
                <div className="space-y-1.5 px-3 pt-1 pb-1.5">
                  {issueKind === "reissue" && <p className="text-xs text-amber-800">Novo izdanje zamijenit će postojeću otpremnicu.</p>}
                  <button
                    type="button"
                    className="btn btn-primary w-full text-sm"
                    disabled={issuingDeliveryNote}
                    onClick={() => void issueDeliveryNote(true)}
                  >
                    Izdaj otpremnicu s potpisom
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline w-full text-sm"
                    disabled={issuingDeliveryNote}
                    onClick={() => void issueDeliveryNote(false)}
                  >
                    Izdaj otpremnicu bez potpisa
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        )}
      </div>

      {mailDoc && (
        <DocumentMailDialog mail={mail} doc={mailDoc} onClose={() => setMailDoc(null)}
          workOrderId={workOrderId} orderNumber={orderNumber} customerName={customerName} customerEmail={customerEmail}
          disabled={mailConnected ? undefined : mailDisabledTitle ?? "E-pošta nije konfigurirana."} />
      )}
      {signing && (
        <DeliverySignaturePanel workOrderId={workOrderId} kind={signing}
          onCancel={() => setSigning(null)} onIssued={() => {
            setSigning(null);
            showDocuments();
          }} />
      )}
    </>
  );
}
