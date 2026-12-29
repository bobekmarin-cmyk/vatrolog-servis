"use client";

import { useMemo, useState } from "react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Cell,
} from "recharts";
import type { ValueType, NameType } from "recharts/types/component/DefaultTooltipContent";

export type DayData = {
  label: string;
  count: number;
  isToday: boolean;
};

export type WeekData = {
  label: string;
  count: number;
  isCurrent: boolean;
};

const BRAND = "#b41238";
const INK = "#1d1d1f";
const MUTED = "#55565c";
const LINE = "#dadadd";

function MultiLineTick({ x, y, payload }: { x: number; y: number; payload: { value: string } }) {
  const lines = payload.value.split("\n");
  return (
    <g transform={`translate(${x},${y})`}>
      <text textAnchor="middle" fontSize={11} fill={MUTED} fontFamily="IBM Plex Sans, Arial, sans-serif">
        <tspan x={0} dy={12} fontWeight={600} fill={INK}>
          {lines[0]}
        </tspan>
        <tspan x={0} dy={14} fontWeight={400} fill={MUTED}>
          {lines[1]}
        </tspan>
      </text>
    </g>
  );
}

type Mode = "day" | "week";

export default function WeeklyChart({
  daily,
  weekly,
}: {
  daily: DayData[];
  weekly: WeekData[];
}) {
  const [mode, setMode] = useState<Mode>("day");

  const tooltipFormatter = (value: ValueType | undefined): [string, string] => [
    `${typeof value === "number" ? value : Number(value ?? 0)} aparata`,
    "Servisirano",
  ];
  const labelFormatter = (label: unknown): string => String(label ?? "").replace("\n", " ");

  const data: { label: string; count: number }[] = useMemo(() => {
    const src = mode === "day" ? daily : weekly;
    return src.map((d) => ({ label: d.label, count: d.count }));
  }, [mode, daily, weekly]);
  const isEmpty = data.length === 0 || data.every((d) => d.count === 0);

  const cellFills = useMemo(() => {
    if (mode === "day") {
      return daily.map((d) => (d.isToday ? INK : BRAND));
    }
    return weekly.map((d) => (d.isCurrent ? INK : BRAND));
  }, [mode, daily, weekly]);

  return (
    <div className="space-y-3">
      <div
        className="inline-flex rounded-md border border-[#dadadd] bg-[#f6f6f5] p-0.5 text-xs font-medium"
        role="tablist"
        aria-label="Granularnost"
      >
        <button
          type="button"
          role="tab"
          aria-selected={mode === "day"}
          onClick={() => setMode("day")}
          className={[
            "rounded-[5px] px-3 py-1",
            mode === "day" ? "bg-white text-[#1d1d1f]" : "text-[#55565c] hover:text-[#1d1d1f]",
          ].join(" ")}
        >
          Po danu
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === "week"}
          onClick={() => setMode("week")}
          className={[
            "rounded-[5px] px-3 py-1",
            mode === "week" ? "bg-white text-[#1d1d1f]" : "text-[#55565c] hover:text-[#1d1d1f]",
          ].join(" ")}
        >
          Po tjednu
        </button>
      </div>

      {isEmpty ? (
        <div className="flex h-[240px] items-center justify-center rounded-md border border-dashed border-[#dadadd] text-xs text-[#55565c]">
          {mode === "day"
            ? "Još nema servisiranih aparata u zadnjih nekoliko dana."
            : "Još nema servisiranih aparata u prethodnim tjednima."}
        </div>
      ) : (
        <ResponsiveContainer width="100%" height={240}>
          <BarChart data={data} margin={{ top: 8, right: 8, left: -20, bottom: 20 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={LINE} />
            <XAxis
              dataKey="label"
              axisLine={false}
              tickLine={false}
              tick={(props) => <MultiLineTick {...(props as { x: number; y: number; payload: { value: string } })} />}
              interval={0}
            />
            <YAxis
              allowDecimals={false}
              tick={{ fontSize: 12, fill: MUTED, fontFamily: "IBM Plex Sans, Arial, sans-serif" }}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip
              contentStyle={{
                borderRadius: 6,
                fontSize: 13,
                border: `1px solid ${LINE}`,
                fontFamily: "IBM Plex Sans, Arial, sans-serif",
              }}
              formatter={tooltipFormatter as (value: ValueType | undefined, name: NameType | undefined) => [string, string]}
              labelFormatter={labelFormatter}
            />
            <Bar dataKey="count" radius={[3, 3, 0, 0]} maxBarSize={40}>
              {data.map((_, idx) => (
                <Cell key={idx} fill={cellFills[idx]} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      )}

      <div className="flex items-center gap-3 text-[11px] text-[#55565c]">
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-2 w-2 rounded-sm bg-[#b41238]" />
          {mode === "day" ? "Prethodni dani" : "Prethodni tjedni"}
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-2 w-2 rounded-sm bg-[#1d1d1f]" />
          {mode === "day" ? "Danas" : "Ovaj tjedan"}
        </span>
      </div>
    </div>
  );
}
