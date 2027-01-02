"use client";

import { useEffect, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { CircleAlert, CircleCheck, Info, TriangleAlert } from "lucide-react";
import { useBackdropPointerClose } from "@/components/ui/useBackdropPointerClose";

export type ModalVariant = "info" | "error" | "warning" | "success" | "danger" | "neutral";

type Props = {
  open: boolean;
  title?: string;
  variant?: ModalVariant;
  icon?: string;
  onClose?: () => void;
  closeOnBackdrop?: boolean;
  closeOnEsc?: boolean;
  size?: "sm" | "md" | "lg" | "xl";
  header?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
};

function headerClasses(variant: ModalVariant): string {
  switch (variant) {
    case "error":
    case "danger":
      return "bg-rose-600 text-white";
    case "warning":
      return "bg-amber-500 text-white";
    case "success":
      return "bg-emerald-600 text-white";
    case "info":
      return "bg-sky-600 text-white";
    case "neutral":
    default:
      return "bg-[#f6f6f5] text-[#1d1d1f] border-b border-[#dadadd]";
  }
}

function DefaultIcon({ variant }: { variant: ModalVariant }) {
  const props = { size: 16, strokeWidth: 1.75, "aria-hidden": true as const };
  switch (variant) {
    case "error":
    case "danger":
      return <CircleAlert {...props} />;
    case "warning":
      return <TriangleAlert {...props} />;
    case "success":
      return <CircleCheck {...props} />;
    case "info":
      return <Info {...props} />;
    default:
      return null;
  }
}

function sizeClasses(size: NonNullable<Props["size"]>): string {
  switch (size) {
    case "sm":
      return "max-w-sm";
    case "lg":
      return "max-w-lg";
    case "xl":
      return "max-w-5xl";
    case "md":
    default:
      return "max-w-md";
  }
}

export default function Modal({
  open,
  title,
  variant = "neutral",
  onClose,
  closeOnBackdrop = true,
  closeOnEsc = true,
  size = "md",
  header,
  children,
  footer,
}: Props) {
  const mounted = useSyncExternalStore(
    () => () => {},
    () => typeof document !== "undefined",
    () => false,
  );
  const backdropPointer = useBackdropPointerClose(onClose, closeOnBackdrop);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape" && closeOnEsc) onClose?.();
    }
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, closeOnEsc, onClose]);

  if (!open || !mounted) return null;

  const dialog = (
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/50 p-4"
      style={{ position: "fixed", top: 0, left: 0, right: 0, bottom: 0 }}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onPointerDown={backdropPointer.onPointerDown}
      onPointerUp={backdropPointer.onPointerUp}
      onPointerCancel={backdropPointer.onPointerCancel}
      onClick={backdropPointer.onClick}
    >
      <div
        className={`w-full ${sizeClasses(size)} rounded-md border border-[#dadadd] bg-white`}
        onClick={(e) => e.stopPropagation()}
      >
        {header ?? (title ? (
          <div className={`flex items-center gap-2 rounded-t-md px-5 py-3 text-base font-semibold ${headerClasses(variant)}`}>
            <DefaultIcon variant={variant} />
            <span className="min-w-0 flex-1 truncate">{title}</span>
          </div>
        ) : null)}

        <div className="space-y-3 px-5 py-4 text-sm text-[#1d1d1f]">{children}</div>

        {footer ? (
          <div className="flex justify-end gap-2 rounded-b-md border-t border-[#dadadd] bg-[#f6f6f5] px-5 py-3">
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  );

  return createPortal(dialog, document.body);
}
