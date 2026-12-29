"use client";

import { useLayoutEffect, useMemo, useRef, useState, useCallback } from "react";
import { createPortal } from "react-dom";
import { DayPicker } from "react-day-picker";
import { hr } from "date-fns/locale";
import { CalendarDays } from "lucide-react";
import "react-day-picker/style.css";

function pad(n: number) {
  return String(n).padStart(2, "0");
}

function formatDotDate(d: Date) {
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

export default function DatePickerInput({
  id,
  calendarLabel = "Odaberi datum",
  fitViewport = false,
  name,
  value,
  onChange,
  required,
  className = "input",
  placeholder = "dd.mm.gggg.",
  minDate,
}: {
  id?: string;
  calendarLabel?: string;
  fitViewport?: boolean;
  name: string;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  className?: string;
  placeholder?: string;
  minDate?: string;
}) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLDivElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  const selected = useMemo(() => parseFlexibleDate(value), [value]);

  const disabledBefore = useMemo(() => {
    if (!minDate) return undefined;
    const d = parseFlexibleDate(minDate);
    if (!d) return undefined;
    return new Date(d.getFullYear(), d.getMonth(), d.getDate());
  }, [minDate]);

  const updatePosition = useCallback(() => {
    const popover = popoverRef.current;
    if (!triggerRef.current || !popover) return;
    const rect = triggerRef.current.getBoundingClientRect();
    let top = rect.bottom + 4;
    let left = rect.left;
    if (fitViewport) {
      const { width, height } = popover.getBoundingClientRect();
      left = Math.max(8, Math.min(left, document.documentElement.clientWidth - width - 8));
      if (top + height > window.innerHeight && rect.top > height + 8) {
        top = rect.top - height - 4;
      }
    }
    popover.style.top = `${top + window.scrollY}px`;
    popover.style.left = `${left + window.scrollX}px`;
  }, [fitViewport]);

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
    const observer = new ResizeObserver(updatePosition);
    if (fitViewport && popoverRef.current) observer.observe(popoverRef.current);

    function handleClickOutside(e: MouseEvent) {
      const target = e.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        popoverRef.current?.contains(target)
      )
        return;
      setOpen(false);
    }

    document.addEventListener("mousedown", handleClickOutside);
    window.addEventListener("scroll", updatePosition, true);
    window.addEventListener("resize", updatePosition);
    return () => {
      observer.disconnect();
      document.removeEventListener("mousedown", handleClickOutside);
      window.removeEventListener("scroll", updatePosition, true);
      window.removeEventListener("resize", updatePosition);
    };
  }, [open, updatePosition, fitViewport]);

  return (
    <div ref={triggerRef} className="relative">
      <input
        id={id}
        type="text"
        name={name}
        className={`${className} pr-11`}
        value={value}
        inputMode="numeric"
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        onBlur={(e) => {
          const parsed = parseFlexibleDate(e.target.value);
          if (parsed) onChange(formatDotDate(parsed));
        }}
        required={required}
        autoComplete="off"
      />
      <button
        type="button"
        className="absolute inset-y-0 right-1.5 my-auto inline-flex h-6 w-6 min-h-6 min-w-6 items-center justify-center text-[#55565c]"
        aria-label={calendarLabel}
        aria-expanded={open}
        title={calendarLabel}
        onClick={() => setOpen((prev) => !prev)}
      >
        <CalendarDays size={14} strokeWidth={1.75} aria-hidden />
      </button>
      {open &&
        createPortal(
          <div
            ref={popoverRef}
            className="absolute z-[9999] rounded-md border border-[#dadadd] bg-white p-2"
            style={{ width: fitViewport ? "max-content" : undefined }}
          >
            <DayPicker
              style={fitViewport ? {
                "--rdp-day-width": "min(44px, calc((100vw - 56px) / 7))",
                "--rdp-day_button-width": "calc(var(--rdp-day-width) - 2px)",
                "--rdp-accent-color": "var(--brand)",
              } as React.CSSProperties : undefined}
              mode="single"
              locale={hr}
              weekStartsOn={1}
              selected={selected ?? undefined}
              defaultMonth={selected ?? new Date()}
              disabled={disabledBefore ? { before: disabledBefore } : undefined}
              onSelect={(day) => {
                if (day) {
                  onChange(formatDotDate(day));
                }
                setOpen(false);
              }}
            />
          </div>,
          document.body
        )}
    </div>
  );
}
