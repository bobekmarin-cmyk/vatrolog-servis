export function HeroMock() {
  const rows = [
    {
      id: "26-05-001",
      date: "13.05.2026.",
      customer: "Dječji vrtić Bubamara",
      location: "Radionica",
      progress: "10/10",
      progressPct: 100,
      status: "Zatvoren nalog",
      tone: "emerald",
    },
    {
      id: "26-05-002",
      date: "13.05.2026.",
      customer: "Hotel Adriatic",
      location: "Vozilo 1",
      progress: "4/7",
      progressPct: 57,
      status: "Servis u tijeku",
      tone: "red",
    },
    {
      id: "26-05-003",
      date: "12.05.2026.",
      customer: "OŠ Antuna Mihanovića",
      location: "Vozilo 2",
      progress: "22/22",
      progressPct: 100,
      status: "Zatvoren nalog",
      tone: "emerald",
    },
    {
      id: "26-05-004",
      date: "12.05.2026.",
      customer: "Dom zdravlja Split",
      location: "Radionica",
      progress: "9/18",
      progressPct: 50,
      status: "Servis u tijeku",
      tone: "red",
    },
    {
      id: "26-05-005",
      date: "11.05.2026.",
      customer: "HŠ Nastavni centar",
      location: "Vozilo 1",
      progress: "45/45",
      progressPct: 100,
      status: "Zatvoren nalog",
      tone: "emerald",
    },
  ] as const;

  const toneCls = {
    emerald: "bg-emerald-50 text-emerald-700",
    red: "bg-red-50 text-red-700",
  };

  const menuItems = [
    ["Dashboard"],
    ["Radni nalozi", "Skladište dijelova", "Skladište naljepnica"],
    ["Kupci", "Aparati"],
    ["Plan servisa", "Izvještaji"],
    ["Postavke"],
  ];

  return (
    <div className="grid grid-cols-12 gap-3 p-4 text-[9px] sm:text-[10px] xl:text-[11px]">
      <aside className="col-span-3 hidden rounded-xl bg-slate-900 p-3 text-slate-200 sm:block">
        <div className="mb-3 px-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
          Izbornik
        </div>
        <nav className="space-y-2">
          {menuItems.map((group) => (
            <ul
              key={group.join("-")}
              className="space-y-1 border-b border-white/10 pb-2 last:border-b-0 last:pb-0"
            >
              {group.map((item) => (
                <li
                  key={item}
                  className={`rounded-md px-2 py-1.5 ${
                    item === "Radni nalozi" ? "bg-white/10 text-white" : "text-slate-300"
                  }`}
                >
                  {item}
                </li>
              ))}
            </ul>
          ))}
        </nav>
      </aside>

      <div className="col-span-12 space-y-3 sm:col-span-9">
        <div className="grid grid-cols-3 gap-2">
          {[
            { label: "Otvoreni nalozi", value: "10" },
            { label: "Potrebno servisirati danas", value: "22" },
          ].map((kpi) => (
            <div
              key={kpi.label}
              className="rounded-lg border border-slate-200 bg-white p-2.5"
            >
              <div className="text-[10px] text-slate-500">{kpi.label}</div>
              <div className="mt-0.5 text-lg font-bold text-slate-900">{kpi.value}</div>
            </div>
          ))}
          <div className="rounded-lg border border-slate-200 bg-white p-2.5">
            <div className="text-[10px] text-slate-500">Progres ovaj mjesec</div>
            <div className="mt-0.5 flex items-baseline justify-between gap-2">
              <span className="text-lg font-bold text-slate-900">128/432</span>
              <span className="text-[10px] font-semibold text-indigo-600">30%</span>
            </div>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-200">
              <div className="h-full rounded-full bg-indigo-500" style={{ width: "30%" }} />
            </div>
          </div>
        </div>

        <div className="overflow-hidden rounded-xl border border-slate-200">
          <div className="flex items-center justify-between bg-slate-50 px-3 py-2">
            <span className="font-semibold text-slate-800">Radni nalozi</span>
            <span className="rounded-md bg-indigo-600 px-2 py-0.5 text-[10px] font-semibold text-white">
              + Novi nalog
            </span>
          </div>
          <div className="overflow-hidden bg-white">
            <div className="grid grid-cols-[0.8fr_0.8fr_1.45fr_0.9fr_1fr_1.15fr_0.6fr] bg-white text-[9px] uppercase tracking-wider text-slate-400">
              {["Nalog", "Datum", "Kupac", "Lokacija", "Napredak", "Status", "Akcija"].map(
                (header) => (
                  <div key={header} className="px-1.5 py-1.5 font-semibold">
                    {header}
                  </div>
                ),
              )}
            </div>
            <div className="divide-y divide-slate-200">
              {rows.map((r) => (
                <div
                  key={r.id}
                  className="grid grid-cols-[0.8fr_0.8fr_1.45fr_0.9fr_1fr_1.15fr_0.6fr] items-center"
                >
                  <div className="px-1.5 py-2 font-semibold text-slate-900">{r.id}</div>
                  <div className="px-1.5 py-2 text-slate-500">{r.date}</div>
                  <div className="truncate px-1.5 py-2 text-slate-700">{r.customer}</div>
                  <div className="truncate px-1.5 py-2 text-slate-500">{r.location}</div>
                  <div className="px-1.5 py-2">
                    <div className="flex items-center gap-1.5">
                      <span className="font-bold text-indigo-600">{r.progress}</span>
                      <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-200">
                        <span
                          className="block h-full rounded-full bg-indigo-500"
                          style={{ width: `${r.progressPct}%` }}
                        />
                      </span>
                    </div>
                  </div>
                  <div className="px-1.5 py-2">
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[8px] font-semibold xl:text-[9px] ${toneCls[r.tone]}`}
                    >
                      {r.status}
                    </span>
                  </div>
                  <div className="px-1.5 py-2">
                    <span className="font-semibold text-indigo-600">Otvori</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
