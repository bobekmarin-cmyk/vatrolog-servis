"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  DocumentMailButton, DocumentMailDialog, useDocumentMail, type MailDocument,
} from "@/components/WorkOrderDocumentMail";
import type { SendStatus } from "./registry";

const labels = {
  PENDING: "Slanje je u tijeku",
  FAILED: "Slanje nije uspjelo",
  SENT: "Poslužitelj je prihvatio poruku",
  UNSENT: "Nije poslano",
};

// Jedan timer za cijelu stranicu, bez pojedinačnih poziva za svaki nalog.
export function PendingMailRefresh() {
  const router = useRouter();
  useEffect(() => {
    const timer = window.setInterval(() => router.refresh(), 5000);
    return () => window.clearInterval(timer);
  }, [router]);
  return null;
}

type Props = {
  workOrderId: string;
  orderNumber: string;
  customerName: string;
  customerEmail: string | null;
  deliveryNoteId: string;
  number: string;
  status: SendStatus;
  readOnly?: string;
  mailDisabled?: string;
};

export default function RegistryMail({
  workOrderId, orderNumber, customerName, customerEmail, deliveryNoteId, number, status, readOnly, mailDisabled,
}: Props) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const doc: MailDocument = { kind: "delivery-note", documentId: deliveryNoteId, label: `Otpremnica ${number}` };
  const mail = useDocumentMail(workOrderId, open && !readOnly);
  const label = labels[status];
  return (
    <>
      <DocumentMailButton doc={doc} onOpen={() => setOpen(true)}
        disabled={readOnly ? `${label} · ${readOnly}` : undefined}
        mail={{ ...mail, forDocument: () => ({ state: status, label, record: undefined }) }} />
      {open && !readOnly && (
        <DocumentMailDialog doc={doc} mail={mail} disabled={mailDisabled}
          workOrderId={workOrderId} orderNumber={orderNumber} customerName={customerName} customerEmail={customerEmail}
          onClose={() => { setOpen(false); router.refresh(); }} />
      )}
    </>
  );
}
