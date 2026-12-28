"use client";

import Link from "next/link";
import { ArrowRight, ArrowUpRight, Check, ChevronDown, ChevronLeft, ChevronRight, CircleAlert, FireExtinguisher, RotateCcw } from "lucide-react";
import { useRef, useState } from "react";
import { hotel, items } from "./data";
import InspectionPhone, { type Finding } from "./InspectionPhone";
import styles from "./Portal.module.css";

// Coordinates in hotel.svg's viewBox, in workshop order.
const positions = [
  [194, 343], [390, 233], [142, 253], [294, 382],
  [404, 351], [86, 298], [454, 269], [246, 228],
];
const places = [...new Set(items.map((item) => item.place))];
const byLocation = places.flatMap((place) =>
  items.flatMap((item, index) => item.place === place ? [index] : []),
);

type PortalProps = { idx: number; pick: (index: number) => void };

export default function Portal({ idx, pick }: PortalProps) {
  const [saved, setSaved] = useState<Partial<Record<number, Finding>>>({});
  const [expanded, setExpanded] = useState(false);
  const [round, setRound] = useState(0);
  const phone = useRef<HTMLDivElement>(null);
  const item = items[idx];
  const [x, y] = positions[idx];
  const following = items.map((_, i) => (idx + i + 1) % items.length).find((i) => !saved[i]);

  function reset() {
    setSaved({});
    setExpanded(false);
    setRound(round + 1);
    pick(0);
  }

  function showPhone(index: number) {
    pick(index);
    phone.current?.focus({ preventScroll: true });
    phone.current?.scrollIntoView({ block: "nearest" });
  }

  return (
    <section id="portal" aria-labelledby="portal-title" className="vl-section">
      <div className="vl-wrap">
        <div className={styles.intro}>
          <div>
            <div className="vl-eyebrow">Korisnički portal</div>
            <h2 id="portal-title">Svi aparati po lokacijama.<br />Svaki pregled na jednom mjestu.</h2>
            <p>
              Vlasnik u portalu vidi popis svih svojih aparata i može ih filtrirati po odjeljenjima.
              Nakon tromjesečnog redovnog pregleda odabire aparat s popisa ili unosi njegovu oznaku i upisuje nalaz.
            </p>
            <Link className="vl-link" href="/korisnik/login" target="_blank" rel="noreferrer">
              Prijava za kupce <ArrowRight size={17} aria-hidden />
            </Link>
          </div>
          <div className={styles.law}>
            <div className="vl-eyebrow">Zakonska obveza</div>
            <h3>Najmanje jednom u tri mjeseca.</h3>
            <p>
              Vlasnik odnosno korisnik dužan je pregledati svaki vatrogasni aparat prema uputi
              proizvođača i voditi evidenciju o redovnim pregledima.
            </p>
            <a href="https://narodne-novine.nn.hr/clanci/sluzbeni/2011_09_101_2070.html" target="_blank" rel="noreferrer">
              Pravilnik o vatrogasnim aparatima, čl. 6. i 7. <ArrowUpRight size={15} aria-hidden />
            </a>
          </div>
        </div>

        <div className={styles.scene}>
          <div className={styles.hotel} role="group" aria-label={`Aparati na skici: ${hotel}`}>
            <svg className={styles.trace} key={idx} viewBox="0 0 560 458" fill="none" stroke="var(--a)" strokeWidth="2" aria-hidden>
              <path d={`M${x} ${y}l25 -25H552`} stroke="var(--p)" strokeWidth="5" />
              <path d={`M${x} ${y}l25 -25H552`} strokeDasharray="4 6" />
              <path d={`M546 ${y - 31}l7 6 -7 6`} />
            </svg>
            {items.map((entry, i) => {
              const [left, top] = positions[i];
              const label = `${entry.place} · ${entry.name} · ${entry.sn}`;
              const Icon = !saved[i] ? FireExtinguisher : saved[i] === "Bez nedostataka" ? Check : CircleAlert;
              return (
                <button key={entry.code} type="button" className={styles.pin}
                  style={{ left: `${left / 560 * 100}%`, top: `${top / 458 * 100}%` }}
                  aria-label={saved[i] ? `${label} · ${saved[i]}` : label} title={label}
                  aria-pressed={idx === i} onClick={() => pick(i)}>
                  <Icon aria-hidden />
                </button>
              );
            })}
          </div>
          <div className={styles.device} ref={phone} tabIndex={-1}>
            <InspectionPhone key={`${round}-${idx}`} idx={idx} saved={saved[idx]} reset={reset}
              save={(finding) => setSaved({ ...saved, [idx]: finding })}
              next={following === undefined ? undefined : () => showPhone(following)} />
          </div>
        </div>

        <div className={styles.caption}>
          <div>
            <strong>{hotel}</strong>
            <small>{items.length} aparata na {places.length} lokacija</small>
          </div>
          <div className={styles.move}>
            <button type="button" aria-label="Prethodni aparat" onClick={() => pick((idx + items.length - 1) % items.length)}>
              <ChevronLeft size={19} aria-hidden />
            </button>
            <div aria-live="polite" aria-atomic="true">
              <strong>{item.place}</strong>
              <small>{item.name} · {item.sn}</small>
            </div>
            <button type="button" aria-label="Sljedeći aparat" onClick={() => pick((idx + 1) % items.length)}>
              <ChevronRight size={19} aria-hidden />
            </button>
          </div>
          <button type="button" className="vl-link" aria-expanded={expanded} aria-controls="hotel-list"
            onClick={() => setExpanded(!expanded)}>
            {expanded ? "Sakrij popis" : "Popis svih aparata"} <ChevronDown size={18} aria-hidden />
          </button>
        </div>
        <div id="hotel-list" className={styles.inventory} hidden={!expanded}>
          {byLocation.map((i) => (
            <button type="button" key={items[i].code} aria-pressed={idx === i} onClick={() => showPhone(i)}>
              <b>{items[i].place}</b>
              <span>{items[i].name} · {items[i].sn}{saved[i] && <small>{saved[i]}</small>}</span>
            </button>
          ))}
        </div>
        <div className={styles.note}>
          <span>Interaktivni primjer · Skeniranje i upis su simulirani.</span>
          <button type="button" onClick={reset}><RotateCcw size={14} aria-hidden /> Ponovi primjer</button>
        </div>
      </div>
    </section>
  );
}
