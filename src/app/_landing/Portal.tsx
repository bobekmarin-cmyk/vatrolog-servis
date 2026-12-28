"use client";

import Link from "next/link";
import { ArrowLeft, ArrowRight, ArrowUpRight, Check, ChevronDown, ChevronLeft, ChevronRight, CircleAlert, FireExtinguisher, MapPin, RotateCcw, X } from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { hotel, items } from "./data";
import HotelSketch from "./HotelSketch";
import InspectionPhone, { findings, type Finding } from "./InspectionPhone";
import styles from "./Portal.module.css";

// Coordinates in hotel.svg's viewBox, in workshop order.
const positions = [
  [194, 343], [390, 233], [142, 253], [294, 382],
  [404, 351], [86, 298], [454, 269], [246, 228],
];
const pinStyles = positions.map(([x, y]) => ({ left: `${x / 560 * 100}%`, top: `${y / 458 * 100}%` }));
const places = [...new Set(items.map((item) => item.place))];
const byLocation = places.flatMap((place) =>
  items.flatMap((item, index) => item.place === place ? [index] : []),
);
const regulation = "https://narodne-novine.nn.hr/clanci/sluzbeni/2011_09_101_2070.html";
const inventoryCount = `${items.length} aparata na ${places.length} lokacija`;

type PortalProps = { idx: number; pick: (index: number) => void };
type Findings = Partial<Record<number, Finding>>;
type InventoryProps = PortalProps & { saved: Findings };

