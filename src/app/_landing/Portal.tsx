"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, Check, FileText, Maximize, ScanLine, X, type LucideIcon } from "lucide-react";
import { Identity, Logo, Rows, Tabs } from "./Shared";
import { due, hotel, items, order, steps } from "./data";
import styles from "./Portal.module.css";

type PortalProps = {
  idx: number;
  pick: (index: number) => void;
  show: (step: number) => void;
  tab: number;
  setTab: (index: number) => void;
};

const allLocations = "Sve lokacije";
const locations = [allLocations, ...new Set(items.map((item) => item.place))];
const documentSteps = [0, 2, 3];
const iconProps = { size: 17, strokeWidth: 1.7, "aria-hidden": true } as const;

function PortalRow({
  icon: Icon,
  action: Action = ArrowRight,
  title,
  subtitle,
  selected,
  date,
  onClick,
}: {
  icon?: LucideIcon;
  action?: LucideIcon;
  title: string;
  subtitle: string;
  selected?: boolean;
  date?: string;
  onClick: () => void;
}) {
  return (
    <button type="button" className={styles.file} aria-current={selected} onClick={onClick}>
      {Icon && <Icon {...iconProps} />}
      <span>
        <b>{title}</b>
        <small>{subtitle}</small>
      </span>
      {date && <span>{date}</span>}
      <Action {...iconProps} />
    </button>
  );
}

