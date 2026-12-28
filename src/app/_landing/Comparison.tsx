"use client";

import { ArrowRight, ChevronDown, RotateCcw } from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { QR } from "./Pair";
import { Tabs } from "./Shared";
import { due, items, order, steps } from "./data";
import styles from "./Comparison.module.css";

function datePosition(day: number) {
  const cell = day + 1; // September 2027 starts on Wednesday.
  return { day, x: 16 + (cell % 7) * 18.5, y: 37 + Math.floor(cell / 7) * 13 };
}
const dates = [10, 15, 26].map(datePosition);

const comparisons = [
  {
    name: "Prijem aparata",
    summary: ["Prepisujete broj aparata.", "Očitate QR oznaku."],
    manual: "Tražite tvornički broj na kućištu i prepisujete ga u bilježnicu.",
    automated: "Očitajte QR oznaku. Otvaraju se podaci o aparatu i povijest servisa.",
    Story: Intake,
    transfer: <Transfer from={[147, 66]} to={[522, 79]}>{items[0].sn}</Transfer>,
  },
  {
    name: "Dokumenti",
    summary: ["Iste podatke unosite tri puta.", "Iz jednog naloga dobijete tri dokumenta."],
    manual: "Broj naloga i podatke kupca prepisujete na svaki dokument.",
    automated: "Podatke unesete jednom. Iz istog naloga nastaju primka, upisnik i otpremnica.",
    Story: Documents,
    transfer: <Transfer from={[267, 77]} to={[610, 21]}>{order}</Transfer>,
  },
  {
    name: "Skladište",
    summary: ["Ručno brojite dijelove.", "Zalihe se ažuriraju pri ugradnji."],
    manual: "Na kraju smjene brojite preostale brtve i usklađujete stanje u bilježnici.",
    automated: "Kad na nalog dodate tri brtve, stanje na skladištu smanjuje se s 12 na 9.",
    Story: Inventory,
    transfer: [0, 1, 2].map(i => (
      <Transfer key={i} from={[138 - i * 26, 115]} to={[696, 106]} lag={i * 140}>
        <Gasket />
      </Transfer>
    )),
  },
  {
    name: "Rokovi",
    summary: ["Rokove tražite u kalendaru.", "Na jednom popisu vidite što dospijeva."],
    manual: "Listate kalendar i svakom kupcu zasebno pišete kada je vrijeme za servis.",
    automated: "U mjesečnom planu vidite rokove i zaostatke. Kupcima možete skupno poslati podsjetnik.",
    Story: Deadlines,
    transfer: dates.map(({ day, x, y }, i) => (
      <Transfer key={day} from={[95 + x, 28 + y]} to={[478 + x, 28 + y]} lag={i * 110}>
        {day}
      </Transfer>
    )),
  },
];
const names = comparisons.map(({ name }) => name);

