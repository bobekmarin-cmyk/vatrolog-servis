"use client";

import { ArrowRight, RotateCcw } from "lucide-react";
import { useEffect, useRef, useState, type ComponentType } from "react";
import { QR } from "./Pair";
import { Tabs } from "./Shared";
import { due, items, order, steps } from "./data";
import styles from "./Comparison.module.css";

const comparisons = [
  {
    name: "Prijem aparata",
    summary: ["Prepisujete broj aparata.", "Očitate QR oznaku."],
    manual: "Tražite tvornički broj na kućištu i prepisujete ga u bilježnicu.",
    automated: "Očitajte QR oznaku. Otvaraju se podaci o aparatu i povijest servisa.",
    Story: Intake,
  },
  {
    name: "Dokumenti",
    summary: ["Iste podatke unosite tri puta.", "Iz jednog naloga dobijete tri dokumenta."],
    manual: "Broj naloga i podatke kupca prepisujete na svaki dokument.",
    automated: "Podatke unesete jednom. Iz istog naloga nastaju primka, upisnik i otpremnica.",
    Story: Documents,
  },
  {
    name: "Skladište",
    summary: ["Ručno brojite dijelove.", "Zalihe se ažuriraju pri ugradnji."],
    manual: "Na kraju smjene brojite preostale brtve i usklađujete stanje u bilježnici.",
    automated: "Kad na nalog dodate tri brtve, stanje na skladištu smanjuje se s 12 na 9.",
    Story: Inventory,
  },
  {
    name: "Rokovi",
    summary: ["Rokove tražite u kalendaru.", "Na jednom popisu vidite što dospijeva."],
    manual: "Listate kalendar i svakom kupcu zasebno pišete kada je vrijeme za servis.",
    automated: "U mjesečnom planu vidite rokove i zaostatke. Kupcima možete skupno poslati podsjetnik.",
    Story: Deadlines,
  },
];
const names = comparisons.map(({ name }) => name);

export default function Comparison() {
  const [mode, setMode] = useState(0);
  const [playback, setPlayback] = useState(0);
  const [stride, setStride] = useState(0);
  const section = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const columns = useRef<HTMLDivElement>(null);
  const modeRef = useRef(0);
  const { manual, automated, Story } = comparisons[mode];

  useEffect(() => {
    const panel = stage.current;
    if (!panel) return;
    const desktop = window.matchMedia("(min-width: 720px) and (prefers-reduced-motion: no-preference)");
    function measure() {
      const node = stage.current;
      if (!node) return;
      const header = parseFloat(getComputedStyle(node).top) || 0;
      const fits = desktop.matches && node.offsetHeight + header < window.innerHeight;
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
      if (entries.some((entry) => entry.intersectionRatio >= 0.19)) {
        setPlayback((current) => current || 1);
        observer.disconnect();
      }
    }, { threshold: 0.19 });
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
      modeRef.current = index;
      setMode(index);
      setPlayback((current) => current + 1);
    }
    sync();
    window.addEventListener("scroll", sync, { passive: true });
    return () => window.removeEventListener("scroll", sync);
  }, [stride]);

  function play(index: number) {
    if (stride) {
      const top = section.current!.getBoundingClientRect().top;
      const header = parseFloat(getComputedStyle(stage.current!).top);
      window.scrollBy({ top: top - header + index * stride, behavior: "instant" });
    }
    modeRef.current = index;
    setMode(index);
    setPlayback((current) => current + 1);
  }

  return (
    <section ref={section} id="znacajke" className={`vl-section vl-muted vl-compare ${styles.comparison}`}>
      <div ref={stage} className={`vl-wrap ${styles.stage}`} data-pinned={stride > 0}>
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
        <div
          ref={columns}
          className={`vl-columns ${styles.columns}`}
          data-playing={playback > 0}
          aria-live="polite"
          aria-atomic="true"
        >
          <div>
            <h3>Ručno</h3>
            <Scene key={playback} Story={Story} automated={false} />
            <p key={manual}>{manual}</p>
          </div>
          <div>
            <h3>Uz VatroLog</h3>
            <Scene key={playback} Story={Story} automated />
            <p key={automated}>{automated}</p>
          </div>
        </div>
        <p className={styles.hint}>
          {stride
            ? mode < comparisons.length - 1
              ? "Pomičite stranicu da vidite sljedeću usporedbu."
              : "Zadnja usporedba. Nastavite pomicati stranicu."
            : "Odaberite usporedbu."}
        </p>
      </div>
      <div aria-hidden style={{ height: stride * (comparisons.length - 1) }} />
    </section>
  );
}