export default function Portal({ idx, pick, show, tab, setTab }: PortalProps) {
  const [checked, setChecked] = useState([2, 3, 4, 5, 6, 7]);
  const [filter, setFilter] = useState(allLocations);
  const [open, setOpen] = useState(false);
  const item = items[idx];
  const done = checked.includes(idx);
  const todo = items.length - checked.length;
  const panel = useRef<HTMLDivElement>(null);
  const [fraction, setFraction] = useState(1);

  useEffect(() => {
    if (!panel.current || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let frame = 0;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      const start = performance.now();
      function count(now: number) {
        const t = Math.min(1, (now - start) / 850);
        setFraction(1 - (1 - t) ** 2);
        if (t < 1) frame = requestAnimationFrame(count);
      }
      frame = requestAnimationFrame(count);
    }, { threshold: .2 });
    observer.observe(panel.current);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, []);

  function view(index: number) {
    pick(index);
    setOpen(true);
    setTab(1);
  }

  function viewAll() {
    setOpen(false);
    setFilter(allLocations);
    setTab(1);
  }

  function toggleInspection() {
    setChecked(done ? checked.filter((index) => index !== idx) : [...checked, idx]);
  }

  return (
    <section id="portal" className={`vl-section ${styles.section}`}>
      <div className={`vl-wrap ${styles.layout}`}>
        <div className={styles.intro}>
          <div className="vl-eyebrow">Korisnički portal</div>
          <h2>Što vidi kupac nakon servisa?</h2>
          <p>
            U Adriatic Hotelu sada mogu provjeriti gdje je koji aparat, kada mu istječe servis
            i preuzeti dokumente.
          </p>
          <p>Vlasnik vodi tromjesečne preglede samostalno, odvojeno od servisnog naloga.</p>
          <Link className="vl-link" href="/korisnik/login" target="_blank" rel="noreferrer">
            Prijava za kupce <ArrowRight {...iconProps} />
          </Link>
        </div>

        <div className={styles.panel} ref={panel}>
          <div className={`${styles.row} ${styles.top}`}>
            <Logo />
            <span>Portal za kupce</span>
          </div>
          <div className={styles.row}>
            <h3>{hotel}</h3>
            <small>Primjer · 15. 12. 2026.</small>
          </div>
          <Tabs
            names={["Pregled", "Aparati", "Pregledi", "Dokumenti"]}
            value={tab}
            set={(index) => {
              setOpen(false);
              setTab(index);
            }}
            label="Portal kupca"
          />
          <div className={styles.body} key={tab}>
            {tab === 0 && (
              <>
                <div className={styles.summary}>
                  <button type="button" onClick={viewAll} aria-label={`Aparata: ${items.length}`}>
                    <b>{Math.round(items.length * fraction)}</b>Aparata
                  </button>
                  <button type="button" onClick={() => setTab(2)} aria-label={`Za pregled: ${todo}`}>
                    <b>{Math.round(todo * fraction)}</b>Za pregled
                  </button>
                  <button type="button" onClick={() => setTab(3)} aria-label={`Dokumenata: ${documentSteps.length}`}>
                    <b>{Math.round(documentSteps.length * fraction)}</b>Dokumenta
                  </button>
                </div>
                <div className={styles.track} role="meter" aria-label="Pregledani aparati" aria-valuenow={checked.length} aria-valuemax={items.length}>
                  <div style={{ width: `${(checked.length / items.length) * 100}%`, transform: `scaleX(${fraction})` }} />
                </div>
                <PortalRow
                  icon={ScanLine}
                  title={item.name}
                  subtitle={`${item.place} · ${item.code}`}
                  onClick={() => view(idx)}
                />
                <PortalRow
                  icon={FileText}
                  title={`Zadnji nalog ${order}`}
                  subtitle="Moj Servis d.o.o. · 15. 09. 2026."
                  onClick={() => setTab(3)}
                />
              </>
            )}

            {tab === 1 && open && (
              <>
                <button type="button" className={styles.back} onClick={viewAll}>
                  ‹ Svi aparati
                </button>
                <h3>{item.name}</h3>
                <Identity idx={idx} />
                <button type="button" className="vl-link" onClick={() => setTab(2)}>
                  Redovni pregled <ArrowRight {...iconProps} />
                </button>
              </>
            )}

            {tab === 1 && !open && (
              <>
                <label className={styles.row}>
                  Lokacija
                  <select value={filter} onChange={(event) => setFilter(event.target.value)}>
                    {locations.map((place) => (
                      <option key={place}>{place}</option>
                    ))}
                  </select>
                </label>
                <div className={styles.list}>
                  {items.map((entry, index) =>
                    filter === allLocations || filter === entry.place ? (
                      <PortalRow
                        key={entry.code}
                        title={entry.name}
                        subtitle={`${entry.place} · ${entry.code}`}
                        date={due}
                        selected={idx === index}
                        onClick={() => view(index)}
                      />
                    ) : null,
                  )}
                </div>
              </>
            )}

            {tab === 2 && (
              <>
                <h3>Redovni pregledi vlasnika</h3>
                <small role="status">
                  Pregledano {checked.length} od {items.length} · još za pregled: {todo}
                </small>
                <div className={styles.track} aria-hidden="true">
                  <div style={{ width: `${(checked.length / items.length) * 100}%` }} />
                </div>
                <select
                  aria-label="Odaberi aparat za pregled"
                  value={idx}
                  onChange={(event) => pick(Number(event.target.value))}
                >
                  {items.map((entry, index) => (
                    <option key={entry.code} value={index}>
                      {checked.includes(index) ? "✓ " : ""}{entry.code} · {entry.place}
                    </option>
                  ))}
                </select>
                <Rows
                  list={[
                    [item.name, item.sn],
                    ["Zadnji pregled", done ? "15. 12. 2026." : "15. 09. 2026."],
                    ["Sljedeći pregled", done ? "15. 03. 2027." : "15. 12. 2026."],
                  ]}
                />
                <button type="button" className="vl-link" onClick={toggleInspection}>
                  {done ? <X {...iconProps} /> : <Check {...iconProps} />}
                  {done ? "Poništi demo pregled" : "Evidentiraj demo pregled"}
                </button>
                <small>Promjene vrijede samo u ovom primjeru.</small>
              </>
            )}

            {tab === 3 && (
              <>
                <b>Nalog {order} · {items.length} aparata</b>
                <small>Moj Servis d.o.o. · Radionica</small>
                {documentSteps.map((step) => (
                  <PortalRow
                    key={step}
                    icon={FileText}
                    action={Maximize}
                    title={step === 3 ? `${steps[step]} 01-260001` : steps[step]}
                    subtitle={step === 0 ? "10. 09. 2026." : "15. 09. 2026."}
                    onClick={() => show(step)}
                  />
                ))}
              </>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
