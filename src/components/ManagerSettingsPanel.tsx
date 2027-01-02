"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import CustomerDialog from "@/components/ui/CustomerDialog";
import BuildingInvoiceSwitch from "@/components/BuildingInvoiceSwitch";
import BuildingTransferForm from "@/components/BuildingTransferForm";
import { customerOibLabel } from "@/lib/customerIdentity";

type Detail = {
  customer: {
    id: string;
    name: string;
    shortName: string | null;
    oib: string | null;
    email: string | null;
    address: string | null;
  };
  invoiceSuggestion: string | null;
  deliveryEmails: string | null;
  buildingCount: number;
  activeExtinguisherCount: number;
  historicalServiceCount: number;
  buildings: Array<{
    id: string;
    name: string;
    address: string | null;
    oib: string | null;
    invoiceTo: "BUILDING" | "MANAGER" | null;
  }>;
  history: Array<{ id: string; buildingName: string; startedAt: string; endedAt: string | null }>;
  workOrders: Array<{ id: string; orderNumber: string; status: string; buildingName: string | null }>;
  otherManagers: Array<{ customerId: string; name: string }>;
};

function normalizeDetail(json: Record<string, unknown>): Detail {
  const customer = (json.customer ?? json.manager ?? {}) as Detail["customer"] & { customerId?: string };
  const buildingRows = (json.buildingRows as Detail["buildings"] | undefined) ??
    ((json.buildings as Array<Detail["buildings"][number]> | undefined) ?? []);
  return {
    customer: {
      id: customer.id ?? customer.customerId ?? "",
      name: customer.name ?? "",
      shortName: customer.shortName ?? null,
      oib: customer.oib ?? null,
      email: customer.email ?? null,
      address: customer.address ?? null,
    },
    invoiceSuggestion: (json.invoiceSuggestion as string | null) ?? null,
    deliveryEmails: (json.deliveryEmails as string | null) ?? null,
    buildingCount: Number(json.buildingCount ?? buildingRows.length),
    activeExtinguisherCount: Number(json.activeExtinguisherCount ?? 0),
    historicalServiceCount: Number(json.historicalServiceCount ?? 0),
    buildings: buildingRows,
    history: (json.historyRows as Detail["history"]) ?? [],
    workOrders: (json.workOrderRows as Detail["workOrders"]) ?? [],
    otherManagers: (json.otherManagers as Detail["otherManagers"]) ?? [],
  };
}