type StoryProps = { automated: boolean };

function Scene({ automated, Story }: StoryProps & { Story: ComponentType<StoryProps> }) {
  return (
    <svg
      aria-hidden="true"
      className={styles.scene}
      data-automated={automated}
      viewBox="0 0 340 156"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.55"
      strokeLinecap="round"
      strokeLinejoin="round"
      fontFamily="Arial, sans-serif"
      fontSize="11"
    >
      <g stroke="var(--line)" strokeWidth="1">
        <path d="M12 78H328M170 8V148" strokeDasharray="3 6" />
        <path d="M10 14h10m-5-5v10M320 14h10m-5-5v10M10 142h10m-5-5v10M320 142h10m-5-5v10" />
      </g>
      <Story automated={automated} />
    </svg>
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
      <circle r="10" fill="var(--p)" stroke="var(--accent)" />
      <Trace d="M-5 0l3 3 7-7" at={at} width={2} />
    </g>
  );
}

function Intake({ automated }: StoryProps) {
  if (!automated) {
    return (
      <g transform="rotate(-5 170 78)">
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
        <svg x="49" y="40" width="66" height="66" stroke="none">
          <QR idx={0} />
        </svg>
        <text x="82" y="116" textAnchor="middle" fontFamily="monospace">{item.code}</text>
        <path d="M36 46V30h16m60 0h16v16M36 116v16h16m60 0h16v-16" stroke="var(--accent)" />
        <path className={styles.beam} d="M29 44h106" stroke="var(--accent)" strokeWidth="2.5" />
      </g>
      <Trace d="M135 81H179l-6-6m6 6-6 6" at={720} />
      <g className={styles.lift} style={delay(990)}>
        <rect x="190" y="33" width="115" height="94" rx="4" fill="var(--p)" />
        <path d="M190 60H305" stroke="var(--line)" />
        <text x="200" y="50" fontWeight="bold">{item.name}</text>
        <text x="200" y="78">{item.place}</text>
        <text x="200" y="95" fontFamily="monospace">{item.sn}</text>
        <text x="200" y="114" color="var(--accent)" fontWeight="bold">{due}</text>
        <Check x={294} y={118} at={1300} />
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
          <text x="170" y="25" textAnchor="middle" fontFamily="monospace">{order}</text>
          <Trace d="M170 34v24M170 46H67v12m103-12h103v12" at={100} />
        </g>
      )}
      {[steps[0], steps[2], steps[3]].map((label, i) => (
        <g key={label} transform={`translate(${27 + i * 103} ${automated ? 59 : 32}) rotate(${automated ? 0 : [-6, 3, -3][i]} 40 40)`}>
          <g className={styles.lift} style={delay(automated ? 480 : i * 430)}>
            <path d="M0 0H66L80 14V84H0Z" fill="var(--p)" />
            <path d="M66 0V14H80" fill="var(--pale)" />
            <text x="7" y="25" fontWeight="bold">{label}</text>
            <path d="M8 34H71M8 56H71M8 64H71M8 72H46" stroke="var(--line)" />
            <text
              className={styles.write}
              style={delay(automated ? 620 : i * 550 + 220)}
              x="8" y="49" fontFamily="monospace" fontSize="10" color="var(--accent)"
            >
              {order}
            </text>
            {automated && <Check x={71} y={76} at={1080} />}
          </g>
        </g>
      ))}
    </>
  );
}

