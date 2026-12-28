"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowDown, ArrowRight, Check, ChevronLeft, ChevronRight, FileText, Maximize, Wrench, X } from "lucide-react";
import { items, steps } from "./data";
import DocumentPage, { DocumentHeading } from "./DocumentPage";
import styles from "./Workflow.module.css";

const guidance = [
  "Očitajte QR oznake i zaprimite svih osam aparata na isti nalog. Kupcu odmah možete ispisati primku.",
  "Odaberite aparat i servisera. Pregled, ugrađeni dijelovi i nova naljepnica ostaju vezani uz odabrani aparat.",
  "Provjerite lokacije, naljepnice i rokove za svih osam aparata. Plavi redovi označavaju obavljen unutarnji pregled.",
  "Usluge, dijelovi i naljepnice već su zbrojeni po stavkama. Otpremnica je spremna za potpis i predaju kupcu.",
];

const shortGuidance = [
  "Očitajte QR oznake i zaprimite osam aparata na jedan nalog.",
  "Za svaki aparat odaberite vrstu pregleda i servisera.",
  "Podaci iz servisa prenose se u upisnik. Plavo označava unutarnji pregled.",
  "Usluge, dijelovi i naljepnice već su zbrojeni za kupca.",
];

const iconProps = { size: 17, strokeWidth: 1.7, "aria-hidden": true } as const;

type WorkflowProps = {
  idx: number;
  pick: (n: number) => void;
  step: number;
  setStep: (n: number) => void;
  portal: () => void;
  kind: number | null;
  setKind: (n: number | null) => void;
};

