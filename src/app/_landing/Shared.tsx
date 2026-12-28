import { CalendarDays } from "lucide-react";
import { due, hotel, items } from "./data";

export function Logo() {
  return <span className="vl-logo">Vatro<span>Log</span></span>;
}

export function Rows({ list }: { list: string[][] }) {
  return (
    <dl className="vl-rows">
      {list.map(([key, value]) => (
        <div key={key}>
          <dt>{key}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Identity({ idx }: { idx: number }) {
  const item = items[idx];
  return (
    <>
      <Rows list={[
        ["Vlasnik", hotel],
        ["Lokacija", item.place],
        ["Tvornički broj", `${item.sn} / ${item.year}.`],
        ["Serijski broj naljepnice", item.label],
      ]} />
      <div className="vl-valid">
        <CalendarDays size={17} aria-hidden />
        Servis vrijedi do <strong>{due}</strong>
      </div>
    </>
  );
}

type TabsProps = {
  label: string;
  names: string[];
  value: number;
  set: (index: number) => void;
  numbered?: boolean;
};

export function Tabs({ names, value, set, label, numbered }: TabsProps) {
  return (
    <div className="vl-tabs" role="group" aria-label={label}>
      {names.map((name, index) => (
        <button
          key={name}
          type="button"
          aria-pressed={value === index}
          onClick={() => set(index)}
        >
          {numbered && <span aria-hidden>0{index + 1}</span>}
          {name}
        </button>
      ))}
    </div>
  );
}
