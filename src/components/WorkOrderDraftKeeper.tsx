"use client";

import { useEffect } from "react";
import { applyWorkOrderDraft, readWorkOrderDraft, saveWorkOrderDraft } from "@/lib/workOrderDraft";

export default function WorkOrderDraftKeeper({
  formId,
  accountUserId,
  companyId,
}: {
  formId: string;
  accountUserId: string;
  companyId: string;
}) {
  useEffect(() => {
    const form = document.getElementById(formId);
    if (!(form instanceof HTMLFormElement)) return;

    const draft = readWorkOrderDraft(accountUserId, companyId);
    if (draft) applyWorkOrderDraft(form, draft);

    const persist = () => saveWorkOrderDraft(accountUserId, companyId, form);
    form.addEventListener("input", persist);
    form.addEventListener("change", persist);
    return () => {
      form.removeEventListener("input", persist);
      form.removeEventListener("change", persist);
    };
  }, [formId, accountUserId, companyId]);

  return null;
}