function ServiceForm({ idx, pick, technician, assign, internal, setInternal }: {
  idx: number;
  pick: (n: number) => void;
  technician: string;
  assign: (name: string) => void;
  internal: boolean;
  setInternal: (value: boolean) => void;
}) {
  const item = items[idx];

  return (
    <div className={styles.service}>
      <svg className={styles.document} viewBox="0 0 794 236" fill="var(--k)" role="img" aria-label="Servis, Moj Servis d.o.o., Adriatic Hotel">
        <DocumentHeading kind={1} />
      </svg>
      <div className={styles.fields}>
        <b>PERIODIČNI PREGLED</b>
        <label>
          Odaberi aparat
          <select value={idx} onChange={(event) => pick(Number(event.target.value))}>
            {items.map((entry, i) => (
              <option key={entry.code} value={i}>
                {entry.code} · {entry.name} · {entry.place}
              </option>
            ))}
          </select>
        </label>
        <div className={styles.facts}>
          <span>Tvornički broj <b>{item.sn} / {item.year}.</b></span>
          <span>Broj naljepnice <b>{item.label}</b></span>
          <span>Ugrađeni dio <b>{item.part}</b></span>
        </div>
        <div>
          Unutarnji pregled
          <div role="group" aria-label="Unutarnji pregled">
            {[true, false].map((value) => (
              <button key={String(value)} type="button" aria-pressed={internal === value} onClick={() => setInternal(value)}>
                {value ? "Da" : "Ne"}
              </button>
            ))}
          </div>
        </div>
        <div>
          Serviser
          <div role="group" aria-label="Serviser">
            {["Ivan", "Luka", "Marko"].map((name) => (
              <button key={name} type="button" aria-pressed={technician === name} onClick={() => assign(name)}>
                {name}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function WorkflowDialog({ kind, close, children }: {
  kind: number;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [zoom, setZoom] = useState(false);
  const editing = kind === 1;

  useEffect(() => {
    const dialog = ref.current!;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dialog.showModal();
    return () => {
      dialog.close();
      document.body.style.overflow = overflow;
    };
  }, []);

  return (
    <dialog
      ref={ref}
      className={styles.dialog}
      aria-label={steps[kind]}
      onClose={(event) => {
        // Ignore a queued close if React already reopened the dialog in Strict Mode.
        if (!event.currentTarget.open) close();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) event.currentTarget.close();
      }}
    >
      <div className={`${styles.row} ${styles.toolbar}`}>
        <b>{steps[kind]}</b>
        <div className={styles.actions}>
          {!editing && (
            <button type="button" className="vl-link" onClick={() => setZoom(!zoom)}>
              <Maximize {...iconProps} />
              {zoom ? "Prilagodi širini" : "Uvećaj"}
            </button>
          )}
          <button
            type="button"
            className={styles.close}
            aria-label="Zatvori prikaz"
            onClick={() => ref.current?.close()}
          >
            <X {...iconProps} />
          </button>
        </div>
      </div>
      <div className={styles.viewer} key={String(zoom)} tabIndex={editing ? undefined : 0}>
        <div className={`${styles.sheet} ${kind === 2 ? styles.landscape : ""} ${zoom ? styles.zoom : ""}`}>
          {children}
        </div>
      </div>
    </dialog>
  );
}

function useWorkflowScroll({ step, setStep, kind }: Pick<WorkflowProps, "step" | "setStep" | "kind">) {
  const section = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [travel, setTravel] = useState(0);
  const [manual, setManual] = useState(false);
  const stride = manual ? 0 : travel;

  useEffect(() => {
    const panel = stage.current!;
    const desktop = window.matchMedia("(min-width: 720px) and (prefers-reduced-motion: no-preference)");
    function measure() {
      const height = window.innerHeight;
      const header = parseFloat(getComputedStyle(panel).top);
      const fits = desktop.matches && panel.offsetHeight + header < height;
      setTravel(fits ? Math.min(400, Math.round(height * 0.46)) : 0);
    }
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(panel);
    window.addEventListener("resize", measure);
    desktop.addEventListener("change", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
      desktop.removeEventListener("change", measure);
    };
  }, []);

  useEffect(() => {
    if (!stride || kind !== null) return;
    const story = section.current!;
    const panel = stage.current!;
    let previous: number | undefined;
    // The sticky offset is naturally clamped by the section at both ends.
    function sync() {
      const offset = panel.getBoundingClientRect().top - story.getBoundingClientRect().top;
      const index = Math.round(offset / stride);
      if (index === previous) return;
      previous = index;
      setStep(index);
    }
    sync();
    window.addEventListener("scroll", sync, { passive: true });
    return () => window.removeEventListener("scroll", sync);
  }, [stride, setStep, kind]);

  function align(index: number) {
    const top = section.current!.getBoundingClientRect().top;
    const header = parseFloat(getComputedStyle(stage.current!).top);
    window.scrollBy({ top: top - header + index * travel, behavior: "instant" });
  }

  function choose(index: number) {
    if (stride) align(index);
    setStep(index);
  }

  function enableManual() {
    // Remove only the distance already travelled, keeping the panel in place.
    const offset = section.current!.getBoundingClientRect().top - stage.current!.getBoundingClientRect().top;
    if (offset) window.scrollBy({ top: offset, behavior: "instant" });
    setManual(true);
  }

  function toggleMode() {
    if (manual) {
      align(step);
      setManual(false);
    } else {
      enableManual();
    }
  }

  return { section, stage, stride, travel, manual, choose, toggleMode, enableManual };
}

export default function Workflow({ idx, pick, step, setStep, portal, kind, setKind }: WorkflowProps) {
  const [staff, setStaff] = useState(() => items.map(() => "Marko"));
  const [internal, setInternal] = useState(() => items.map((item) => item.internal));
  const { section, stage, stride, travel, manual, choose, toggleMode, enableManual } =
    useWorkflowScroll({ step, setStep, kind });
  const frame = useRef<HTMLDivElement>(null);
  const touch = useRef<Pick<Touch, "clientX" | "clientY"> | null>(null);
  const [mobile, setMobile] = useState(false);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const media = window.matchMedia("(max-width: 719px)");
    const sync = () => setMobile(media.matches);
    sync();
    media.addEventListener("change", sync);
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        setVisible(true);
        observer.disconnect();
      }
    }, { threshold: 0.15 });
    observer.observe(frame.current!);
    return () => {
      observer.disconnect();
      media.removeEventListener("change", sync);
    };
  }, []);

  const crew = [...new Set(staff)].join(", ");
  const last = step === steps.length - 1;
  function advance(direction: number) {
    choose((step + direction + steps.length) % steps.length);
  }

  const service = (
    <ServiceForm
      idx={idx}
      pick={pick}
      technician={staff[idx]}
      assign={(name) => setStaff((prev) => prev.map((person, i) => i === idx ? name : person))}
      internal={internal[idx]}
      setInternal={(value) => setInternal((prev) => prev.map((flag, i) => i === idx ? value : flag))}
    />
  );

  return (
    <section ref={section} className={`vl-section ${styles.section}`} id="kako-radi">
      <div
        ref={stage}
        className={`vl-wrap ${styles.stage}`}
        data-pinned={stride > 0}
        data-manual={manual}
        onFocus={(event) => {
          if (stride && kind === null && event.target.matches(":focus-visible")) enableManual();
        }}
      >
        <div className="vl-eyebrow">U radionici</div>
        <h2>Osam aparata. Jedan servisni nalog.</h2>
        <div
          className={styles.layout}
          onTouchStart={(event) => {
            touch.current = mobile && event.touches.length === 1 ? event.touches[0] : null;
          }}
          onTouchEnd={(event) => {
            const start = touch.current;
            touch.current = null;
            if (!start) return;
            const end = event.changedTouches[0];
            const dx = end.clientX - start.clientX;
            const dy = end.clientY - start.clientY;
            if (Math.abs(dx) > 40 && Math.abs(dx) > 1.5 * Math.abs(dy)) advance(dx < 0 ? 1 : -1);
          }}
        >
          <div className={styles.guide}>
            <div className={styles.steps} role="group" aria-label="Koraci servisa">
              <button type="button" className={styles.arrow} aria-label="Prethodni korak" onClick={() => advance(-1)}>
                <ChevronLeft size={19} aria-hidden />
              </button>
              <div className={styles.rail} aria-hidden>
                <div style={{ height: `${100 * step / (steps.length - 1)}%` }} />
              </div>
              {steps.map((name, i) => (
                <button
                  key={name}
                  type="button"
                  aria-label={name}
                  aria-pressed={step === i}
                  className={i < step ? styles.past : undefined}
                  onClick={() => choose(i)}
                >
                  <span aria-hidden>{i < step ? <Check size={14} /> : `0${i + 1}`}</span>
                  {name}
                </button>
              ))}
              <button type="button" className={styles.arrow} aria-label="Sljedeći korak" onClick={() => advance(1)}>
                <ChevronRight size={19} aria-hidden />
              </button>
            </div>
            <div className={styles.descriptions} aria-live="polite" aria-atomic="true">
              {guidance.map((text, i) => (
                <p key={text} aria-hidden={i !== step} className={i === step ? styles.enter : undefined}>
                  <span className="vl-wide">{text}</span>
                  <span className="vl-compact">{shortGuidance[i]}</span>
                </p>
              ))}
            </div>
            <button type="button" className="vl-link vl-wide" onClick={last ? portal : () => choose(step + 1)}>
              {last ? "Što vidi kupac?" : `Dalje: ${steps[step + 1]}`} <ArrowRight {...iconProps} />
            </button>
          </div>
          <div ref={frame} className={styles.frame} data-visible={visible}>
            <div key={step} className={styles.print}>
              {step === 1 ? (
                <div className={styles.preview}>
                  <div inert={mobile}>{service}</div>
                  <button type="button" className={styles.openService} aria-label="Otvori servisni obrazac"
                    aria-haspopup="dialog" onClick={() => setKind(step)} />
                </div>
              ) : (
                <button
                  className={styles.preview}
                  type="button"
                  aria-label={`Otvori cijeli dokument: ${steps[step]}`}
                  aria-haspopup="dialog"
                  onClick={() => setKind(step)}
                >
                  <DocumentPage kind={step} idx={idx} who={crew} internal={internal} crop />
                </button>
              )}
            </div>
            <div className={`${styles.row} ${styles.framebar}`}>
              <span>
                <b aria-hidden>0{step + 1}</b>
                {step === 1 ? <Wrench {...iconProps} /> : <FileText {...iconProps} />}
                {steps[step]}
              </span>
              <button type="button" className="vl-link" aria-haspopup="dialog" onClick={() => setKind(step)}>
                <Maximize {...iconProps} />
                {step === 1 ? "Povećaj obrazac" : "Otvori dokument"}
              </button>
            </div>
          </div>
        </div>
        <div className={`${styles.row} ${styles.footer}`}>
          <div className={styles.hint}>
            {stride > 0 && <ArrowDown {...iconProps} />}
            {stride ? "Pomičite stranicu ili odaberite korak." : "Odaberite korak servisa."}
            {travel > 0 && (
              <button type="button" onClick={toggleMode}>
                {manual ? "Prati pomicanje" : "Samo ručno"}
              </button>
            )}
          </div>
          <button type="button" className="vl-link" onClick={portal}>
            Portal za kupce <ArrowRight {...iconProps} />
          </button>
        </div>
      </div>
      <div aria-hidden style={{ height: stride * (steps.length - 1) }} />
      {kind !== null && (
        <WorkflowDialog key={kind} kind={kind} close={() => setKind(null)}>
          {kind === 1 ? service : <DocumentPage kind={kind} idx={idx} who={crew} internal={internal} />}
        </WorkflowDialog>
      )}
    </section>
  );
}
