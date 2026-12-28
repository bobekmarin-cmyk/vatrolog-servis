import { CircleCheck, CircleAlert } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { items } from "./data";
import { QR } from "./Pair";
import { Logo } from "./Shared";
import styles from "./Portal.module.css";

export const findings = ["Bez nedostataka", "Oštećena plomba"] as const;
export type Finding = (typeof findings)[number];

type PhoneProps = {
  idx: number;
  saved?: Finding;
  save: (finding: Finding) => void;
  next?: () => void;
  reset: () => void;
};

function Scanner({ idx, reading }: { idx: number; reading: boolean }) {
  return (
    <svg className={styles.scanner} viewBox="0 0 154 139" aria-hidden fill="none" stroke="var(--k)" strokeWidth="1.3">
      <path d="M21 139V49Q21 21 58 18V4H96V18Q133 21 133 49V139" fill="var(--rose)" />
      <path d="M27 135V51Q27 29 54 24M126 135V51Q126 29 102 24M57 9H97M57 14H97" />
      <rect x="37" y="37" width="80" height="80" rx="3" fill="var(--p)" />
      <svg x="38" y="38" width="78" height="78" stroke="none">
        <QR idx={idx} />
      </svg>
      <path d="M28 47V28H47M107 28H126V47M126 107V126H107M47 126H28V107" stroke="var(--r)" strokeWidth="2.5" />
      <path key={String(reading)} className={reading ? styles.reading : styles.laser}
        d="M14 33H140" stroke="var(--r)" strokeWidth="2.4" />
    </svg>
  );
}

export default function InspectionPhone({ idx, saved, save, next, reset }: PhoneProps) {
  const item = items[idx];
  const [phase, setPhase] = useState<"ready" | "reading" | "form">("ready");
  const [choice, setChoice] = useState<Finding>();
  const firstChoice = useRef<HTMLButtonElement>(null);
  const scan = useRef<HTMLButtonElement>(null);
  const moveFocus = useRef(false);
  const result = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (phase !== "reading") return;
    const timer = window.setTimeout(() => {
      moveFocus.current = document.activeElement === scan.current;
      setPhase("form");
    }, window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 1050);
    return () => window.clearTimeout(timer);
  }, [phase]);

  useEffect(() => {
    if (phase !== "form") return;
    if (saved) result.current?.focus({ preventScroll: true });
    else if (moveFocus.current) firstChoice.current?.focus({ preventScroll: true });
  }, [phase, saved]);

  return (
    <div className={styles.stand}>
      <svg className={styles.hand} viewBox="0 0 294 416" fill="var(--p)" stroke="var(--k)"
        strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" aria-hidden>
        <path d="M87 410L83 386Q31 342 30 276L12 205Q7 186 21 182Q38 177 49 209L67 245L222 207L237 157Q257 128 274 142Q285 153 269 176L247 207Q278 178 284 198Q292 212 261 237Q288 224 289 245Q290 258 265 272Q283 270 281 287Q279 301 250 316Q242 359 201 386L199 410" />
        <path d="M74 413L72 391L214 391L211 413M80 398H205M26 200Q26 189 16 191M33 275Q53 262 58 245M52 292Q69 304 71 337M232 374L216 382M259 158L271 149" />
        <path d="M50 405H241" stroke="var(--line)" strokeDasharray="4 5" />
      </svg>
      <div className={styles.phone} role="group" aria-label="Primjer upisa na mobitelu">
        <Logo />
        {saved ? (
          <>
            {saved === "Bez nedostataka" ? <CircleCheck aria-hidden /> : <CircleAlert aria-hidden />}
            <strong role="status">Pregled evidentiran</strong>
            <small>{item.place} · {item.sn}</small>
            <small>{saved}</small>
            <button type="button" ref={result} className={styles.action} onClick={next ?? reset}>
              {next ? "Sljedeći aparat" : "Ponovi obilazak"}
            </button>
          </>
        ) : phase === "form" ? (
          <>
            <strong>Redovni pregled</strong>
            <small>{item.place} · {item.sn}</small>
            <small>{item.name}</small>
            <div className={styles.findings} role="group" aria-label="Nalaz pregleda">
              <b>Nalaz pregleda</b>
              {findings.map((finding, i) => (
                <button type="button" key={finding} ref={i === 0 ? firstChoice : undefined}
                  aria-pressed={choice === finding} onClick={() => setChoice(finding)}>
                  {finding}
                </button>
              ))}
            </div>
            <button type="button" className={styles.action} disabled={!choice} onClick={() => choice && save(choice)}>
              Evidentiraj pregled
            </button>
          </>
        ) : (
          <>
            <Scanner idx={idx} reading={phase === "reading"} />
            <strong>{item.place}</strong>
            <small>{item.name}</small>
            <small>Br. {item.sn}</small>
            <button type="button" ref={scan} className={styles.action} aria-disabled={phase === "reading"}
              onClick={() => setPhase("reading")}>
              {phase === "reading" ? "Očitavanje…" : "Skeniraj QR oznaku"}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
