"use client";

import Link from "next/link";
import { Menu, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import Hero from "./Hero";
import Workflow from "./Workflow";
import Portal from "./Portal";
import { TrialLink } from "./LandingControls";
import { Logo } from "./Shared";

const nav = [
  ["kako-radi", "Kako radi"],
  ["portal", "Portal za kupce"],
  ["znacajke", "Značajke"],
  ["cijene", "Cijene"],
  ["faq", "Pitanja"],
  ["kontakt", "Kontakt"],
];

type SessionProps = { isAuthenticated: boolean };

export function LandingNav({ isAuthenticated }: SessionProps) {
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const progress = useRef<HTMLDivElement>(null);
  const [current, setCurrent] = useState("");
  const [showTrial, setShowTrial] = useState(false);

  useEffect(() => {
    const sections = nav.map(([id]) => document.getElementById(id));
    const workshop = document.getElementById("kako-radi");
    const trial = document.getElementById("cijene");
    const page = document.documentElement;
    let frame = 0;
    function update() {
      frame = 0;
      const distance = page.scrollHeight - page.clientHeight;
      const fraction = Math.min(1, Math.max(0, window.scrollY / Math.max(1, distance)));
      const threshold = Math.min(210, page.clientHeight * .32);
      setShowTrial(Boolean(!isAuthenticated && page.clientWidth < 720 && workshop && trial
        && workshop.getBoundingClientRect().top <= 60
        && trial.getBoundingClientRect().top > page.clientHeight - 70));
      const active = sections.findLast((section) => section && section.getBoundingClientRect().top <= threshold);
      if (progress.current) progress.current.style.transform = `scaleX(${fraction})`;
      setCurrent(window.scrollY >= distance - 1 ? "kontakt" : active?.id ?? "");
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(update);
    }
    const observer = new ResizeObserver(schedule);
    observer.observe(document.body);
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    schedule();
    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      cancelAnimationFrame(frame);
    };
  }, [isAuthenticated]);

  useEffect(() => {
    const sections = document.querySelectorAll(".vl-info, .vl-trial > .vl-wrap, #kontakt > .vl-wrap, #portal > .vl-wrap");
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          entry.target.classList.add("vl-reveal");
          observer.unobserve(entry.target);
        }
      }
    }, { rootMargin: "0px 0px -6% 0px" });
    sections.forEach((section) => observer.observe(section));
    return () => observer.disconnect();
  }, []);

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
            <a href={`#${id}`} key={id} aria-current={current === id ? "location" : undefined} onClick={() => setOpen(false)}>
              {label}
            </a>
          ))}
          {!isAuthenticated && <Link className="vl-mobile" href="/register">Zatraži probni pristup</Link>}
        </nav>
      </div>
      <div ref={progress} className="vl-progress" aria-hidden />
      {showTrial && !open && (
        <div className="vl-trial-dock">
          <TrialLink isAuthenticated={isAuthenticated} />
        </div>
      )}
    </header>
  );
}

export function Demo({ isAuthenticated }: SessionProps) {
  const [selected, select] = useState(0);
  const [step, setStep] = useState(0);
  const [documentKind, showDocument] = useState<number | null>(null);

  function openReceipt(index: number) {
    select(index);
    setStep(0);
    document.getElementById("kako-radi")?.scrollIntoView();
  }

  function openPortal() {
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
      <Portal idx={selected} pick={select} />
    </>
  );
}
