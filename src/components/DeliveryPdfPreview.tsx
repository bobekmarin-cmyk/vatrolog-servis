"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, ZoomIn, ZoomOut } from "lucide-react";
import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import styles from "./DeliverySignaturePanel.module.css";

type Props = {
  url: string;
  onReady: (version: string | null) => void;
  onRetry: () => void;
};

export default function DeliveryPdfPreview({ url, onReady, onRetry }: Props) {
  const [loaded, setLoaded] = useState<{ pdf: PDFDocumentProxy; version: string } | null>(null);
  const [page, setPage] = useState(1);
  const [zoom, setZoom] = useState(100);
  const [pageText, setPageText] = useState<string | null>(null);
  const [error, setError] = useState("");
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let task: PDFDocumentLoadingTask | undefined;
    async function load() {
      const [response, pdfjs] = await Promise.all([
        fetch(url, { cache: "no-store", signal, mode: "same-origin" }),
        import("pdfjs-dist/legacy/build/pdf.mjs"),
      ]);
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        if (!signal.aborted && data?.error) {
          setError(data.error);
          return;
        }
        throw new Error();
      }
      const version = response.headers.get("X-Delivery-Version");
      if (!version || !response.headers.get("Content-Type")?.includes("application/pdf")) {
        throw new Error();
      }
      const data = await response.arrayBuffer();
      if (signal.aborted) return;
      pdfjs.GlobalWorkerOptions.workerSrc = new URL(
        "pdfjs-dist/legacy/build/pdf.worker.min.mjs", import.meta.url,
      ).toString();
      task = pdfjs.getDocument({ data });
      const pdf = await task.promise;
      if (!signal.aborted) setLoaded({ pdf, version });
    }
    void load().catch(() => {
      if (!signal.aborted) setError("Pregled otpremnice nije dostupan. Provjerite vezu i pokušajte ponovno.");
    });
    return () => {
      controller.abort();
      void task?.destroy();
    };
  }, [url]);

  // One A4 page at a time: bounded canvas memory even on a long mobile order.
  useEffect(() => {
    if (!loaded) return;
    const { pdf, version } = loaded;
    let disposed = false;
    let rendering: RenderTask | undefined;
    async function render() {
      const sheet = await pdf.getPage(page);
      const canvas = canvasRef.current;
      if (disposed || !canvas) return;
      const viewport = sheet.getViewport({ scale: 2.5 });
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      rendering = sheet.render({ canvas, viewport });
      const [, text] = await Promise.all([rendering.promise, sheet.getTextContent()]);
      if (disposed) return;
      viewportRef.current?.scrollTo(0, 0);
      setPageText(text.items.map((item) => "str" in item ? item.str : "").join(" "));
      onReady(version);
    }
    void render().catch(() => {
      if (!disposed) setError("Stranica se nije mogla prikazati. Ponovno učitajte otpremnicu.");
    });
    return () => {
      disposed = true;
      rendering?.cancel();
    };
  }, [loaded, page, onReady]);

  function changePage(next: number) {
    onReady(null);
    setPageText(null);
    setPage(next);
  }

  if (error) {
    return (
      <div className="m-auto space-y-3 p-5 text-center">
        <p role="alert">{error}</p>
        <button type="button" className="btn btn-outline" onClick={onRetry}>Ponovno učitaj</button>
      </div>
    );
  }

  return (
    <section className={styles.preview} aria-label="Pregled otpremnice">
      <div className={styles.toolbar}>
        <button type="button" aria-label="Prethodna stranica" disabled={page === 1 || pageText === null}
          onClick={() => changePage(page - 1)}><ChevronLeft size={19} /></button>
        <span aria-live="polite">{page} / {loaded?.pdf.numPages ?? "…"}</span>
        <button type="button" aria-label="Sljedeća stranica" disabled={!loaded || page === loaded.pdf.numPages || pageText === null}
          onClick={() => changePage(page + 1)}><ChevronRight size={19} /></button>
        <button type="button" className="ml-auto" aria-label="Smanji prikaz" disabled={zoom <= 100}
          onClick={() => setZoom(zoom - 50)}><ZoomOut size={18} /></button>
        <span>{zoom}%</span>
        <button type="button" aria-label="Povećaj prikaz" disabled={zoom >= 300}
          onClick={() => setZoom(zoom + 50)}><ZoomIn size={18} /></button>
      </div>
      <div className={styles.viewport} ref={viewportRef} tabIndex={0} aria-label={`Stranica ${page}`}>
        {pageText === null ? <p className="p-5 text-center" role="status">Učitavam otpremnicu…</p> : null}
        <canvas ref={canvasRef} style={{ width: `${zoom}%` }} hidden={pageText === null} aria-hidden />
        <p className="sr-only">{pageText}</p>
      </div>
    </section>
  );
}
