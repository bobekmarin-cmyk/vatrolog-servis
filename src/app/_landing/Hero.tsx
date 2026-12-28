"use client";

import { ArrowDown, ArrowRight, RotateCcw, ScanLine, SkipForward, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { items } from "./data";
import Pair, { QR } from "./Pair";
import { Identity } from "./Shared";
import styles from "./Hero.module.css";

type HeroProps = {
  isAuthenticated: boolean;
  onSelect: (idx: number) => void;
};

const iconProps = { size: 17, strokeWidth: 1.7, "aria-hidden": true } as const;
const introKey = "vatrolog:landing-intro";

export default function Hero({ isAuthenticated, onSelect }: HeroProps) {
  const [intro, setIntro] = useState<"full" | "brief" | "done">("full");
  const initialized = useRef(false);
  const [scan, setScan] = useState<{ idx: number; reading: boolean } | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const card = scan && !scan.reading ? scan.idx : null;

  useEffect(() => {
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const finish = () => setIntro("done");
    if (!initialized.current) {
      initialized.current = true;
      if (motion.matches || window.scrollY || window.location.hash) {
        queueMicrotask(finish);
      } else {
        try {
          if (sessionStorage.getItem(introKey)) queueMicrotask(() => setIntro("brief"));
          sessionStorage.setItem(introKey, "1");
        } catch {
          // The animation and skip control work without browser storage.
        }
      }
    }
    if (intro === "done") return;
    // Let visitors move on immediately, including via anchor links and keyboard navigation.
    const skipOnScroll = () => { if (window.scrollY > 0) finish(); };
    window.addEventListener("scroll", skipOnScroll, { passive: true });
    motion.addEventListener("change", finish);
    return () => {
      window.removeEventListener("scroll", skipOnScroll);
      motion.removeEventListener("change", finish);
    };
  }, [intro]);

  function start(idx: number, button?: HTMLButtonElement) {
    setIntro("done");
    if (button) trigger.current = button;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setScan({ idx, reading: !reduced });
  }

  useEffect(() => {
    if (!scan?.reading) return;
    const timer = window.setTimeout(() => setScan({ idx: scan.idx, reading: false }), 560);
    return () => window.clearTimeout(timer);
  }, [scan]);

  useEffect(() => {
    // Do not steal focus if the visitor moved on while the tag was being read.
    if (card !== null && (document.activeElement === trigger.current || document.activeElement === document.body)) {
      heading.current?.focus();
    }
  }, [card]);

  function close() {
    setScan(null);
    trigger.current?.focus();
  }

  return (
    <section
      className={styles.stage}
      data-intro={intro}
      onKeyDown={(event) => {
        if (event.key === "Escape" && scan) close();
      }}
    >
      <button
        type="button"
        className={styles.replay}
        onClick={() => {
          if (intro !== "done") return setIntro("done");
          window.scrollTo({ top: 0, behavior: "instant" });
          setScan(null);
          setIntro("full");
        }}
      >
        {intro === "done" ? <><RotateCcw {...iconProps} /> Ponovi uvod</> : <><SkipForward {...iconProps} /> Preskoči uvod</>}
      </button>
      <div className={`vl-wrap ${styles.hero}`}>
        <div className={styles.pitch} onFocus={() => setIntro("done")}>
          <h1>Servis vatrogasnih aparata bez prepisivanja.</h1>
          <p>
            Jednom unesite aparat. Pri sljedećem servisu očitajte QR oznaku i iz istog
            naloga pripremite primku, upisnik i otpremnicu.
          </p>
          <div className={styles.actions}>
            <Link className="vl-cta" href={isAuthenticated ? "/dashboard" : "/register"}>
              {isAuthenticated ? "Otvori aplikaciju" : "Zatraži probni pristup"}
            </Link>
            <button
              type="button"
              className="vl-link"
              disabled={scan?.reading}
              onClick={(event) => start(card === 0 ? 1 : 0, event.currentTarget)}
            >
              <ScanLine {...iconProps} />
              {scan?.reading ? "Očitavam…" : card !== null ? "Drugi aparat" : "Isprobaj QR"}
            </button>
          </div>
          <small>30 dana bez naplate i bez kartice.</small>
          <a className={`vl-link ${styles.follow}`} href="#kako-radi">
            <ArrowDown {...iconProps} /> Pratite aparat kroz servis
          </a>
        </div>

        <div className={styles.art}>
          <div
            className={styles.drawing}
            onAnimationEnd={(event) => {
              if (intro === "brief" && event.target === event.currentTarget) setIntro("done");
            }}
          >
            <Pair />
            {[0, 1].map((idx) => (
              <button
                key={idx}
                type="button"
                className={`${styles.qr} ${idx === 0 ? styles.left : styles.right}`}
                data-reading={scan?.reading && scan.idx === idx}
                aria-label={`Isprobaj QR za ${items[idx].name}`}
                disabled={scan?.reading}
                onAnimationEnd={(event) => {
                  if (intro === "full" && event.pseudoElement === "::after") setIntro("done");
                }}
                onClick={(event) => start(idx, event.currentTarget)}
              >
                <QR idx={idx} />
                {items[idx].code}
              </button>
            ))}
          </div>
          <div className={styles.result} aria-live="polite" aria-busy={scan?.reading}>
            {card !== null && (
              <div className={styles.record} key={card} role="region" aria-labelledby="vl-aparat">
                <div className={styles.title}>
                  <div>
                    <h3 id="vl-aparat" ref={heading} tabIndex={-1}>{items[card].name}</h3>
                    <small>Interni broj {items[card].code}</small>
                  </div>
                  <button type="button" className={styles.close} aria-label="Zatvori podatke" onClick={close}>
                    <X {...iconProps} />
                  </button>
                </div>
                <Identity idx={card} />
                <div className={styles.actions}>
                  <button type="button" className="vl-link" onClick={() => onSelect(card)}>
                    Pogledaj primku <ArrowRight {...iconProps} />
                  </button>
                  <button type="button" className={styles.other} onClick={() => start(card === 0 ? 1 : 0)}>
                    Drugi aparat
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
