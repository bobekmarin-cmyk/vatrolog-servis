import { due, hotel, items, order, steps } from "./data";
import styles from "./Workflow.module.css";

const deliveries = [
  {
    title: "Izvršene usluge",
    top: 262,
    rows: [
      ["—", "Periodični pregled P9+", "2 kom"],
      ["—", "Periodični pregled CO₂-5", "2 kom"],
      ["—", "Periodični pregled S6", "2 kom"],
      ["—", "Periodični pregled FX6", "1 kom"],
      ["—", "Periodični pregled P6", "1 kom"],
      ["—", "Unutarnji pregled CO₂-5", "1 kom"],
      ["—", "Unutarnji pregled FX6", "1 kom"],
    ],
  },
  {
    title: "Ugrađeni dijelovi",
    top: 560,
    rows: [
      ["VT0400", "Brtva ventila", "3 kom"],
      ["ZT1500", "Brtva zatvarača", "2 kom"],
      ["OS1020", "Osigurač", "1 kom"],
    ],
  },
  {
    title: "Servisne naljepnice",
    top: 742,
    rows: [
      ["—", "Naljepnica periodičnog pregleda PASTOR TVA", "5 kom"],
      ["—", "Naljepnica periodičnog pregleda KLALEDA", "3 kom"],
      ["—", "Naljepnica mase aparata KLALEDA CO₂", "2 kom"],
    ],
  },
];

function DeliveryTables() {
  return deliveries.map(({ title, top, rows }, i) => (
    <g key={title} transform={`translate(0 ${top})`}>
      <text x="34" y="0" fontWeight="700" fontSize="14">{title.toUpperCase()}</text>
      <path d="M34 11H760M34 37H760" stroke="var(--line)" />
      <g fontWeight="bold" fill="var(--g)" fontSize="10.5">
        <text x="43" y="28">ŠIFRA</text>
        <text x="163" y="28">{i === 0 ? "USLUGA" : "NAZIV"}</text>
        <text x="747" y="28" textAnchor="end">KOLIČINA</text>
      </g>
      {rows.map(([code, line, qty], j) => (
        <g key={line} transform={`translate(0 ${38 + 29 * j})`}>
          <rect x="34" width="726" height="29" fill={j % 2 ? "var(--base)" : "var(--p)"} />
          <path d="M34 28H760" stroke="var(--line)" strokeWidth=".6" />
          <text x="43" y="19" fill="var(--g)">{code}</text>
          <text x="163" y="19" fontWeight="600">{line}</text>
          <text x="747" y="19" textAnchor="end">{qty}</text>
        </g>
      ))}
    </g>
  ));
}

const receiptColumns = [
  ["R.br.", 40], ["Proizvođač", 92], ["Tip", 233], ["Interni br.", 309],
  ["Tvornički broj", 420], ["Godina", 554], ["Lokacija", 634],
] as const;

const registerColumns = [
  ["R.br.", 39], ["Proizvođač", 80], ["Tip", 188], ["Interni br.", 247],
  ["Serijski", 335], ["God.", 406], ["Unut.", 457], ["Naljepnica", 511],
  ["Dijelovi", 608], ["Idući PP", 724], ["Idući UP", 801], ["Lokacija", 879],
  ["Datum", 987],
] as const;

function EquipmentTable({ register, idx, right, date }: {
  register: boolean;
  idx: number;
  right: number;
  date: string;
}) {
  const columns = register ? registerColumns : receiptColumns;
  const height = register ? 31 : 40;

  return (
    <g transform="translate(0 255)">
      <path d={`M34 0H${right}M34 30H${right}`} stroke="var(--line)" />
      {columns.map(([label, x]) => (
        <text key={label} x={x} y="19" fontWeight="bold" fill="var(--g)" fontSize="11">
          {label}
        </text>
      ))}
      {items.map((item, j) => {
        const selected = j === idx;
        const values = [
          j + 1, item.make, item.type, item.code, item.sn, item.year,
          ...(register
            ? [item.internal ? "DA" : "NE", item.label, item.part, due, `09/${item.up}`, item.place, date]
            : [item.place]),
        ];
        const background = register && item.internal ? "var(--blue)" : j % 2 ? "var(--base)" : "var(--p)";

        return (
          <g key={item.code} transform={`translate(0 ${31 + j * height})`}>
            <rect x="34" width={right - 34} height={height} fill={background} />
            <path d={`M34 ${height - 1}H${right}`} stroke="var(--line)" strokeWidth=".6" />
            {selected && <rect x="34" width="3" height={height - 1} fill="var(--r)" />}
            {columns.map(([label, x], k) => (
              <text
                key={label}
                x={x}
                y={register ? 20 : 25}
                fontSize={register ? 11.5 : 13}
                fontWeight={k === 2 || (selected && k === 3) ? "700" : "400"}
              >
                {values[k]}
              </text>
            ))}
          </g>
        );
      })}
      {register ? (
        <text x="34" y="302" fontSize="10.8" fill="var(--g)">
          PP = periodični pregled　·　UP = unutarnji pregled　·　ST = stalni tlak　·　BO = bočica　·　Svijetloplavi retci = obavljen unutarnji pregled
        </text>
      ) : (
        <text x={right} y="388" textAnchor="end" fontWeight="700" fontSize="16">
          Ukupno primljeno: {items.length} aparata
        </text>
      )}
    </g>
  );
}

