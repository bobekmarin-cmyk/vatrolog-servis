export type BackdropPointerState = {
  downOnBackdrop: boolean;
  upOnBackdrop: boolean;
  cancelled: boolean;
};

export function createBackdropPointerState(): BackdropPointerState {
  return { downOnBackdrop: false, upOnBackdrop: false, cancelled: false };
}

export function isEventOnCurrentTarget(event: {
  target: EventTarget | null;
  currentTarget: EventTarget | null;
}): boolean {
  return event.target === event.currentTarget;
}

export function markBackdropPointerDown(state: BackdropPointerState, onBackdrop: boolean): void {
  state.cancelled = false;
  state.downOnBackdrop = onBackdrop;
  state.upOnBackdrop = false;
}

export function markBackdropPointerUp(state: BackdropPointerState, onBackdrop: boolean): void {
  if (state.cancelled) {
    state.upOnBackdrop = false;
    return;
  }
  state.upOnBackdrop = onBackdrop;
}

export function markBackdropPointerCancel(state: BackdropPointerState): void {
  state.cancelled = true;
  state.downOnBackdrop = false;
  state.upOnBackdrop = false;
}

export function consumeBackdropClick(
  state: BackdropPointerState,
  clickOnBackdrop: boolean,
  enabled: boolean,
): boolean {
  const shouldClose =
    enabled &&
    !state.cancelled &&
    state.downOnBackdrop &&
    state.upOnBackdrop &&
    clickOnBackdrop;
  state.downOnBackdrop = false;
  state.upOnBackdrop = false;
  state.cancelled = false;
  return shouldClose;
}
