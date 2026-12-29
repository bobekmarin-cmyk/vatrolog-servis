import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import {
  CalendarClock,
  CalendarDays,
  CircleCheck,
  ClipboardList,
  Wrench,
} from "lucide-react";
import WorkOrderStatusBadge from "@/components/WorkOrderStatusBadge";
import { customerDisplayName } from "@/lib/customerDisplay";
import { APP_TIME_ZONE } from "@/lib/dateFormat";
import { todayStart, zagrebTodayKey } from "@/lib/servicerStatus";
import WeeklyChart, { type DayData, type WeekData } from "@/components/WeeklyChart";

const DAY_MS = 86_400_000;

function zagrebYmd(d: Date): { year: number; month: number; day: number; weekday: string } {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: APP_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
  }).formatToParts(d);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? "";
  return {
    year: Number(get("year")),
    month: Number(get("month")),
    day: Number(get("day")),
    weekday: get("weekday"),
  };
}

function startOfDay(d: Date) {
  return todayStart(d);
}
function endOfDay(d: Date) {
  return new Date(zagrebDayOffset(d, 1).getTime() - 1);
}

/** Pomakni zagrebački kalendarski dan, uključujući dane od 23 ili 25 sati. */
function zagrebDayOffset(d: Date, deltaDays: number): Date {
  const [year, month, day] = zagrebTodayKey(d).split("-").map(Number);
  return todayStart(new Date(Date.UTC(year, month - 1, day + deltaDays, 12, 0, 0)));
}

const DAY_NAMES: Record<string, string> = {
  Sun: "Ned",
  Mon: "Pon",
  Tue: "Uto",
  Wed: "Sri",
  Thu: "Čet",
  Fri: "Pet",
  Sat: "Sub",
};

function dayLabel(d: Date) {
  const p = zagrebYmd(d);
  return `${DAY_NAMES[p.weekday] ?? p.weekday}\n${p.day}.${p.month}.`;
}

/** Ponedjeljak kao prvi dan tjedna (ISO). */
function startOfISOWeek(d: Date): Date {
  const key = zagrebTodayKey(d);
  const [year, month, day] = key.split("-").map(Number);
  const utcNoon = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
  const weekday = utcNoon.getUTCDay(); // 0=Sun..6=Sat, podne UTC je isti kalendarski dan u Zagrebu
  const diff = weekday === 0 ? -6 : 1 - weekday;
  utcNoon.setUTCDate(utcNoon.getUTCDate() + diff);
  return todayStart(utcNoon);
}

function isoWeekNumber(date: Date): number {
  const p = zagrebYmd(date);
  const d = new Date(Date.UTC(p.year, p.month - 1, p.day));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil(((d.getTime() - yearStart.getTime()) / DAY_MS + 1) / 7);
}

const HR_SHORT_DATE = new Intl.DateTimeFormat("hr-HR", {
  timeZone: APP_TIME_ZONE,
  day: "numeric",
  month: "numeric",
});

type DueTone = "overdue" | "today" | "soon" | "later";

function relativeDueLabel(due: Date, todayStart: Date): { text: string; tone: DueTone } {
  const dueStart = startOfDay(due);
  const diffDays = Math.round((dueStart.getTime() - todayStart.getTime()) / DAY_MS);
  if (diffDays < 0) return { text: `Kasni ${Math.abs(diffDays)} d`, tone: "overdue" };
  if (diffDays === 0) return { text: "Danas", tone: "today" };
  if (diffDays === 1) return { text: "Sutra", tone: "soon" };
  if (diffDays <= 3) return { text: `Za ${diffDays} d`, tone: "soon" };
  return { text: `Za ${diffDays} d`, tone: "later" };
}

const DUE_TONE_CLASSES: Record<DueTone, string> = {
  overdue: "bg-[#fff2f4] text-[#b41238]",
  today: "bg-amber-50 text-amber-800",
  soon: "bg-amber-50 text-amber-800",
  later: "bg-[#f6f6f5] text-[#55565c]",
};

