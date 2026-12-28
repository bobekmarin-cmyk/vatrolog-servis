import styles from "./Hero.module.css";

// Precomputed from QRCode.create(item.code) in items order, without bundling
// the QR encoder. Each row is a 21-bit mask; keep the four-module quiet zone.
const tagPaths = [
  [
    2084479, 1066305, 1531229, 1530461, 1531741, 1071425, 2086271,
    4864, 1557884, 1943853, 879257, 400440, 159388, 5060,
    2084196, 1072069, 1529132, 1531168, 1529492, 1067062, 2085524,
  ],
  [
    2083199, 1067585, 1528413, 1528925, 1530717, 1069377, 2086271,
    7936, 1556860, 369965, 1262233, 1390648, 294556, 7108,
    2084196, 1072069, 1528096, 1528100, 1529492, 1066038, 2088596,
  ],
  [
    2087551, 1068353, 1528669, 1527389, 1526109, 1070145, 2086271,
    512, 1336101, 1449993, 444482, 1679644, 1435719, 6880,
    2088895, 1067745, 1526779, 1525764, 1527887, 1067282, 2086991,
  ],
  [
    2082175, 1066305, 1530461, 1528157, 1530717, 1071425, 2086271,
    4864, 1556860, 824621, 1002137, 1190968, 552604, 6084,
    2083172, 1073093, 1528104, 1529124, 1530516, 1068086, 2087572,
  ],
  [
    2080895, 1067841, 1531229, 1528413, 1531741, 1070401, 2086271,
    5888, 1557884, 858413, 1537689, 834616, 1330844, 8132,
    2084196, 1071045, 1531176, 1529120, 1530516, 1067062, 2087572,
  ],
  [
    2085503, 1065281, 1526109, 1529693, 1530717, 1071425, 2086271,
    7168, 1145337, 472526, 458117, 1027876, 1275519, 6951,
    2087544, 1067217, 1531335, 1527239, 1526152, 1065770, 2087543,
  ],
  [
    2086783, 1068865, 1527389, 1528925, 1531741, 1070401, 2086271,
    6144, 1146361, 440782, 2015621, 1130276, 1005183, 4903,
    2088568, 1065169, 1528263, 1527235, 1526152, 1066794, 2087543,
  ],
  [
    2088575, 1068609, 1524061, 1528413, 1530717, 1069377, 2086271,
    4096, 1145337, 918990, 1766789, 572196, 2057855, 5927,
    2088568, 1068241, 1531343, 1526215, 1525128, 1067818, 2088567,
  ],
].map((rows) => rows.map((row, y) =>
  Array.from({ length: 21 }, (_, x) =>
    row & (1 << (20 - x)) ? `M${4 + x} ${4 + y}h1v1h-1Z` : "",
  ).join(""),
).join(""));

export function QR({ idx }: { idx: number }) {
  return (
    <svg viewBox="0 0 29 29" aria-hidden="true" shapeRendering="crispEdges">
      <rect width="29" height="29" fill="var(--p)" />
      <path d={tagPaths[idx]} fill="var(--k)" />
    </svg>
  );
}

const illustration = {
  viewBox: "0 0 540 430",
  stroke: "var(--k)",
  strokeWidth: 2.4,
  fill: "var(--p)",
  strokeLinejoin: "round",
} as const;

