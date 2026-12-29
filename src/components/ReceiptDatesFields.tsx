"use client";

import { useMemo, useState } from "react";
import DatePickerInput from "@/components/DatePickerInput";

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

function addDays(value: string, days: number): string {
  const d = parseFlexibleDate(value);
  if (!d || Number.isNaN(d.getTime())) return "";
  d.setDate(d.getDate() + days);
  return toDotDate(d);
}

export default function ReceiptDatesFields({
  defaultReceivedAt,
}: {
  defaultReceivedAt: string;
}) {
  const initialReceivedAt = normalizeDotDate(defaultReceivedAt) || toDotDate(new Date());
  const [receivedDate, setReceivedDate] = useState(initialReceivedAt);
  const [manualDueDate, setManualDueDate] = useState<string | null>(null);
  const suggestedDueDate = addDays(receivedDate, 5);
  const dueDate = manualDueDate ?? suggestedDueDate;

  const dueError = useMemo(() => {
    const r = parseFlexibleDate(receivedDate);
    const d = parseFlexibleDate(dueDate);
    if (!r || !d) return null;
    const rDay = new Date(r.getFullYear(), r.getMonth(), r.getDate()).getTime();
    const dDay = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    if (dDay < rDay) return "Datum završetka ne može biti prije datuma primitka.";
    return null;
  }, [receivedDate, dueDate]);

  return (
    <div className="grid gap-4 @min-[26rem]:grid-cols-2">
      <div>
        <label htmlFor="receivedAt" className="label leading-5">Datum primitka</label>
        <DatePickerInput
          id="receivedAt"
          calendarLabel="Odaberi datum primitka"
          fitViewport
          className="input h-10"
          name="receivedAt"
          value={receivedDate}
          onChange={setReceivedDate}
          required
        />
      </div>

      <div>
        <div className="flex items-center gap-2">
          <label htmlFor="dueAt" className="label leading-5">Željeni datum završetka</label>
          {suggestedDueDate && normalizeDotDate(dueDate) === suggestedDueDate ? (
            <span className="badge badge-tight badge-neutral whitespace-nowrap">+5 dana</span>
          ) : null}
        </div>
        <DatePickerInput
          id="dueAt"
          calendarLabel="Odaberi željeni datum završetka"
          fitViewport
          className="input h-10"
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
    </div>
  );
}