function MetricLink({
  href,
  label,
  value,
  icon: Icon,
  valueClass,
}: {
  href: string;
  label: string;
  value: number;
  icon: typeof Wrench;
  valueClass: string;
}) {
  return (
    <Link
      href={href}
      className="surface flex items-center gap-3 px-4 py-3 hover:bg-[#f6f6f5]"
    >
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-[#dadadd] bg-white text-[#55565c]">
        <Icon size={16} strokeWidth={1.75} aria-hidden />
      </span>
      <span className="min-w-0">
        <span className="block text-xs text-[#55565c]">{label}</span>
        <span className={`block text-2xl font-semibold tabular-nums leading-tight ${valueClass}`}>{value}</span>
      </span>
    </Link>
  );
}

const HISTORY_DAYS = 84; // ~12 tjedana
const WEEKS_TO_SHOW = 8;

export default async function DashboardPage() {
  const session = await getSession();
  if (!session) redirect("/login");

  const now = new Date();
  const todayStartAt = startOfDay(now);
  const todayEnd = endOfDay(now);
  const tomorrowDate = zagrebDayOffset(now, 1);
  const tomorrowEnd = endOfDay(tomorrowDate);

  const activeOrders = await prisma.workOrder.findMany({
    where: {
      companyId: session.companyId,
      status: { in: ["DRAFT", "IN_PROGRESS"] },
      lockedAt: null,
    },
    orderBy: { createdAt: "desc" },
    include: {
      customer: true,
      department: { select: { name: true } },
      items: { select: { id: true, servicedAt: true, isPlaceholder: true } },
    },
  });

  const totalWorkOrdersCount = await prisma.workOrder.count({
    where: { companyId: session.companyId },
  });

  const allItems = activeOrders.flatMap((o) => o.items);
  const remainingCount = allItems.filter((i) => !i.servicedAt).length;

  const todayDueItems = await prisma.workOrderItem.count({
    where: {
      companyId: session.companyId,
      servicedAt: null,
      isPlaceholder: false,
      workOrder: {
        status: { in: ["DRAFT", "IN_PROGRESS"] },
        lockedAt: null,
        dueAt: { lte: todayEnd },
      },
    },
  });

  const tomorrowDueItems = await prisma.workOrderItem.count({
    where: {
      companyId: session.companyId,
      servicedAt: null,
      isPlaceholder: false,
      workOrder: {
        status: { in: ["DRAFT", "IN_PROGRESS"] },
        lockedAt: null,
        dueAt: { gt: todayEnd, lte: tomorrowEnd },
      },
    },
  });

  // Povijest servisiranja za graf (zadnja 84 dana ~ 12 tjedana)
  const historyStart = startOfDay(new Date(now.getTime() - HISTORY_DAYS * DAY_MS));

  const historyItems = await prisma.workOrderItem.findMany({
    where: {
      companyId: session.companyId,
      servicedAt: { gte: historyStart, lte: todayEnd },
    },
    select: { servicedAt: true },
  });

  // Po danu: bucket po danu, uzmi zadnjih 7 dana sa count > 0
  const dailyBuckets = new Map<number, number>();
  for (const it of historyItems) {
    if (!it.servicedAt) continue;
    const k = startOfDay(it.servicedAt).getTime();
    dailyBuckets.set(k, (dailyBuckets.get(k) ?? 0) + 1);
  }
  const dailyChart: DayData[] = [];
  let cursorDay = todayStartAt;
  while (dailyChart.length < 7 && cursorDay.getTime() >= historyStart.getTime()) {
    const key = cursorDay.getTime();
    const count = dailyBuckets.get(key) ?? 0;
    if (count > 0) {
      dailyChart.unshift({
        label: dayLabel(cursorDay),
        count,
        isToday: key === todayStartAt.getTime(),
      });
    }
    cursorDay = zagrebDayOffset(cursorDay, -1);
  }

  // Po tjednu: zadnjih 8 ISO tjedana (Pon–Ned), uvijek prikaži sve
  const thisWeekStart = startOfISOWeek(now);
  const weeklyChart: WeekData[] = [];
  for (let i = WEEKS_TO_SHOW - 1; i >= 0; i--) {
    const wStart = zagrebDayOffset(thisWeekStart, -i * 7);
    const wEnd = new Date(zagrebDayOffset(wStart, 7).getTime() - 1);
    const count = historyItems.filter((it) => {
      const t = it.servicedAt!.getTime();
      return t >= wStart.getTime() && t <= wEnd.getTime();
    }).length;
    weeklyChart.push({
      label: `${zagrebYmd(wStart).day}.${zagrebYmd(wStart).month}.\nTj. ${isoWeekNumber(wStart)}`,
      count,
      isCurrent: wStart.getTime() === thisWeekStart.getTime(),
    });
  }

  const todayServiced = dailyBuckets.get(todayStartAt.getTime()) ?? 0;

  const upcomingDueOrders = await prisma.workOrder.findMany({
    where: {
      companyId: session.companyId,
      status: { in: ["DRAFT", "IN_PROGRESS"] },
      lockedAt: null,
      dueAt: { not: null },
    },
    orderBy: { dueAt: "asc" },
    take: 5,
    include: {
      customer: true,
      department: { select: { name: true } },
      items: { select: { id: true, servicedAt: true, isPlaceholder: true } },
    },
  });

  const ordersForList = activeOrders.map((o) => {
    const total = o.items.length;
    const serviced = o.items.filter((i) => i.servicedAt).length;
    const remaining = total - serviced;
    return { ...o, total, serviced, remaining };
  });

  return (
    <main className="space-y-5">
      <section className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="h1 text-2xl">Dashboard</h1>
          <p className="mt-1 text-sm text-[#55565c]">Otvoreni nalozi, rokovi i servisirani aparati.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link className="btn btn-outline px-3 text-sm" href="/work-orders">
            Svi nalozi
          </Link>
          <Link className="btn btn-outline px-3 text-sm" href="/reports/monthly">
            Plan servisa
          </Link>
          <Link className="btn btn-primary px-3 text-sm" href="/work-orders/new">
            Novi radni nalog
          </Link>
        </div>
      </section>

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MetricLink
          href="/work-orders"
          label="Preostalo"
          value={remainingCount}
          icon={Wrench}
          valueClass="text-[#1d1d1f]"
        />
        <MetricLink
          href="/work-orders"
          label="Kasni ili dospijeva danas"
          value={todayDueItems}
          icon={CalendarClock}
          valueClass={todayDueItems > 0 ? "text-[#b41238]" : "text-[#1d1d1f]"}
        />
        <MetricLink
          href="/work-orders"
          label="Sutra"
          value={tomorrowDueItems}
          icon={CalendarDays}
          valueClass={tomorrowDueItems > 0 ? "text-amber-800" : "text-[#1d1d1f]"}
        />
        <MetricLink
          href="/work-orders"
          label="Servisirano danas"
          value={todayServiced}
          icon={CircleCheck}
          valueClass={todayServiced > 0 ? "text-emerald-700" : "text-[#1d1d1f]"}
        />
      </section>

      <div className="grid gap-4 lg:grid-cols-5">
        <section className="surface lg:col-span-3">
          <div className="surface-header pb-3">
            <div>
              <h2 className="text-sm font-semibold text-[#1d1d1f]">Otvoreni nalozi</h2>
              <p className="text-xs text-[#55565c]">
                {activeOrders.length === 0 && totalWorkOrdersCount > 0 ? (
                  <>Riješili ste sve aktivne naloge — otvorite novi kad zatreba.</>
                ) : (
                  <>{activeOrders.length} aktivnih radnih naloga</>
                )}
              </p>
            </div>
            <Link className="text-xs font-medium text-[#b41238] hover:underline" href="/work-orders">
              Svi nalozi
            </Link>
          </div>
          <div className="h-px bg-[#dadadd]" />
          <div className="max-h-[420px] divide-y divide-[#dadadd] overflow-y-auto">
            {ordersForList.map((o) => {
              const orderPct = o.total > 0 ? Math.round((o.serviced / o.total) * 100) : 0;
              const allDone = o.remaining === 0 && o.total > 0;
              return (
                <Link
                  key={o.id}
                  href={`/work-orders/${o.id}`}
                  className="group flex items-center gap-3 px-4 py-2.5 hover:bg-[#f6f6f5]"
                >
                  <span className="shrink-0 font-mono text-xs text-[#55565c]">{o.orderNumber}</span>
                  <WorkOrderStatusBadge status={o.status} />
                  <span className="min-w-0 flex-1 truncate text-sm font-medium text-[#1d1d1f]">
                    {customerDisplayName(o.customer)}
                    {o.department?.name ? (
                      <span className="text-[#55565c]"> · {o.department.name}</span>
                    ) : null}
                  </span>
                  <span
                    className={`shrink-0 tabular-nums text-sm font-semibold ${allDone ? "text-emerald-700" : "text-[#1d1d1f]"}`}
                  >
                    {o.serviced}/{o.total}
                  </span>
                  <div className="hidden w-20 shrink-0 sm:block">
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#ececeb]">
                      <div
                        className={`h-1.5 rounded-full ${allDone ? "bg-emerald-600" : "bg-[#b41238]"}`}
                        style={{ width: `${orderPct}%` }}
                      />
                    </div>
                  </div>
                </Link>
              );
            })}
            {activeOrders.length === 0 && (
              <div className="px-4 py-10 text-center">
                <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-md border border-[#dadadd] text-[#55565c]">
                  <ClipboardList size={18} strokeWidth={1.75} aria-hidden />
                </div>
                {totalWorkOrdersCount > 0 ? (
                  <>
                    <div className="text-sm font-semibold text-[#1d1d1f]">Riješili ste sve aktivne naloge.</div>
                    <p className="mt-1 text-xs text-[#55565c]">
                      Trenutačno ništa nije u radu — otvorite novi radni nalog kad zatreba, ili pogledajte popis.
                    </p>
                    <div className="mt-4 flex flex-col justify-center gap-2 sm:flex-row">
                      <Link className="btn btn-outline px-3 text-sm" href="/work-orders">
                        Svi nalozi
                      </Link>
                      <Link className="btn btn-primary px-3 text-sm" href="/work-orders/new">
                        Novi radni nalog
                      </Link>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="text-sm font-semibold text-[#1d1d1f]">Još nema otvorenih naloga.</div>
                    <p className="mt-1 text-xs text-[#55565c]">
                      Za početak dodajte prvog kupca ili odmah otvorite radni nalog.
                    </p>
                    <div className="mt-4 flex flex-col justify-center gap-2 sm:flex-row">
                      <Link className="btn btn-outline px-3 text-sm" href="/customers/new">
                        Dodaj prvog kupca
                      </Link>
                      <Link className="btn btn-primary px-3 text-sm" href="/work-orders/new">
                        Otvori prvi nalog
                      </Link>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        </section>

        <section className="surface lg:col-span-2">
          <div className="surface-header pb-3">
            <div>
              <h2 className="text-sm font-semibold text-[#1d1d1f]">Nadolazeći rokovi</h2>
              <p className="text-xs text-[#55565c]">Sljedećih 5 naloga po roku</p>
            </div>
            <Link className="text-xs font-medium text-[#b41238] hover:underline" href="/work-orders">
              Svi nalozi
            </Link>
          </div>
          <div className="h-px bg-[#dadadd]" />
          {upcomingDueOrders.length === 0 ? (
            <div className="px-4 py-8 text-center text-xs text-[#55565c]">
              Nema naloga s postavljenim rokom.
            </div>
          ) : (
            <ul className="divide-y divide-[#dadadd]">
              {upcomingDueOrders.map((o) => {
                const due = o.dueAt as Date;
                const rel = relativeDueLabel(due, todayStartAt);
                const servicedItems = o.items.filter((i) => i.servicedAt).length;
                const remainingItems = o.items.length - servicedItems;
                return (
                  <li key={o.id}>
                    <Link
                      href={`/work-orders/${o.id}`}
                      className="flex items-center gap-3 px-4 py-2.5 hover:bg-[#f6f6f5]"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-medium text-[#1d1d1f]">
                          {customerDisplayName(o.customer)}
                          {o.department?.name ? (
                            <span className="text-[#55565c]"> · {o.department.name}</span>
                          ) : null}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[#55565c]">
                          <span className="font-mono">{o.orderNumber}</span>
                          <span>{HR_SHORT_DATE.format(due)}</span>
                          <span>
                            <b className="tabular-nums text-[#1d1d1f]">{remainingItems}</b>{" "}
                            {remainingItems === 1 ? "aparat" : "aparata"} za servis
                          </span>
                        </div>
                      </div>
                      <span
                        className={[
                          "shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold",
                          DUE_TONE_CLASSES[rel.tone],
                        ].join(" ")}
                      >
                        {rel.text}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      <section className="surface p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-[#1d1d1f]">Servisirano</h2>
            <p className="text-xs text-[#55565c]">
              Po danu: zadnjih 7 aktivnih dana · Po tjednu: zadnjih {WEEKS_TO_SHOW} tjedana
            </p>
          </div>
          <div className="text-right">
            <div className="text-[11px] text-[#55565c]">Danas</div>
            <div className="text-sm font-semibold tabular-nums text-[#1d1d1f]">{todayServiced}</div>
          </div>
        </div>
        <div className="mt-3">
          <WeeklyChart daily={dailyChart} weekly={weeklyChart} />
        </div>
      </section>
    </main>
  );
}