function Inventory({ automated }: StoryProps) {
  return (
    <>
      <g transform={`translate(${automated ? 25 : 65} 30)`}>
        <rect width="144" height="96" rx="4" fill="var(--p)" />
        <path d="M0 21h144M14 10h6" stroke="var(--line)" />
        <text x="72" y="14" fontSize="9.5" textAnchor="middle" letterSpacing=".8">BRTVA VENTILA</text>
        {Array.from({ length: 9 }, (_, i) => (
          <g key={i} transform={`translate(${21 + (i % 5) * 25} ${43 + Math.floor(i / 5) * 28})`}>
            <circle r="10" fill="var(--pale)" />
            <circle r="6" fill="var(--p)" />
            {!automated && <Trace d="M-5 13H5" at={i * 160} width={2.2} />}
          </g>
        ))}
        <path d="M116 89h14" stroke="var(--line)" />
      </g>
      {automated ? (
        <g className={styles.lift} style={delay(240)}>
          <rect x="199" y="31" width="114" height="94" rx="4" fill="var(--p)" />
          <text x="256" y="52" textAnchor="middle" fontSize="10">STANJE ZALIHE</text>
          <path d="M200 62H312" stroke="var(--line)" />
          <text x="214" y="92" fontSize="19">12</text>
          <Trace d="M243 86h27l-5-5m5 5-5 5" at={630} />
          <text className={styles.lift} style={delay(1080)} x="281" y="93" fontSize="21" fontWeight="bold" color="var(--accent)">9</text>
          <text className={styles.lift} style={delay(570)} x="256" y="114" textAnchor="middle" fontSize="10" color="var(--accent)">−3 na nalogu</text>
        </g>
      ) : (
        <g transform="rotate(7 242 87)">
          <rect x="191" y="52" width="91" height="68" fill="var(--p)" />
          <path d="M200 73h72M200 99h72" stroke="var(--line)" />
          <text x="201" y="66" fontSize="9">PREBROJENO</text>
          <path
            className={styles.trace}
            style={{ animationDuration: "1580ms" }}
            pathLength={1}
            d="M202 82v12m6-12v12m6-12v12m6-12v12m-21-1 25-10m6-1v12m6-12v12m6-12v12m6-12v12"
          />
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
        {Array.from({ length: 30 }, (_, i) => (
          <text
            key={i}
            x={16 + ((i + 2) % 7) * 18.5}
            y={40 + Math.floor((i + 2) / 7) * 13}
            textAnchor="middle"
            color={i === 14 ? "var(--accent)" : undefined}
            fontWeight={i === 14 ? 800 : 400}
            fontSize="9"
          >
            {i + 1}
          </text>
        ))}
        {automated ? (
          <circle className={styles.trace} style={delay(240)} pathLength={1} cx="53" cy="63" r="8.1" stroke="var(--accent)" strokeWidth="2" />
        ) : (
          ["Kolovoz", "Srpanj"].map((month, i) => (
            <g key={month} className={styles.flip} style={delay(i === 0 ? 760 : 80)}>
              <path d="M0 0H143V100H0Z" fill="var(--p)" />
              <path d="M0 27H143M13 47H130M13 64H130M13 81H130" stroke="var(--line)" />
              <text x="71" y="18" textAnchor="middle">{month}</text>
            </g>
          ))
        )}
      </g>
      {automated && (
        <>
          <Trace d="M186 82h25l-5-5m5 5-5 5" at={680} />
          <g className={styles.lift} style={delay(1020)}>
            <rect x="222" y="55" width="79" height="55" rx="3" fill="var(--p)" />
            <path d="M223 57l38 29 39-29M223 108l27-30m49 30-27-30" stroke="var(--accent)" />
            <Check x={296} y={106} at={1350} />
          </g>
        </>
      )}
    </>
  );
}