function Klaleda() {
  return (
    <svg className={styles.tankRight} {...illustration}>
      <g transform="rotate(5 377 236)">
        <path d="M409 83Q493 60 486 166" fill="none" strokeWidth="15" />
        <path d="M410 80Q489 64 482 168" stroke="var(--p)" opacity=".6" fill="none" strokeWidth="1.7" />
        <path d="M476 138h20v27h-20z" />
        <path d="M481 138v27m10-27v27M476 146h20m-20 8h20" />
        <path d="M475 164h22l-1 56q15 6 19 33l15 101q-41 12-84 1l10-105q3-22 20-30Z" fill="var(--k)" />
        <path d="M482 171v46m-6 14q-11 7-12 29l-8 86M451 350q34 7 72-1" fill="none" stroke="var(--p)" strokeWidth="2" />
        {Array.from({ length: 6 }, (_, j) => (
          <path key={j} d={`M478 ${174 + j * 7}h15`} stroke="var(--p)" strokeWidth="1" />
        ))}

        <path d="M373 67L353 46l-100 9q1-12 13-15l101-10 18 30Z" fill="var(--k)" />
        <path d="M264 45l88-8" stroke="var(--p)" strokeWidth="1.5" />
        <path d="M378 58l20-32-106-16-33 7 101 23 2 17Z" fill="var(--r)" />
        <path d="M288 17l100 13-17 8Z" fill="url(#vl4H)" strokeWidth="1" />
        <path d="M355 52h31l5 18h20v26h-24v26h-34V93h-9V72h11Z" />
        <path d="M372 55h10v41h-10Z" fill="url(#vl4H)" />
        <circle cx="368" cy="62" r="5" />
        <path d="M402 68h16v30h-16zM345 106h48v19h-48z" fill="var(--k)" />
        <path d="M348 111h42m-42 8h42M408 72v22" stroke="var(--p)" strokeWidth="1.3" />
        <circle cx="335" cy="68" r="12" fill="none" />
        <path d="M347 67h13m-13 4h13" />

        <path d="M287 467V205Q287 155 340 135V122H399V135Q450 155 450 205V467Z" fill="var(--r)" />
        <path d="M384 124v16q45 21 44 69v258h22V205q0-50-51-70v-11Z" fill="url(#vl4H)" stroke="none" />
        <path d="M302 451V207Q302 163 338 148" stroke="var(--p)" opacity=".73" strokeWidth="7" fill="none" />
        <path d="M310 403V207Q310 172 336 155" stroke="var(--p)" strokeWidth="1.6" fill="none" />
        <path d="M318 201q50-5 102 0v85H318Z" strokeWidth="1.5" />
        <g fill="var(--k)" stroke="none" fontFamily="Arial,sans-serif">
          <text x="327" y="218" fontSize="11" fontWeight="800" letterSpacing="1">KLALEDA</text>
          <text x="327" y="242" fontSize="22" fontWeight="900">CO₂-5</text>
          <path d="M327 249h84v2h-84zM327 256h20v20h-20z" />
          <text x="337" y="271" fill="var(--p)" textAnchor="middle" fontSize="14" fontWeight="800">B</text>
          <text x="410" y="271" textAnchor="end" fontSize="13" fontWeight="bold">5 kg</text>
        </g>
      </g>
    </svg>
  );
}