export default function Comparison() {
  const [frame, setFrame] = useState({ mode: 0, playback: 0, previous: 0 });
  const { mode, playback, previous } = frame;
  const [stride, setStride] = useState(0);
  const section = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const columns = useRef<HTMLDivElement>(null);
  const modeRef = useRef(0);
  const changing = previous !== mode;

  useEffect(() => {
    const panel = stage.current;
    if (!panel) return;
    const desktop = window.matchMedia("(min-width: 720px) and (prefers-reduced-motion: no-preference)");
    function measure() {
      const node = stage.current;
      if (!node) return;
      const header = parseFloat(getComputedStyle(node).top) || 0;
      const fits = desktop.matches && node.offsetHeight + header <= window.innerHeight;
      setStride(fits ? Math.min(560, Math.round(window.innerHeight * 0.58)) : 0);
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
    const target = columns.current;
    if (!target || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.intersectionRatio >= 0.6)) {
        setFrame(current => current.playback ? current : { ...current, playback: 1 });
        observer.disconnect();
      }
    }, { threshold: 0.6 });
    observer.observe(target);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!stride) return;
    const story = section.current!;
    const panel = stage.current!;
    function sync() {
      const offset = panel.getBoundingClientRect().top - story.getBoundingClientRect().top;
      const index = Math.min(comparisons.length - 1, Math.max(0, Math.round(offset / stride)));
      if (index === modeRef.current) return;
      show(index);
    }
    sync();
    window.addEventListener("scroll", sync, { passive: true });
    return () => window.removeEventListener("scroll", sync);
  }, [stride]);

  function show(index: number) {
    modeRef.current = index;
    const motion = window.matchMedia("(prefers-reduced-motion: no-preference)").matches;
    setFrame(current => ({
      mode: index,
      previous: motion ? current.mode : index,
      playback: current.playback + 1,
    }));
  }

  function play(index: number) {
    if (stride && index !== mode) {
      const top = section.current!.getBoundingClientRect().top;
      const header = parseFloat(getComputedStyle(stage.current!).top);
      window.scrollBy({ top: top - header + index * stride, behavior: "instant" });
    }
    show(index);
  }

  return (
    <section ref={section} id="znacajke" className={`vl-section vl-muted vl-compare ${styles.comparison}`}>
      <div
        ref={stage}
        className={`vl-wrap ${styles.stage}`}
        data-pinned={stride > 0}
        style={{ "--step": mode, "--steps": names.length } as CSSProperties}
      >
        <div className="vl-eyebrow">Prije i poslije</div>
        <div className={styles.heading}>
          <h2>Što se mijenja u radionici?</h2>
          <button type="button" className={`vl-link ${styles.replay}`} onClick={() => play(mode)}>
            <RotateCcw size={17} strokeWidth={1.7} aria-hidden />
            Ponovi prikaz
          </button>
        </div>
        <table className={styles.summary} aria-label="Usporedba rada ručno i uz VatroLog">
          <thead>
            <tr>
              <th scope="col">Ručno</th>
              <th scope="col">Uz Vatro<span>Log</span></th>
            </tr>
          </thead>
          <tbody>
            {comparisons.map(({ name, summary: [before, after] }) => (
              <tr key={name}>
                <td>{before}</td>
                <td><ArrowRight size={16} aria-hidden />{after}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <Tabs names={names} value={mode} set={play} label="Usporedba načina rada" />
        <div ref={columns} className={styles.columns} data-playing={playback > 0}>
          <div className={styles.pair}>
            <h3>Ručno</h3>
            <h3>Uz VatroLog</h3>
          </div>
          <div className={styles.track} data-direction={mode < previous ? "back" : "forward"} aria-hidden>
            {changing && (
              <div
                key={playback - 1}
                className={styles.outgoing}
                onAnimationEnd={event => {
                  if (event.target === event.currentTarget) {
                    setFrame(current => current === frame ? { ...current, previous: mode } : current);
                  }
                }}
              >
                <Scene index={previous} />
              </div>
            )}
            <div key={playback} className={styles.current} data-entering={changing}>
              <Scene index={mode} />
            </div>
          </div>
          <div className={styles.captions} aria-live="polite" aria-atomic="true">
            {comparisons.map(({ name, manual, automated }, i) => (
              <div key={name} className={styles.pair} aria-hidden={mode !== i}>
                <p><span className="sr-only">Ručno: </span>{manual}</p>
                <p><span className="sr-only">Uz VatroLog: </span>{automated}</p>
              </div>
            ))}
          </div>
        </div>
        <div className={styles.hint} aria-hidden>
          <span /> <ChevronDown size={17} />
        </div>
      </div>
      <div aria-hidden style={{ height: stride * (comparisons.length - 1) }} />
    </section>
  );
}

type StoryProps = { automated: boolean };

function Scene({ index }: { index: number }) {
  const { Story, transfer } = comparisons[index];
  return (
    <svg
      className={styles.scene}
      viewBox="0 0 780 156"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.55"
      strokeLinecap="round"
      strokeLinejoin="round"
      fontFamily="Arial, sans-serif"
      fontSize="11"
    >
      {[false, true].map(automated => (
        <g key={String(automated)} transform={`translate(${automated ? 440 : 0} 0)`} data-automated={automated}>
          <g stroke="var(--line)" strokeWidth="1">
            <path d="M12 78H328M170 8V148" strokeDasharray="3 6" />
            <path d="M10 14h10m-5-5v10M320 14h10m-5-5v10M10 142h10m-5-5v10M320 142h10m-5-5v10" />
          </g>
          <Story automated={automated} />
        </g>
      ))}
      <g stroke="var(--a)">
        <path d="M334 78H446" strokeDasharray="3 5" />
        <path d="M439 71l7 7-7 7" />
        <circle className={styles.dot} cx="334" cy="78" r="3.5" fill="var(--a)" />
      </g>
      {transfer}
    </svg>
  );
}

// Shared coordinates let each object leave the actual drawing and land in the other one.
function Transfer({ from, to, lag = 0, children }: {
  from: [number, number];
  to: [number, number];
  lag?: number;
  children: ReactNode;
}) {
  const label = typeof children === "string" || typeof children === "number";
  const width = label ? String(children).length * 8 + 16 : 0;
  return (
    <g
      className={styles.transfer}
      style={{
        "--from": `translate(${from[0]}px, ${from[1]}px)`,
        "--to": `translate(${to[0]}px, ${to[1]}px)`,
        ...delay(1550 + lag),
      } as CSSProperties}
    >
      {label ? (
        <>
          <rect x={-width / 2} y="-12" width={width} height="24" rx="4" fill="var(--p)" />
          <text y="4" textAnchor="middle" fontFamily="monospace" fontSize="12">{children}</text>
        </>
      ) : children}
    </g>
  );
}

function delay(ms: number) {
  return { animationDelay: `${ms}ms` };
}

function Trace({ d, at, width }: { d: string; at: number; width?: number }) {
  return (
    <path
      className={styles.trace}
      pathLength={1}
      style={delay(at)}
      stroke="var(--accent)"
      strokeWidth={width}
      d={d}
    />
  );
}

function Check({ x, y, at }: { x: number; y: number; at: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <circle className={styles.stamp} style={delay(at)} r="10" fill="var(--p)" stroke="var(--accent)" />
      <Trace d="M-5 0l3 3 7-7" at={at + 90} width={2} />
    </g>
  );
}

function Intake({ automated }: StoryProps) {
  if (!automated) {
    return (
      <g className={styles.notebook}>
        <rect x="80" y="28" width="159" height="110" rx="4" fill="var(--line)" />
        <rect x="76" y="23" width="159" height="110" rx="4" fill="var(--p)" />
        <path d="M96 24v108" stroke="var(--line)" />
        {Array.from({ length: 7 }, (_, i) => (
          <path key={i} d={`M70 ${34 + i * 14}h13`} strokeWidth="3" />
        ))}
        <text x="107" y="43" fontSize="9" letterSpacing="1.2">TVORNIČKI BROJ</text>
        <path d="M104 54H222M104 76H222M104 98H222M104 120H222" stroke="var(--line)" />
        <g transform="translate(109 59)">
          <path
            className={styles.handwriting}
            strokeWidth="1.65"
            d={[
              "M6 1C-1 0-2 15 4 14S12 1 6 1Z",
              "M22 1Q13 2 13 11C13 19 25 10 20 7Q16 5 13 10",
              "M35 1Q26 2 26 11C26 19 38 10 33 7Q29 5 26 10",
              "M42 7C52-1 39-1 40 4C41 7 50 10 46 13C40 17 35 11 42 7",
              "M53 4Q56-2 60 2Q63 6 51 14L61 13M75 1H68L66 7C80 3 73 18 65 13",
            ].join(" ")}
          />
        </g>
        <g className={styles.pencil}>
          <path d="M187 74l4-15 56-45 9 11-56 45z" fill="var(--p)" />
          <path d="M191 59l9 11m39-49 9 10m-52 33 46-38" />
          <path d="M187 74l2-7 5 5z" fill="currentColor" />
        </g>
      </g>
    );
  }

  const item = items[0];
  return (
    <>
      <g transform="rotate(-6 82 79)">
        <path d="M42 36h80v90H42z" fill="var(--p)" />
        <g className={styles.stamp} style={delay(2490)}>
          <svg x="49" y="40" width="66" height="66" stroke="none">
            <QR idx={0} />
          </svg>
        </g>
        <text x="82" y="116" textAnchor="middle" fontFamily="monospace">{item.code}</text>
        <path d="M36 46V30h16m60 0h16v16M36 116v16h16m60 0h16v-16" stroke="var(--accent)" />
        <path className={styles.beam} d="M29 44h106" stroke="var(--accent)" strokeWidth="2.5" />
      </g>
      <Trace d="M135 81H179l-6-6m6 6-6 6" at={3030} />
      <g className={styles.ink} style={delay(3220)}>
        <rect x="190" y="33" width="115" height="94" rx="4" fill="var(--p)" />
        <path d="M190 60H305" stroke="var(--line)" />
        <text x="200" y="50" fontWeight="bold">{item.name}</text>
        <text x="200" y="78">{item.place}</text>
        <text x="200" y="95" fontFamily="monospace">{item.sn}</text>
        <text x="200" y="114" color="var(--accent)" fontWeight="bold">{due}</text>
        <Check x={294} y={118} at={3550} />
      </g>
    </>
  );
}

function Documents({ automated }: StoryProps) {
  return (
    <>
      {automated && (
        <g>
          <rect x="117" y="8" width="106" height="26" rx="4" fill="var(--p)" />
          <text className={styles.lift} style={delay(2490)} x="170" y="25" textAnchor="middle" fontFamily="monospace">{order}</text>
          <Trace d="M170 34v24M170 46H67v12m103-12h103v12" at={2610} />
        </g>
      )}
      {[steps[0], steps[2], steps[3]].map((label, i) => (
        <g key={label} transform={`translate(${27 + i * 103} ${automated ? 59 : 32}) rotate(${automated ? 0 : [-6, 3, -3][i]} 40 40)`}>
          <g className={automated ? styles.ink : styles.arrive} style={delay(automated ? 2880 + i * 85 : i * 220)}>
            <path d="M0 0H66L80 14V84H0Z" fill="var(--p)" />
            <path d="M66 0V14H80" fill="var(--pale)" />
            <text x="7" y="25" fontWeight="bold">{label}</text>
            <path d="M8 34H71M8 56H71M8 64H71M8 72H46" stroke="var(--line)" />
            <text
              className={styles.write}
              style={delay(automated ? 3060 + i * 85 : i * 380 + 390)}
              x="8" y="49" fontFamily="monospace" fontSize="10" color="var(--accent)"
            >
              {order}
            </text>
            {automated && <Check x={71} y={76} at={3420 + i * 165} />}
          </g>
        </g>
      ))}
    </>
  );
}

function Gasket() {
  return (
    <>
      <circle r="10" fill="var(--pale)" />
      <circle r="6" fill="var(--p)" />
    </>
  );
}

function Inventory({ automated }: StoryProps) {
  return (
    <>
      <g transform={`translate(${automated ? 25 : 35} 22)`}>
        <rect width="144" height="112" rx="4" fill="var(--p)" />
        <path d="M0 21h144M14 10h6" stroke="var(--line)" />
        <text x="72" y="14" fontSize="9.5" textAnchor="middle" letterSpacing=".8">BRTVA VENTILA</text>
        {Array.from({ length: 12 }, (_, i) => (
          <g key={i} transform={`translate(${25 + (i % 4) * 26} ${39 + Math.floor(i / 4) * 27})`}>
            {automated && i >= 9 ? (
              <g className={styles.removed} style={delay(2480 + (11 - i) * 140)}><Gasket /></g>
            ) : <Gasket />}
            {!automated && <Trace d="M-5 13H5" at={280 + i * 100} width={2.2} />}
          </g>
        ))}
      </g>
      {automated ? (
        <g>
          <rect x="199" y="31" width="114" height="94" rx="4" fill="var(--p)" />
          <text x="256" y="52" textAnchor="middle" fontSize="10">STANJE ZALIHE</text>
          <path d="M200 62H312" stroke="var(--line)" />
          <svg x="200" y="66" width="112" height="32" textAnchor="middle" fontSize="24" fontWeight="bold">
            <g className={styles.counter}>
              {[12, 11, 10, 9].map((n, i) => (
                <text key={n} x="56" y={24 + (i - 3) * 32} color={n === 9 ? "var(--a)" : undefined}>{n}</text>
              ))}
            </g>
          </svg>
          <text className={styles.lift} style={delay(2950)} x="256" y="114" textAnchor="middle" fontSize="10" color="var(--accent)">−3 na nalogu</text>
        </g>
      ) : (
        <g transform="translate(7 0) rotate(7 242 87)">
          <rect x="191" y="52" width="91" height="68" fill="var(--p)" />
          <path d="M200 73h72M200 99h72" stroke="var(--line)" />
          <text x="201" y="66" fontSize="9">PREBROJENO</text>
          <path
            className={styles.trace}
            style={{ animationDuration: "1200ms", ...delay(300) }}
            pathLength={1}
            d="M202 82v12m6-12v12m6-12v12m6-12v12m-21-1 25-10m6-1v12m6-12v12m6-12v12m6-12v12m-21-1 25-10m6-1v12m6-12v12"
          />
          <g className={styles.tallyPencil}>
            <path d="M264 93l3-12 39-39 9 9-39 39Z" fill="var(--p)" />
            <path d="M267 81l9 9m23-41 9 9M264 93l2-5 3 3Z" />
          </g>
        </g>
      )}
    </>
  );
}

function Deadlines({ automated }: StoryProps) {
  return (
    <>
      <g transform={`translate(${automated ? 38 : 95} 28)`}>
        <rect x="5" y="5" width="143" height="100" rx="3" fill="var(--line)" />
        <rect width="143" height="100" rx="3" fill="var(--p)" />
        <path d="M0 27H143M20-6V7m103-13V7" strokeWidth="2" />
        <text x="71" y="18" textAnchor="middle" fontWeight="bold">Rujan 2027.</text>
        {Array.from({ length: 30 }, (_, i) => datePosition(i + 1)).map(({ day, x, y }) => (
          <text
            key={day}
            x={x}
            y={y + 3}
            textAnchor="middle"
            fontSize="9"
          >
            {day}
          </text>
        ))}
        {dates.map(({ day, x, y }, i) => (
          <ellipse key={day} className={styles.trace} style={delay((automated ? 2480 : 895) + i * 155)}
            pathLength={1} cx={x} cy={y} rx="8" ry="6.5" stroke="var(--accent)" />
        ))}
        {!automated && (
          ["Kolovoz", "Srpanj"].map((month, i) => (
            <g key={month} className={styles.flip} style={delay(i === 0 ? 540 : 130)}>
              <path d="M0 0H143V100H0Z" fill="var(--p)" />
              <path d="M0 27H143M13 47H130M13 64H130M13 81H130" stroke="var(--line)" />
              <text x="71" y="18" textAnchor="middle">{month}</text>
            </g>
          ))
        )}
      </g>
      {automated && (
        <>
          <Trace d="M186 82h25l-5-5m5 5-5 5" at={2970} />
          <g className={styles.send} style={delay(3140)}>
            <rect x="222" y="55" width="79" height="55" rx="3" fill="var(--p)" />
            <path d="M223 57l38 29 39-29M223 108l27-30m49 30-27-30" stroke="var(--accent)" />
            <Check x={296} y={106} at={3570} />
          </g>
        </>
      )}
    </>
  );
}