type DocumentPageProps = {
  kind: number;
  idx: number;
  who: string;
  crop?: boolean;
};

export default function DocumentPage({ kind, idx, who, crop = false }: DocumentPageProps) {
  const register = kind === 2;
  const delivery = kind === 3;
  // Keep the same print coordinates in both views. The frame shows only the top 8:5 slice.
  const width = register ? 1120 : 794;
  const height = register ? 792 : 1123;
  const right = width - 34;
  const mid = Math.round(width * 0.55);
  const received = "10.09.2026.";
  const date = kind === 0 ? received : "15.09.2026.";
  const details = [
    ["Broj naloga", order],
    [register ? "Datum upisnika" : delivery ? "Datum otpremnice" : "Datum primitka na servis", date],
  ];
  if (delivery) details.push(["Datum primitka na servis", received]);
  const signatures = delivery
    ? ["Preuzeo kupac"]
    : [`Pripremio serviser: ${who}`, kind === 0 ? "Predao kupac" : "Preuzeo kupac"];

  return (
    <svg
      className={styles.document}
      viewBox={`0 0 ${width} ${crop ? width * 5 / 8 : height}`}
      role="img"
      aria-label={`${crop ? "Isječak: " : ""}${steps[kind]}, demo nalog ${order}, ${hotel}, osam aparata`}
      fill="var(--k)"
      fontFamily="Arial,sans-serif"
      fontSize="12"
    >
      <rect width={width} height={height} fill="var(--p)" />
      <text x="34" y="41" fontWeight="bold" fontSize="19">Moj Servis d.o.o.</text>
      <g fill="var(--g)" fontSize="11">
        <text x="34" y="58">Ulica servisa 1, 10000 Zagreb</text>
        <text x="34" y="73">OIB: 00000000000 · IBAN: HR00 0000 0000 0000 0000 0</text>
        <text x="34" y="88">Mail: servis@example.com</text>
      </g>
      <text x={right} y="55" textAnchor="end" fontSize="29" letterSpacing="-1.3" fontWeight="bold">
        Vatro<tspan fill="var(--a)">Log</tspan>
      </text>
      <path d={`M34 104H${right}`} stroke="var(--line)" />
      <text x="34" y="133" fontSize="11" fill="var(--g)" letterSpacing="1.5" fontWeight="700">
        KUPAC
      </text>
      <path d={`M34 143h45M${mid} 161h55`} stroke="var(--r)" strokeWidth="2" />
      <text x="34" y="170" fontSize="23" fontWeight="bold">{hotel}</text>
      <text x="34" y="190">OIB: 00000000000</text>
      <text x="34" y="206">Obala 12, 21000 Split</text>
      <text x="34" y="222" fill="var(--g)">Kontakt osoba: Recepcija</text>
      <text x={mid} y="137" fontSize="26" fontWeight="bold">{steps[kind]}</text>
      {register && (
        <text x={mid} y="153" fontSize="10.5" letterSpacing=".7" fill="var(--g)">
          EVIDENCIJA IZVRŠENOG PREGLEDA VATROGASNIH APARATA
        </text>
      )}
      {details.map(([label, value], i) => (
        <g key={label}>
          <text x={mid} y={183 + i * 20} fill="var(--g)">{label}</text>
          <text x={right} y={183 + i * 20} textAnchor="end" fontWeight="bold">{value}</text>
        </g>
      ))}
      {delivery
        ? <DeliveryTables />
        : <EquipmentTable register={register} idx={idx} right={right} date={date} />}
      {signatures.map((label, j) => (
        <g key={label} transform={`translate(${right - 235 - (!delivery && j === 0 ? 268 : 0)} ${height - 130})`}>
          <text fontWeight="bold" fill="var(--g)" fontSize="11">{label}</text>
          <path d="M0 38h235" stroke="var(--g)" />
          <text y="55" x="117" textAnchor="middle" fill="var(--g)" fontSize="10">Potpis i pečat</text>
        </g>
      ))}
      <path d={`M34 ${height - 45}H${right}`} stroke="var(--line)" />
      <g fontSize="10.5">
        <text x="34" y={height - 24} fill="var(--g)">
          Radionica · {delivery ? "OT 01-260001" : order} · Demonstracijski podaci
        </text>
        <text x={width / 2} y={height - 24} textAnchor="middle" fontWeight="700">
          Vatro<tspan fill="var(--a)">Log</tspan>
        </text>
        <text x={right} y={height - 24} textAnchor="end">1 / 1</text>
      </g>
    </svg>
  );
}
