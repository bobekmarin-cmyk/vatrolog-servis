"use client";

import { useEffect, useRef, useState, type PointerEvent, type RefObject } from "react";
import styles from "./DeliverySignaturePanel.module.css";

type Props = {
  canvasRef: RefObject<HTMLCanvasElement | null>;
  disabled: boolean;
  onValidChange: (valid: boolean) => void;
};

type Point = { x: number; y: number };
type Stroke = {
  id: number;
  start: Point;
  last: Point;
  extent: number;
  before: ImageData;
};

function position(canvas: HTMLCanvasElement, event: globalThis.PointerEvent): Point {
  const box = canvas.getBoundingClientRect();
  return {
    x: Math.max(0, Math.min(1, (event.clientX - box.left) / box.width)) * canvas.width,
    y: Math.max(0, Math.min(1, (event.clientY - box.top) / box.height)) * canvas.height,
  };
}

export default function DeliverySignatureCanvas({ canvasRef, disabled, onValidChange }: Props) {
  const stroke = useRef<Stroke | null>(null);
  const [hasInk, setHasInk] = useState(false);
  const [hint, setHint] = useState("");

  // The bitmap never resizes; rotating the device scales the same drawing.
  // An interrupted pointer rolls back ONLY its incomplete stroke.
  function interrupt() {
    if (!stroke.current) return;
    canvasRef.current?.getContext("2d")?.putImageData(stroke.current.before, 0, 0);
    stroke.current = null;
    onValidChange(hasInk);
    setHint("Potez je prekinut. Ponovite ga.");
  }

  useEffect(() => {
    window.addEventListener("blur", interrupt);
    window.addEventListener("orientationchange", interrupt);
    return () => {
      window.removeEventListener("blur", interrupt);
      window.removeEventListener("orientationchange", interrupt);
    };
  });

  function begin(event: PointerEvent<HTMLCanvasElement>) {
    if (disabled || stroke.current || event.button !== 0 || !event.isPrimary) return;
    const canvas = event.currentTarget;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    canvas.setPointerCapture(event.pointerId);
    const start = position(canvas, event.nativeEvent);
    stroke.current = {
      id: event.pointerId, start, last: start, extent: 0,
      before: ctx.getImageData(0, 0, canvas.width, canvas.height),
    };
    onValidChange(false);
    setHint("");
  }

  function draw(event: PointerEvent<HTMLCanvasElement>) {
    const pen = stroke.current;
    if (!pen || event.pointerId !== pen.id) return;
    const canvas = event.currentTarget;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.strokeStyle = "#142c55";
    ctx.lineWidth = 5;
    ctx.lineCap = ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(pen.last.x, pen.last.y);
    const samples = event.nativeEvent.getCoalescedEvents?.();
    for (const sample of samples?.length ? samples : [event.nativeEvent]) {
      const point = position(canvas, sample);
      ctx.lineTo(point.x, point.y);
      pen.extent = Math.max(pen.extent, Math.hypot(point.x - pen.start.x, point.y - pen.start.y));
      pen.last = point;
    }
    ctx.stroke();
  }

  function end(event: PointerEvent<HTMLCanvasElement>) {
    const pen = stroke.current;
    if (!pen || event.pointerId !== pen.id) return;
    draw(event);
    stroke.current = null;
    if (!hasInk && pen.extent < 40) {
      event.currentTarget.getContext("2d")?.putImageData(pen.before, 0, 0);
      setHint("Potpis je prekratak. Potpišite se punim potezom.");
      return;
    }
    setHasInk(true);
    onValidChange(true);
  }

  function clear() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    stroke.current = null;
    canvas.getContext("2d")?.clearRect(0, 0, canvas.width, canvas.height);
    setHasInk(false);
    onValidChange(false);
    setHint("");
  }

  return (
    <div>
      <div className="flex items-center justify-between gap-2">
        <strong id="signature-label">Potpis primatelja</strong>
        <button type="button" className="btn btn-ghost" onClick={clear} disabled={disabled || !hasInk}>
          Obriši potpis
        </button>
      </div>
      <div className={styles.pad}>
        <canvas
          ref={canvasRef}
          width={1200}
          height={540}
          aria-labelledby="signature-label"
          aria-describedby="signature-instructions"
          aria-disabled={disabled}
          onPointerDown={begin}
          onPointerMove={draw}
          onPointerUp={end}
          onPointerCancel={(event) => { if (stroke.current?.id === event.pointerId) interrupt(); }}
          onLostPointerCapture={(event) => { if (stroke.current?.id === event.pointerId) interrupt(); }}
          onContextMenu={(event) => event.preventDefault()}
        >
          Za potpis je potreban preglednik s podrškom za crtanje.
        </canvas>
      </div>
      <p id="signature-instructions" className={styles.hint} aria-live="polite">
        {hint || "Potpišite se olovkom, mišem ili prstom u označenom polju."}
      </p>
    </div>
  );
}
