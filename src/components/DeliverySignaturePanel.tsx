"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { type DeliverySignatureInput } from "@/lib/deliverySignatureContract";
import DeliverySignatureCanvas from "./DeliverySignatureCanvas";
import { deliverySignUrl, issueWorkshopDelivery, signWorkshopDelivery, WorkshopIssueError } from "./issueWorkshopDelivery";
import styles from "./DeliverySignaturePanel.module.css";

// The browser worker URL belongs to the client bundle, not the Node PDF.js runtime.
const DeliveryPdfPreview = dynamic(() => import("./DeliveryPdfPreview"), {
  ssr: false,
  loading: () => <p className="p-5 text-center" role="status">Učitavam otpremnicu…</p>,
});

type Props = {
  source: "mobile";
  pdfUrl: string;
  onSubmit: (payload: DeliverySignatureInput) => Promise<void>;
  onCancel: () => void;
} | {
  source: "existing";
  workOrderId: string;
  deliveryNoteId: string;
  onSigned: () => void;
  onCancel: () => void;
} | {
  source?: "workshop";
  workOrderId: string;
  kind: "first" | "reissue";
  onIssued: (id: string) => void;
  onCancel: () => void;
};

export default function DeliverySignaturePanel(props: Props) {
  const [attempt, setAttempt] = useState(0);
  const url = props.source === "mobile"
    ? props.pdfUrl
    : props.source === "existing"
      ? deliverySignUrl(props.workOrderId, props.deliveryNoteId)
      : `/api/work-orders/${props.workOrderId}/delivery-notes/preview?kind=${props.kind}`;
  // A different document or a reloaded preview must never inherit a signature.
  return <SigningSession key={`${url}:${attempt}`} props={props} url={url} retry={() => setAttempt(attempt + 1)} />;
}

function SigningSession({ props, url, retry }: { props: Props; url: string; retry: () => void }) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const submitting = useRef(false);
  const [version, setVersion] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [valid, setValid] = useState(false);
  const [saving, setSaving] = useState(false);
  const [issuingUnsigned, setIssuingUnsigned] = useState(false);
  const [error, setError] = useState("");
  const [stale, setStale] = useState(false);
  const locked = !version || saving || issuingUnsigned || stale;
  const canIssueUnsigned = props.source !== "mobile" && props.source !== "existing";

  useEffect(() => {
    const dialog = dialogRef.current!;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dialog.showModal();
    return () => {
      dialog.close();
      document.body.style.overflow = overflow;
    };
  }, []);

  async function save() {
    if (submitting.current || locked || !version || !valid || !canvasRef.current) return;
    submitting.current = true;
    setSaving(true);
    setError("");
    try {
      const signature: DeliverySignatureInput = {
        version,
        accepted: true,
        signatureDataUrl: canvasRef.current.toDataURL("image/png"),
        ...(name.trim() && { signerName: name.trim() }),
      };
      if (props.source === "mobile") {
        await props.onSubmit(signature);
      } else if (props.source === "existing") {
        await signWorkshopDelivery(props.workOrderId, props.deliveryNoteId, signature);
        props.onSigned();
      } else {
        const noteId = await issueWorkshopDelivery(props.workOrderId, props.kind, signature);
        router.refresh();
        props.onIssued(noteId);
      }
    } catch (err) {
      if (err instanceof WorkshopIssueError && [401, 403, 404, 409].includes(err.status)) {
        setStale(true);
        // Keep the conflict visible until the user closes the dialog, even if
        // refreshing would remove this note from the list of unsigned notes.
        if (props.source !== "existing") router.refresh();
      }
      setError(err instanceof Error ? err.message : "Spremanje potpisa nije uspjelo.");
      submitting.current = false;
      setSaving(false);
    }
  }

  async function issueUnsigned() {
    if (!("kind" in props) || submitting.current || saving || issuingUnsigned || stale) return;
    submitting.current = true;
    setIssuingUnsigned(true);
    setError("");
    try {
      const noteId = await issueWorkshopDelivery(props.workOrderId, props.kind);
      router.refresh();
      props.onIssued(noteId);
    } catch (err) {
      if (err instanceof WorkshopIssueError && [401, 403, 404, 409].includes(err.status)) {
        setStale(true);
        router.refresh();
      }
      setError(err instanceof Error ? err.message : "Izdavanje nije uspjelo.");
      submitting.current = false;
      setIssuingUnsigned(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className={styles.dialog}
      aria-labelledby="sign-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!submitting.current) props.onCancel();
      }}
    >
      <div className={styles.header}>
        <h2 id="sign-title" tabIndex={-1} autoFocus>Potpis otpremnice</h2>
        <button type="button" className="btn btn-outline" onClick={props.onCancel} disabled={saving || issuingUnsigned}>
          Odustani
        </button>
      </div>
      <div className={styles.body}>
        <DeliveryPdfPreview url={url} onReady={setVersion} onRetry={retry} />
        <div className={styles.form}>
          <label>
            Ime i prezime primatelja <span className="text-[#55565c]">(neobavezno)</span>
            <input className="input" type="text" maxLength={100} autoComplete="off"
              value={name} disabled={locked} onChange={(event) => setName(event.target.value)} />
          </label>
          <DeliverySignatureCanvas canvasRef={canvasRef} disabled={locked} onValidChange={setValid} />
          {error ? (
            <p className="rounded-md bg-red-50 p-3 text-red-800" role="alert">
              {error} {stale ? "Zatvorite pregled i provjerite stanje naloga." : null}
            </p>
          ) : null}
          <button type="button" className="btn btn-primary w-full" disabled={locked || !valid}
            onClick={() => void save()}>
            {saving ? "Spremam potpis…" : "Spremi potpis"}
          </button>
          {canIssueUnsigned ? (
            <button type="button" className="btn btn-outline w-full" disabled={saving || issuingUnsigned || stale}
              onClick={() => void issueUnsigned()}>
              {issuingUnsigned ? "Izdajem…" : "Izdaj bez potpisa"}
            </button>
          ) : null}
        </div>
      </div>
    </dialog>
  );
}