export default function Portal({ idx, pick }: PortalProps) {
  const [saved, setSaved] = useState<Findings>({});
  const [expanded, setExpanded] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [round, setRound] = useState(0);
  const phone = useRef<HTMLDivElement>(null);
  const scene = useRef<HTMLDivElement>(null);
  const [play, setPlay] = useState<"done" | "wait" | "in">("done");
  const item = items[idx];
  const [x, y] = positions[idx];
  const following = items.map((_, i) => (idx + i + 1) % items.length).find((i) => !saved[i]);

  function save(finding?: Finding) {
    setSaved((previous) => ({ ...previous, [idx]: finding }));
  }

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

  useEffect(() => {
    const node = scene.current;
    const desktop = window.matchMedia("(min-width: 720px)");
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (!node || !desktop.matches || motion.matches) return;
    const ready = requestAnimationFrame(() => setPlay("wait"));
    const finish = () => setPlay("done");
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      setPlay("in");
      observer.disconnect();
    }, { threshold: 0.42 });
    observer.observe(node);
    node.addEventListener("pointerdown", finish);
    motion.addEventListener("change", finish);
    desktop.addEventListener("change", finish);
    return () => {
      cancelAnimationFrame(ready);
      observer.disconnect();
      node.removeEventListener("pointerdown", finish);
      motion.removeEventListener("change", finish);
      desktop.removeEventListener("change", finish);
    };
  }, []);

  useEffect(() => {
    if (play !== "in") return;
    let start = window.scrollY;
    let armed = false;
    const finish = () => setPlay("done");
    const arm = () => {
      armed = true;
      start = window.scrollY;
    };
    let idle = window.setTimeout(arm, 180);
    const onScroll = () => {
      if (!armed) {
        window.clearTimeout(idle);
        idle = window.setTimeout(arm, 180);
        return;
      }
      if (Math.abs(window.scrollY - start) > 36) finish();
    };
    const timer = window.setTimeout(finish, 3000);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(idle);
      window.removeEventListener("scroll", onScroll);
    };
  }, [play]);

  return (
    <section id="portal" aria-labelledby="portal-title" className={`vl-section ${styles.portal}`} data-play={play}>
      <div className="vl-wrap">
        <div className={styles.intro}>
          <div>
            <div className="vl-eyebrow">Korisnički portal</div>
            <div className={styles.visual}>
              <div>
                <h2 id="portal-title">Svi aparati po lokacijama.<span className={styles.desktop}><br />Svaki pregled na jednom mjestu.</span></h2>
                <p className={styles.desktop}>
                  Vlasnik u portalu vidi popis svih svojih aparata i može ih filtrirati po odjeljenjima.
                  Nakon tromjesečnog redovnog pregleda odabire aparat s popisa ili unosi njegovu oznaku i upisuje nalaz.
                </p>
                <p className={styles.mobile}>Vlasnik u portalu vidi sve svoje aparate i bilježi redovne preglede.</p>
              </div>
              <div className={`${styles.hotel} ${styles.mobile}`} aria-hidden>
                <MapPin fill="currentColor" />
                {pinStyles.slice(0, 3).map((style, i) => <FireExtinguisher key={items[i].code} style={style} />)}
              </div>
            </div>
            <div className={`${styles.mobile} ${styles.mobileLaw}`}>
              <strong>Zakonska obveza:</strong> vlasnik ili korisnik mora pregledati svaki aparat <strong>najmanje jednom u tri mjeseca</strong> i voditi evidenciju.<br />
              <a href={regulation} target="_blank" rel="noreferrer">
                Pravilnik, čl. 6. i 7. <ArrowUpRight size={13} aria-hidden />
              </a>
            </div>
            <div className={styles.actions}>
              <button type="button" className={styles.launch} aria-haspopup="dialog" onClick={() => setDialogOpen(true)}>
                Isprobaj upis pregleda <ArrowRight size={17} aria-hidden />
              </button>
              <Link className="vl-link" href="/korisnik/login" target="_blank" rel="noreferrer">
                Prijava za kupce <ArrowRight size={17} aria-hidden />
              </Link>
            </div>
          </div>
          <div className={styles.law}>
            <div className="vl-eyebrow">Zakonska obveza</div>
            <h3>Najmanje jednom u tri mjeseca.</h3>
            <p>
              Vlasnik odnosno korisnik dužan je pregledati svaki vatrogasni aparat prema uputi
              proizvođača i voditi evidenciju o redovnim pregledima.
            </p>
            <a href={regulation} target="_blank" rel="noreferrer">
              Pravilnik o vatrogasnim aparatima, čl. 6. i 7. <ArrowUpRight size={15} aria-hidden />
            </a>
          </div>
        </div>

        <div ref={scene} className={styles.scene} data-play={play}>
          <div className={styles.hotel} role="group" aria-label={`Aparati na skici: ${hotel}`}>
            <HotelSketch />
            <svg className={styles.trace} key={idx} viewBox="0 0 560 458" fill="none" stroke="var(--a)" strokeWidth="2" aria-hidden>
              <path d={`M${x} ${y}l25 -25H552`} stroke="var(--p)" strokeWidth="5" />
              <path d={`M${x} ${y}l25 -25H552`} strokeDasharray="4 6" />
              <path d={`M546 ${y - 31}l7 6 -7 6`} />
            </svg>
            {items.map((entry, i) => {
              const label = `${entry.place} · ${entry.name} · ${entry.sn}`;
              const Icon = !saved[i] ? FireExtinguisher : saved[i] === "Bez nedostataka" ? Check : CircleAlert;
              return (
                <button key={entry.code} type="button" className={styles.pin}
                  style={{ ...pinStyles[i], "--pin": i } as CSSProperties}
                  aria-label={saved[i] ? `${label} · ${saved[i]}` : label} title={label}
                  aria-pressed={idx === i} onClick={() => pick(i)}>
                  <Icon aria-hidden />
                </button>
              );
            })}
          </div>
          <div className={styles.device} ref={phone} tabIndex={-1}>
            <InspectionPhone key={`${round}-${idx}`} idx={idx} saved={saved[idx]} reset={reset}
              save={save}
              next={following === undefined ? undefined : () => showPhone(following)} />
          </div>
        </div>

        <div className={styles.caption}>
          <div>
            <strong>{hotel}</strong>
            <small>{inventoryCount}</small>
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
          <Inventory idx={idx} pick={showPhone} saved={saved} />
        </div>
        <div className={styles.note}>
          <span>Interaktivni primjer · Skeniranje i upis su simulirani.</span>
          <button type="button" onClick={reset}><RotateCcw size={14} aria-hidden /> Ponovi primjer</button>
        </div>
      </div>
      {dialogOpen && (
        <InspectionDialog idx={idx} pick={pick} saved={saved} save={save} close={() => setDialogOpen(false)} />
      )}
    </section>
  );
}

