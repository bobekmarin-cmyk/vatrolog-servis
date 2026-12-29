"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { REPORT_BRAND, REPORT_LINE, REPORT_MUTED } from "@/components/reportChartPalette";

export default function ServicerMonthlyChart({
  rows,
}: {
  rows: Array<{ label: string; count: number }>;
}) {
  if (rows.length === 0) return null;
  return (
    <div className="h-[220px] w-full px-4 pb-2">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={rows}>
          <CartesianGrid strokeDasharray="3 3" stroke={REPORT_LINE} />
          <XAxis dataKey="label" tick={{ fontSize: 11, fill: REPORT_MUTED }} />
          <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: REPORT_MUTED }} />
          <Tooltip />
          <Bar dataKey="count" name="Servisirano" fill={REPORT_BRAND} radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