export default function ManagerSettingsPanel({
  customerId,
  open,
  onClose,
}: {
  customerId: string | null;
  open: boolean;
  onClose: () => void;
}) {
  const [detail, setDetail] = useState<Detail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [invoiceSuggestion, setInvoiceSuggestion] = useState("");
  const [deliveryEmails, setDeliveryEmails] = useState("");
  const [saved, setSaved] = useState(false);

  const applyDetail = useCallback((next: Detail) => {
    setError(null);
    setDetail(next);
    setInvoiceSuggestion(next.invoiceSuggestion ?? "");
    setDeliveryEmails(next.deliveryEmails ?? "");
  }, []);

  const load = useCallback(async () => {
    if (!customerId) return;
    const res = await fetch(`/api/building-managers/${encodeURIComponent(customerId)}`);
    const json = await res.json().catch(() => null);
    if (!res.ok) {
      setDetail(null);
      setError(json?.error ?? "Postavke upravitelja nisu dostupne.");
      return;
    }
    applyDetail(normalizeDetail(json as Record<string, unknown>));
  }, [customerId, applyDetail]);

  useEffect(() => {
    if (!open || !customerId) return;
    let alive = true;
    fetch(`/api/building-managers/${encodeURIComponent(customerId)}`)
      .then(async (res) => {
        const json = await res.json().catch(() => null);
        if (!alive) return;
        if (!res.ok) {
          setDetail(null);
          setError(json?.error ?? "Postavke upravitelja nisu dostupne.");
          return;
        }
        applyDetail(normalizeDetail(json as Record<string, unknown>));
      })
      .catch(() => {
        if (alive) {
          setDetail(null);
          setError("Postavke upravitelja nisu dostupne.");
        }
      });
    return () => {
      alive = false;
    };
  }, [open, customerId, applyDetail]);

  async function saveSettings() {
    if (!customerId) return;
    setSaving(true);
    setError(null);
    setSaved(false);
    const res = await fetch(`/api/building-managers/${encodeURIComponent(customerId)}`, {
      method: "PATCH",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({
        invoiceSuggestion: invoiceSuggestion || null,
        deliveryEmails: deliveryEmails || null,
      }),
    });
    const json = await res.json().catch(() => null);
    setSaving(false);
    if (!res.ok) {
      setError(json?.error ?? "Spremanje postavki nije uspjelo.");
      return;
    }
    setSaved(true);
    await load();
  }

  const title = detail
    ? `Postavke upravitelja · ${detail.customer.shortName ?? detail.customer.name}`
    : "Postavke upravitelja";

  return (
    <CustomerDialog open={open} title={title} onClose={onClose} size="xl">
      {error ? <p className="mb-3 text-sm text-rose-700">{error}</p> : null}
      {!detail && !error ? <p className="help">Učitavam postavke…</p> : null}
      {detail ? (
        <div className="space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <p className="text-sm text-[#55565c]">
              OIB: <span className="font-mono">{customerOibLabel(detail.customer.oib)}</span>
              {" · "}
              E-mail: {detail.customer.email || "—"}
            </p>
            <Link className="btn btn-outline h-8 px-3 text-xs" href={`/customers/${detail.customer.id}`}>
              Kartica kupca
            </Link>
          </div>

          <section className="grid grid-cols-3 gap-2">
            <div className="rounded-md border border-[#dadadd] p-3">
              <div className="text-xs text-[#55565c]">Zgrade</div>
              <div className="text-xl font-semibold tabular-nums">{detail.buildingCount}</div>
            </div>
            <div className="rounded-md border border-[#dadadd] p-3">
              <div className="text-xs text-[#55565c]">Aktivni aparati</div>
              <div className="text-xl font-semibold tabular-nums">{detail.activeExtinguisherCount}</div>
            </div>
            <div className="rounded-md border border-[#dadadd] p-3">
              <div className="text-xs text-[#55565c]">Nalozi upravitelja</div>
              <div className="text-xl font-semibold tabular-nums">{detail.historicalServiceCount}</div>
            </div>
          </section>

          <section className="space-y-2">
            <h3 className="text-sm font-semibold">Postavke</h3>
            <label className="label" htmlFor="manager-invoice-suggestion">
              Prijedlog za buduće naloge
            </label>
            <select
              id="manager-invoice-suggestion"
              className="select"
              value={invoiceSuggestion}
              onChange={(e) => setInvoiceSuggestion(e.target.value)}
            >
              <option value="">Bez prijedloga</option>
              <option value="ALWAYS_BUILDING">Uvijek zgrada</option>
              <option value="ALWAYS_MANAGER">Uvijek upravitelj</option>
              <option value="BUILDING_IF_OIB_ELSE_MANAGER">Zgrada ako ima valjan OIB, inače upravitelj</option>
            </select>
            <p className="help">Prijedlog se na nalogu uvijek potvrđuje. Odabir na zgradi ima prednost.</p>
            <label className="label" htmlFor="manager-delivery-emails">
              Adrese za dostavu
            </label>
            <input
              id="manager-delivery-emails"
              className="input"
              value={deliveryEmails}
              onChange={(e) => setDeliveryEmails(e.target.value)}
              placeholder="Prazno = e-mail kupca"
            />
            <button type="button" className="btn btn-primary px-3" onClick={() => void saveSettings()} disabled={saving}>
              Spremi postavke
            </button>
            {saved ? <p className="text-sm text-emerald-800">Postavke su spremljene.</p> : null}
          </section>

          <section className="space-y-2">
            <h3 className="text-sm font-semibold">Nova zgrada</h3>
            <form className="grid grid-cols-1 gap-2 sm:grid-cols-4" action="/api/buildings" method="post">
              <input type="hidden" name="managerCustomerId" value={detail.customer.id} />
              <div>
                <label className="label">Naziv zgrade</label>
                <input name="buildingName" className="input" required />
              </div>
              <div>
                <label className="label">Adresa</label>
                <input name="buildingStreet" className="input" />
              </div>
              <div>
                <label className="label">OIB zgrade</label>
                <input name="buildingOib" className="input" />
              </div>
              <div className="flex items-end">
                <button className="btn btn-primary px-3" type="submit">
                  Dodaj zgradu
                </button>
              </div>
            </form>
          </section>

          <section className="space-y-2">
            <h3 className="text-sm font-semibold">Zgrade</h3>
            <div className="space-y-3">
              {detail.buildings.map((building) => (
                <article key={building.id} className="rounded-md border border-[#dadadd] p-3">
                  <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                    <div className="min-w-0">
                      <div className="font-medium">{building.name}</div>
                      <div className="text-xs text-[#55565c]">{building.address ?? "—"}</div>
                      <div className="text-xs">
                        OIB zgrade: <span className="font-mono">{customerOibLabel(building.oib)}</span>
                      </div>
                      <Link
                        className="mt-1 inline-block text-xs text-[#b41238] hover:underline"
                        href={`/work-orders/new?customerId=${detail.customer.id}&buildingId=${building.id}`}
                      >
                        Novi nalog
                      </Link>
                    </div>
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
                      <BuildingInvoiceSwitch
                        key={`${building.id}-${building.invoiceTo ?? "none"}`}
                        buildingId={building.id}
                        value={building.invoiceTo}
                      />
                      <BuildingTransferForm buildingId={building.id} managers={detail.otherManagers} />
                    </div>
                  </div>
                </article>
              ))}
              {detail.buildings.length === 0 ? <p className="text-sm text-[#55565c]">Nema aktivnih zgrada.</p> : null}
            </div>
          </section>

          <section className="space-y-2">
            <h3 className="text-sm font-semibold">Povijest upravljanja i nalozi</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-[#f6f6f5] text-left">
                  <tr>
                    <th className="px-2 py-2">Zgrada</th>
                    <th className="px-2 py-2">Od</th>
                    <th className="px-2 py-2">Do</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {detail.history.map((row) => (
                    <tr key={row.id}>
                      <td className="px-2 py-2">{row.buildingName}</td>
                      <td className="px-2 py-2">{row.startedAt}</td>
                      <td className="px-2 py-2">{row.endedAt ?? "aktivno"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-[#f6f6f5] text-left">
                  <tr>
                    <th className="px-2 py-2">Nalog</th>
                    <th className="px-2 py-2">Zgrada</th>
                    <th className="px-2 py-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {detail.workOrders.map((order) => (
                    <tr key={order.id}>
                      <td className="px-2 py-2">
                        <Link className="text-[#b41238] hover:underline" href={`/work-orders/${order.id}`}>
                          {order.orderNumber}
                        </Link>
                      </td>
                      <td className="px-2 py-2">{order.buildingName ?? "—"}</td>
                      <td className="px-2 py-2">{order.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      ) : null}
    </CustomerDialog>
  );
}