function Inventory({ idx, pick, saved }: InventoryProps) {
  return byLocation.map((i) => (
    <button type="button" key={items[i].code} aria-pressed={idx === i} onClick={() => pick(i)}>
      <b>{items[i].place}</b>
      <span>{items[i].name} · {items[i].sn}{saved[i] && <small>{saved[i]}</small>}</span>
    </button>
  ));
}

type DialogProps = InventoryProps & { save: (finding?: Finding) => void; close: () => void };

function InspectionDialog({ idx, pick, saved, save, close }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const [inventory, setInventory] = useState(false);
  const item = items[idx];
  const result = saved[idx];

  useEffect(() => {
    const dialog = ref.current!;
    const mobile = window.matchMedia("(max-width: 719px)");
    const dismiss = () => dialog.close();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dialog.showModal();
    mobile.addEventListener("change", dismiss);
    return () => {
      mobile.removeEventListener("change", dismiss);
      dialog.close();
      document.body.style.overflow = overflow;
    };
  }, []);

  useEffect(() => {
    title.current?.focus({ preventScroll: true });
    ref.current?.scrollTo(0, 0);
  }, [inventory, result]);

  return (
    <dialog ref={ref} className={styles.sheet} aria-labelledby="inspection-title"
      onClose={(event) => { if (!event.currentTarget.open) close(); }}
      onClick={(event) => { if (event.target === event.currentTarget) event.currentTarget.close(); }}>
      <div>
        <div className={styles.sheetHeader}>
          <h2 id="inspection-title" ref={title} tabIndex={-1}>{inventory ? "Svi aparati" : "Redovni pregled"}</h2>
          <button type="button" aria-label="Zatvori" onClick={() => ref.current?.close()}><X size={17} aria-hidden /></button>
        </div>
        <small>{hotel} · {inventoryCount}</small>
        {inventory ? (
          <>
            <div className={styles.inventory}>
              <Inventory idx={idx} saved={saved} pick={(i) => { pick(i); setInventory(false); }} />
            </div>
            <button type="button" className={styles.secondary} onClick={() => setInventory(false)}>
              <ArrowLeft size={17} aria-hidden /> Natrag na pregled
            </button>
          </>
        ) : (
          <>
            <button type="button" className={styles.picker} onClick={() => setInventory(true)}
              aria-label={`Promijeni aparat: ${item.place}, ${item.name}, ${item.sn}`}>
              <span><b>{item.place}</b><small>{item.name} · {item.sn}</small></span>
              <span>Promijeni <ChevronDown size={13} aria-hidden /></span>
            </button>
            {result ? (
              <>
                <div role="status" className={styles.success}><Check size={17} aria-hidden /> Pregled evidentiran</div>
                <small>{item.place} · {result}</small>
                <button type="button" className={styles.action} onClick={() => ref.current?.close()}>Gotovo</button>
                <button type="button" className={styles.secondary} onClick={() => save()}>Ponovi primjer</button>
              </>
            ) : (
              <InspectionEntry key={item.code} save={save} />
            )}
            <p>Primjer upisa nakon obavljenog pregleda. Podaci se ne šalju u stvarni portal.</p>
          </>
        )}
      </div>
    </dialog>
  );
}

function InspectionEntry({ save }: { save: (finding: Finding) => void }) {
  const [choice, setChoice] = useState<Finding>();
  return (
    <>
      <h3>Nalaz pregleda</h3>
      {findings.map((finding) => (
        <button type="button" className={styles.answer} key={finding} aria-pressed={choice === finding}
          onClick={() => setChoice(finding)}>
          {finding}{choice === finding && <Check size={17} aria-hidden />}
        </button>
      ))}
      <button type="button" className={styles.action} disabled={!choice} onClick={() => choice && save(choice)}>
        Evidentiraj pregled
      </button>
    </>
  );
}