function Pastor() {
  return (
    <svg className={styles.tankLeft} {...illustration}>
      <g transform="rotate(-5 161 265)">
        <path d="M121 150Q15 125 41 283T19 448" fill="none" strokeWidth="23" />
        <path d="M122 145Q19 129 46 280T25 447" fill="none" stroke="var(--p)" opacity=".6" strokeWidth="2" />
        <path d="M96 133h37v29H96Z" />
        <path d="M102 133v29m6-29v29m7-29v29" />
        <path d="M145 121l13-40 117 10q13 2 19 17l-106-5-15 24Z" fill="var(--k)" />
        <path d="M167 88l105 9" stroke="var(--p)" strokeWidth="1.5" />
        <path d="M150 113l-26-38 91-26q29-10 66 1l-108 39 2 22Z" fill="var(--r)" />
        <path d="M137 78l105-28-84 33 5 10Z" fill="url(#vl4H)" strokeWidth="1.4" />
        <path d="M124 130h17v-25h39v24l13 5v24h-13v25h-43v-22h-13Z" />
        <path d="M165 106h11v24h12v27h-13v20h-10Z" fill="url(#vl4H)" />
        <circle cx="153" cy="115" r="5" />
        <circle cx="106" cy="107" r="13" fill="none" />
        <path d="M118 107h25m-25 4h25" />
        <path d="M125 178h67v19h-67z" fill="var(--k)" />
        <path d="M130 183h56m-56 8h56" stroke="var(--p)" strokeWidth="1.4" />

        <path d="M51 471V270Q51 217 124 204V195H194V205Q275 218 275 270V471Z" fill="var(--r)" />
        <path d="M180 197v14q70 14 69 66v195h26V270q0-52-81-65v-8Z" fill="url(#vl4H)" stroke="none" />
        <path d="M67 437V273Q67 230 124 215" stroke="var(--p)" opacity=".65" strokeWidth="8" fill="none" />
        <path d="M78 414V276Q78 240 120 222" stroke="var(--p)" strokeWidth="2" fill="none" />
        <path d="M52 261q107-15 222 0M52 266q107-15 222 0" fill="none" strokeWidth="1.5" />
        <path d="M95 280q66-6 134 0v81H95Z" strokeWidth="1.5" />
        <g fill="var(--k)" stroke="none" fontFamily="Arial,sans-serif">
          <text x="105" y="297" fontSize="12" fontWeight="800" letterSpacing="1">PASTOR TVA</text>
          <text x="105" y="323" fontSize="23" fontWeight="900">P9+</text>
          <text x="216" y="321" fontSize="13" fontWeight="700" textAnchor="end">9 kg</text>
          <path d="M105 328h113v2H105Z" />
          {["A", "B", "C"].map((letter, i) => (
            <g key={letter} transform={`translate(${105 + i * 39} 335)`}>
              <rect width="35" height="19" />
              <text x="17.5" y="14" textAnchor="middle" fontWeight="800" fontSize="13" fill="var(--p)">
                {letter}
              </text>
            </g>
          ))}
        </g>

        {/* Counter the cylinder tilt so the centre mark and needle point straight up. */}
        <g transform="rotate(5 145 150)">
          <circle cx="145" cy="150" r="32" fill="var(--k)" />
          <circle cx="145" cy="150" r="28" />
          <circle cx="145" cy="150" r="25" strokeWidth=".9" />
          <path d="M125 158a21 21 0 1 1 40 0" fill="none" stroke="var(--r)" strokeWidth="4" />
          <path d="M137 131q8-3 16 0" fill="none" strokeWidth="4" />
          {Array.from({ length: 25 }, (_, i) => (
            <path key={i} d={`M145 132v${i % 3 ? 2 : 5}`} transform={`rotate(${i * 10 - 120} 145 150)`} strokeWidth="1" />
          ))}
          <path className={styles.needle} d="M143.4 153L145 132L146.6 153Z" fill="var(--k)" strokeWidth="1" />
          <circle cx="145" cy="150" r="2.5" strokeWidth="1.3" />
          <text x="145" y="165" fontSize="8" fill="var(--k)" stroke="none" textAnchor="middle">bar</text>
        </g>
      </g>
    </svg>
  );
}

export default function Pair() {
  return (
    <div
      className={styles.plates}
      role="img"
      aria-label="Skice aparata PASTOR TVA P9+ s manometrom i KLALEDA CO₂-5 s crnom mlaznicom"
    >
      <svg className={styles.grid} viewBox="0 0 540 430">
        <defs>
          <pattern id="vl4H" width="4" height="4" patternTransform="rotate(24)" patternUnits="userSpaceOnUse">
            <path d="M0 0V4" stroke="var(--k)" strokeWidth="1.45" />
          </pattern>
          <pattern id="vl4D" width="13" height="13" patternUnits="userSpaceOnUse">
            <circle cx="2" cy="2" r="1" fill="var(--line)" />
          </pattern>
        </defs>
        <path d="M4 27H533V426H4Z" fill="url(#vl4D)" />
        <g stroke="var(--line)" fill="none">
          <path d="M5 28h16m-8-8v16M520 28h16m-8-8v16M5 412h16m-8-8v16M520 412h16m-8-8v16" />
          <path d="M15 143H520M164 34V402M377 22V401" strokeDasharray="9 4 2 4" />
          <circle cx="164" cy="143" r="91" strokeDasharray="4 4" />
        </g>
      </svg>
      <Klaleda />
      <Pastor />
      <svg {...illustration}>
        <path
          className={styles.strings}
          d="M94 114Q50 152 48 222M93 115Q85 153 48 222M392 83Q461 131 464 227M392 83Q433 153 464 227"
          fill="none"
          strokeWidth="1.8"
        />
      </svg>
    </div>
  );
}
