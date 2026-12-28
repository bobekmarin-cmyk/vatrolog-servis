"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowRight, FileText, Maximize, Wrench, X } from "lucide-react";
import { hotel, items, order, steps } from "./data";
import DocumentPage from "./DocumentPage";
import { Logo, Rows, Tabs } from "./Shared";
import styles from "./Workflow.module.css";

const guidance = [
  [
    "Očitajte oznaku na prijemu.",
    "Na jedan nalog zaprimite sve aparate kupca. Za već označene aparate dovoljno je očitati QR kod i ispisati primku.",
  ],
  [
    "Evidentirajte pregled.",
    "Odaberite aparat i servisera. Vrsta pregleda, broj naljepnice i ugrađeni dijelovi ostaju vezani uz taj aparat.",
  ],
  [
    "Provjerite sljedeće rokove.",
    "Upisnik prikazuje lokacije, naljepnice i rokove za svih osam aparata. Plavi redovi označavaju obavljen unutarnji pregled.",
  ],
  [
    "Predajte aparate kupcu.",
    "Usluge, dijelovi i naljepnice s istog naloga zbrojeni su po stavkama. Otpremnicu možete ispisati ili poslati kupcu.",
  ],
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

function ServiceForm({ idx, pick, technician, assign }: {
  idx: number;
  pick: (n: number) => void;
  technician: string;
  assign: (name: string) => void;
}) {
  const item = items[idx];

  return (
    <div className={styles.service}>
      <div className={styles.row}>
        <Logo />
        <b>Servisni nalog {order}</b>
      </div>
      <label>
        Odaberi aparat
        <select value={idx} onChange={(event) => pick(Number(event.target.value))}>
          {items.map((entry, i) => (
            <option key={entry.code} value={i}>
              {entry.code} · {entry.type} · {entry.place}
            </option>
          ))}
        </select>
      </label>
      <h3>{item.name}</h3>
      <Rows list={[
        ["Tvornički broj", `${item.sn} / ${item.year}.`],
        ["Vrsta pregleda", item.internal ? "Periodični i unutarnji" : "Periodični"],
        ["Broj naljepnice", item.label],
        ["Ugrađeni dio", item.part],
      ]} />
      <div className={`${styles.row} ${styles.staff}`}>
        Serviser
        <div role="group" aria-label="Serviser">
          {["Ivan", "Luka", "Marko"].map((name) => (
            <button
              key={name}
              type="button"
              aria-pressed={technician === name}
              onClick={() => assign(name)}
            >
              {name}
            </button>
          ))}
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
      className={`${styles.dialog} ${editing ? styles.edit : ""}`}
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
        <b>{steps[kind]} · {order}</b>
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
        {editing ? children : (
          <div className={`${styles.sheet} ${kind === 2 ? styles.landscape : ""} ${zoom ? styles.zoom : ""}`}>
            {children}
          </div>
        )}
      </div>
    </dialog>
  );
}

export default function Workflow({ idx, pick, step, setStep, portal, kind, setKind }: WorkflowProps) {
  const [staff, setStaff] = useState(() => items.map(() => "Marko"));
  const crew = [...new Set(staff)].join(", ");
  const last = step === steps.length - 1;
  const service = (
    <ServiceForm
      idx={idx}
      pick={pick}
      technician={staff[idx]}
      assign={(name) => setStaff((prev) => prev.map((person, i) => i === idx ? name : person))}
    />
  );

  return (
    <section className={`vl-section ${styles.section}`} id="kako-radi">
      <div className="vl-wrap">
        <div className="vl-eyebrow">U radionici</div>
        <h2>Osam aparata. Jedan servisni nalog.</h2>
        <Tabs names={steps} value={step} set={setStep} label="Tijek servisa" numbered />
        <div className={styles.layout}>
          <div>
            <div className={styles.descriptions} aria-live="polite" aria-atomic="true">
              {guidance.map(([title, description], i) => (
                <div key={title} aria-hidden={i !== step} className={i === step ? styles.enter : undefined}>
                  <h3>{title}</h3>
                  <p>{description}</p>
                </div>
              ))}
            </div>
            <button type="button" className="vl-link" onClick={last ? portal : () => setStep(step + 1)}>
              {last ? "Što vidi kupac?" : `Dalje: ${steps[step + 1]}`} <ArrowRight {...iconProps} />
            </button>
            <small>{hotel} · Nalog {order}</small>
          </div>
          <div className={styles.frame}>
            <div key={step} className={styles.enter}>
              {step === 1 ? (
                <div className={styles.preview}>{service}</div>
              ) : (
                <button
                  className={styles.preview}
                  type="button"
                  aria-label={`Otvori cijeli dokument: ${steps[step]}`}
                  aria-haspopup="dialog"
                  onClick={() => setKind(step)}
                >
                  <DocumentPage kind={step} idx={idx} who={crew} crop />
                </button>
              )}
            </div>
            <div className={`${styles.row} ${styles.framebar}`}>
              <span>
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
      </div>
      {kind !== null && (
        <WorkflowDialog key={kind} kind={kind} close={() => setKind(null)}>
          {kind === 1 ? service : <DocumentPage kind={kind} idx={idx} who={crew} />}
        </WorkflowDialog>
      )}
    </section>
  );
}
