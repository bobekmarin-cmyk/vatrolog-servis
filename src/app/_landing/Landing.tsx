"use client";

import Link from "next/link";
import { Menu, X } from "lucide-react";
import { useRef, useState } from "react";
import Hero from "./Hero";
import Workflow from "./Workflow";
import Portal from "./Portal";
import { Logo, Tabs } from "./Shared";

const nav = [
  ["kako-radi", "Kako radi"],
  ["znacajke", "Značajke"],
  ["portal", "Portal za kupce"],
  ["cijene", "Cijene"],
  ["faq", "Pitanja"],
  ["kontakt", "Kontakt"],
];

type SessionProps = { isAuthenticated: boolean };

export function LandingNav({ isAuthenticated }: SessionProps) {
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  return (
    <header className="vl-header" onKeyDown={(event) => {
      if (open && event.key === "Escape") {
        setOpen(false);
        toggle.current?.focus();
      }
    }}>
      <div className="vl-wrap vl-bar">
        <a href="#top" onClick={() => setOpen(false)} aria-label="VatroLog početna"><Logo /></a>
        <div className="vl-actions">
          <Link className="vl-login" href={isAuthenticated ? "/dashboard" : "/login"}>
            {isAuthenticated ? "Otvori aplikaciju" : "Prijava"}
          </Link>
          <button
            ref={toggle}
            className="vl-mobile"
            aria-expanded={open}
            aria-controls="vl-nav"
            aria-label={open ? "Zatvori izbornik" : "Otvori izbornik"}
            onClick={() => setOpen(!open)}
          >
            {open ? <X /> : <Menu />}
          </button>
        </div>
        <nav id="vl-nav" aria-label="Glavni izbornik" data-open={open}>
          {nav.map(([id, label]) => (
            <a href={`#${id}`} key={id} onClick={() => setOpen(false)}>{label}</a>
          ))}
          {!isAuthenticated && <Link className="vl-mobile" href="/register">Zatraži probni pristup</Link>}
        </nav>
      </div>
    </header>
  );
}

export function Demo({ isAuthenticated }: SessionProps) {
  const [selected, select] = useState(0);
  const [step, setStep] = useState(0);
  const [portalTab, setPortalTab] = useState(0);
  const [documentKind, showDocument] = useState<number | null>(null);

  function openReceipt(index: number) {
    select(index);
    setStep(0);
    document.getElementById("kako-radi")?.scrollIntoView();
  }

  function openPortal() {
    setPortalTab(0);
    document.getElementById("portal")?.scrollIntoView();
  }

  return (
    <>
      <Hero isAuthenticated={isAuthenticated} onSelect={openReceipt} />
      <Workflow
        idx={selected}
        pick={select}
        step={step}
        setStep={setStep}
        portal={openPortal}
        kind={documentKind}
        setKind={showDocument}
      />
      <Portal
        idx={selected}
        pick={select}
        show={showDocument}
        tab={portalTab}
        setTab={setPortalTab}
      />
    </>
  );
}

const comparisons = [
  ["Prijem aparata", "Tražite tvornički broj na kućištu i prepisujete ga u nalog.", "Nakon prvog unosa QR oznaka otvara podatke i povijest servisa."],
  ["Dokumenti", "Iste podatke iz bilježnice ponovno unosite u upisnik i otpremnicu.", "Iz jednog naloga pripremate primku, upisnik i otpremnicu za ispis ili slanje."],
  ["Skladište", "Na kraju smjene zbrajate dijelove i prebrojavate naljepnice.", "Potrošnju vežete uz nalog. Program vas upozorava na niske zalihe."],
  ["Rokovi", "Pretražujete tablice i pišete svakom kupcu zasebno.", "U mjesečnom planu vidite rokove i zaostatke. Kupcima možete skupno poslati podsjetnik."],
];

export function Comparison() {
  const [mode, setMode] = useState(0);
  const [, manual, automated] = comparisons[mode];
  return (
    <section className="vl-section vl-muted vl-compare">
      <div className="vl-wrap">
        <h2>Što se mijenja u radionici?</h2>
        <Tabs names={comparisons.map(([name]) => name)} value={mode} set={setMode} label="Usporedba načina rada" />
        <div className="vl-columns" aria-live="polite">
          <div><h3>Ručno</h3><p>{manual}</p></div>
          <div><h3>Uz VatroLog</h3><p>{automated}</p></div>
        </div>
      </div>
    </section>
  );
}
