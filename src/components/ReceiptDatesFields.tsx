"use client";

import { useState } from "react";
import DatePickerInput from "@/components/DatePickerInput";
import {
  DEFAULT_DESIRED_COMPLETION_WORKING_DAYS,
  formatWorkingDaysOffsetLabel,
  normalizeDesiredCompletionWorkingDays,
  suggestedDueDotDate,
} from "@/lib/desiredCompletionDue";

function pad(n: number) {
  return String(n).padStart(2, "0");
}

function toDotDate(d: Date) {
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}.`;
}

function parseFlexibleDate(value: string): Date | null {
  const v = String(value ?? "").trim();
  const dot = /^(\d{2})\.(\d{2})\.(\d{4})\.?$/.exec(v);
  if (dot) {
    const dd = Number(dot[1]);
    const mm = Number(dot[2]) - 1;
    const yyyy = Number(dot[3]);
    const out = new Date(yyyy, mm, dd, 12, 0, 0, 0);
    return Number.isNaN(out.getTime()) ? null : out;
  }
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  if (iso) {
    const yyyy = Number(iso[1]);
    const mm = Number(iso[2]) - 1;
    const dd = Number(iso[3]);
    const out = new Date(yyyy, mm, dd, 12, 0, 0, 0);
    return Number.isNaN(out.getTime()) ? null : out;
  }
  return null;
}

function normalizeDotDate(value: string): string {
  const d = parseFlexibleDate(value);
  return d ? toDotDate(d) : value;
}

export default function ReceiptDatesFields({
  defaultReceivedAt,
  workingDays = DEFAULT_DESIRED_COMPLETION_WORKING_DAYS,
}: {
  defaultReceivedAt: string;
  workingDays?: number;
}) {
  const days = normalizeDesiredCompletionWorkingDays(workingDays);
  const initialReceivedAt = normalizeDotDate(defaultReceivedAt) || toDotDate(new Date());
  const [receivedDate, setReceivedDate] = useState(initialReceivedAt);
  const [manualDueDate, setManualDueDate] = useState<string | null>(null);
  const suggestedDueDate = suggestedDueDotDate(receivedDate, days);
  const dueDate = manualDueDate ?? suggestedDueDate;
  const showingSuggestion = Boolean(suggestedDueDate) && normalizeDotDate(dueDate) === suggestedDueDate;

  const receivedParsed = parseFlexibleDate(receivedDate);
  const dueParsed = parseFlexibleDate(dueDate);
  let dueError: string | null = null;
  if (receivedParsed && dueParsed) {
    const rDay = new Date(
      receivedParsed.getFullYear(),
      receivedParsed.getMonth(),
      receivedParsed.getDate(),
    ).getTime();
    const dDay = new Date(dueParsed.getFullYear(), dueParsed.getMonth(), dueParsed.getDate()).getTime();
    if (dDay < rDay) dueError = "Datum završetka ne može biti prije datuma primitka.";
  }

  return (
    <>
      <div>
        <label htmlFor="receivedAt" className="mb-1 block text-sm font-semibold text-[#1d1d1f]">Datum primitka</label>
        <DatePickerInput
          id="receivedAt"
          calendarLabel="Odaberi datum primitka"
          fitViewport
          className="input h-11 text-base font-semibold"
          name="receivedAt"
          value={receivedDate}
          onChange={setReceivedDate}
          required
        />
      </div>

      <div>
        <div className="mb-1 flex flex-wrap items-center gap-2">
          <label htmlFor="dueAt" className="text-sm font-semibold text-[#1d1d1f]">Željeni datum završetka</label>
          {showingSuggestion ? (
            <span className="badge badge-tight badge-neutral whitespace-nowrap">
              {formatWorkingDaysOffsetLabel(days)}
            </span>
          ) : null}
          {manualDueDate !== null ? (
            <button
              type="button"
              className="text-xs font-medium text-(--brand) hover:underline"
              onClick={() => setManualDueDate(null)}
            >
              Vrati zadani rok
            </button>
          ) : null}
        </div>
        <DatePickerInput
          id="dueAt"
          calendarLabel="Odaberi željeni datum završetka"
          fitViewport
          className="input h-11 text-base font-semibold"
          name="dueAt"
          value={dueDate}
          onChange={(next) => {
            if (next !== dueDate) setManualDueDate(next);
          }}
          minDate={receivedDate}
          required
        />
        {dueError ? <p role="alert" className="mt-1 text-xs text-red-600">{dueError}</p> : null}
      </div>
    </>
  );
}
