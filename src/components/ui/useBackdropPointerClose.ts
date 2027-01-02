"use client";

import { useRef, type MouseEvent, type PointerEvent } from "react";
import {
  consumeBackdropClick,
  createBackdropPointerState,
  isEventOnCurrentTarget,
  markBackdropPointerCancel,
  markBackdropPointerDown,
  markBackdropPointerUp,
} from "@/lib/backdropPointerClose";

export function useBackdropPointerClose(onClose: (() => void) | undefined, enabled = true) {
  const stateRef = useRef(createBackdropPointerState());

  return {
    onPointerDown(event: PointerEvent<HTMLElement>) {
      markBackdropPointerDown(stateRef.current, isEventOnCurrentTarget(event));
    },
    onPointerUp(event: PointerEvent<HTMLElement>) {
      markBackdropPointerUp(stateRef.current, isEventOnCurrentTarget(event));
    },
    onPointerCancel() {
      markBackdropPointerCancel(stateRef.current);
    },
    onClick(event: MouseEvent<HTMLElement>) {
      if (consumeBackdropClick(stateRef.current, isEventOnCurrentTarget(event), enabled)) {
        onClose?.();
      }
    },
  };
}
