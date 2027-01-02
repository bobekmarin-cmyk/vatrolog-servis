"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { useBackdropPointerClose } from "@/components/ui/useBackdropPointerClose";

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "textarea:not([disabled])",
  'input:not([type="hidden"]):not([disabled])',
  "select:not([disabled])",
  '[tabindex]:not([tabindex="-1"])',
].join(",");

type Props = {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  size?: "md" | "lg" | "xl";
};

export default function CustomerDialog({
  open,
  title,
  onClose,
  children,
  footer,
  size = "lg",
}: Props) {
  const mounted = useSyncExternalStore(
    () => () => {},
    () => typeof document !== "undefined",
    () => false,
  );
  const panelRef = useRef<HTMLDivElement | null>(null);
  const restoreFocusRef = useRef<HTMLElement | null>(null);
  const backdropPointer = useBackdropPointerClose(onClose);

  useEffect(() => {
    if (!open) return;
    restoreFocusRef.current = document.activeElement as HTMLElement | null;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const timer = window.setTimeout(() => {
      const target =
        panelRef.current?.querySelector<HTMLElement>(FOCUSABLE_SELECTOR) ?? panelRef.current;
      target?.focus();
    }, 20);
    return () => {
      window.clearTimeout(timer);
      document.body.style.overflow = prev;
      restoreFocusRef.current?.focus?.();
    };
  }, [open]);

  const onKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        onClose();
        return;
      }
      if (event.key === "Enter") {
        const tag = (event.target as HTMLElement | null)?.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA") event.preventDefault();
      }
      if (event.key !== "Tab") return;
      const panel = panelRef.current;
      if (!panel) return;
      const items = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
        (el) => el.offsetParent !== null || el === document.activeElement,
      );
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement as HTMLElement | null;
      if (event.shiftKey && (active === first || !panel.contains(active))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    },
    [onClose],
  );

  if (!open || !mounted) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4"
      role="presentation"
      onPointerDown={backdropPointer.onPointerDown}
      onPointerUp={backdropPointer.onPointerUp}
      onPointerCancel={backdropPointer.onPointerCancel}
      onClick={backdropPointer.onClick}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        onKeyDown={onKeyDown}
        onClick={(event) => event.stopPropagation()}
        className={`flex max-h-[100dvh] w-full flex-col overflow-hidden rounded-t-md border border-[#dadadd] bg-white outline-none sm:max-h-[90vh] sm:rounded-md ${
          size === "xl" ? "sm:max-w-4xl" : size === "lg" ? "sm:max-w-lg" : "sm:max-w-md"
        }`}
      >
        <div className="flex items-center gap-2 border-b border-[#dadadd] bg-[#f6f6f5] px-4 py-3 text-base font-semibold text-[#1d1d1f]">
          <span className="min-w-0 flex-1 truncate">{title}</span>
          <button type="button" className="rounded p-1 text-(--muted) hover:text-(--brand)" aria-label="Zatvori" onClick={onClose}>
            <X size={18} aria-hidden />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 text-sm text-[#1d1d1f]">{children}</div>
        {footer ? (
          <div className="flex flex-wrap justify-end gap-2 border-t border-[#dadadd] bg-[#f6f6f5] px-4 py-3">{footer}</div>
        ) : null}
      </div>
    </div>,
    document.body,
  );
}
