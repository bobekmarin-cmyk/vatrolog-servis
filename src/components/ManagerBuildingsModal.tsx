"use client";

import { useEffect, useState } from "react";
import CustomerDialog from "@/components/ui/CustomerDialog";
import { searchPicker } from "@/lib/customerSearch";
import type { PickerBuilding, PickerBuildingGroup, PickerSearchItem } from "@/lib/customerPickerContract";
import type { CustomerDTO } from "@/lib/registryLookupClient";
import { pickerItemToCustomer } from "@/components/CustomerMatches";

type Props = {
  open: boolean;
  manager: PickerSearchItem | CustomerDTO;
  initialGroup?: PickerBuildingGroup | null;
  onClose: () => void;
  onSelectManager: (customer: CustomerDTO) => void;
  onSelectBuilding: (group: PickerBuildingGroup, building: PickerBuilding) => void;
};

export default function ManagerBuildingsModal({
  open,
  manager,
  initialGroup,
  onClose,
  onSelectManager,
  onSelectBuilding,
}: Props) {
  const [group, setGroup] = useState<PickerBuildingGroup | null>(initialGroup ?? null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function load(page: number) {
    setLoading(true);
    setError(null);
    try {
      const result = await searchPicker(
        manager.oib
          ? { oib: manager.oib, buildingPage: page, buildingPageSize: 20 }
          : { q: manager.name, buildingPage: page, buildingPageSize: 20 },
        new AbortController().signal,
      );
      const next = result.buildingGroups.find((item) => item.managerId === manager.id) ?? result.buildingGroups[0] ?? null;
      setGroup(next);
    } catch {
      setError("Ne mogu učitati zgrade upravitelja.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!open) return;
    setGroup(initialGroup ?? null);
    void load(initialGroup?.page ?? 1);
    // Učitaj sve zgrade upravitelja, uključujući kasnije stranice.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, manager.id]);

  const pages = group ? Math.max(1, Math.ceil(group.total / group.pageSize)) : 1;
  const managerDto: CustomerDTO = "kind" in manager && manager.kind
    ? pickerItemToCustomer(manager as PickerSearchItem)
    : {
      id: manager.id,
      name: manager.name,
      oib: manager.oib,
      address: manager.address ?? null,
      kind: "manager",
      category: manager.category ?? null,
    };

  return (
    <CustomerDialog open={open} title={`Zgrade upravitelja · ${manager.name}`} onClose={onClose}>
      <div className="space-y-3">
        <p className="help">
          Odaberi zgradu kao lokaciju. Kupac ostaje upravitelj. Ako servisiraš vlastite aparate upravitelja, odaberi upravitelja izravno.
        </p>
        <button
          type="button"
          className="btn btn-outline w-full"
          onClick={() => onSelectManager(managerDto)}
        >
          Odaberi upravitelja · {manager.name}
        </button>
        {loading && <p className="help">Učitavam zgrade…</p>}
        {error && (
          <p className="text-rose-700">
            {error}{" "}
            <button type="button" className="underline" onClick={() => void load(group?.page ?? 1)}>
              Pokušaj ponovno
            </button>
          </p>
        )}
        {group && (
          <>
            <p className="font-medium">Zgrade upravitelja ({group.total})</p>
            <div className="max-h-72 divide-y divide-(--line) overflow-y-auto rounded-md border border-(--line)">
              {group.buildings.map((building) => (
                <button
                  key={building.id}
                  type="button"
                  className="flex w-full items-center justify-between gap-2 p-3 text-left hover:bg-(--background)"
                  onClick={() => onSelectBuilding(group, building)}
                >
                  <span className="min-w-0 break-words">
                    <span className="block font-medium">{building.name}</span>
                    <span className="block text-xs text-(--muted)">
                      {[building.oib ? `OIB ${building.oib}` : "Bez OIB-a", building.city, building.address]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </span>
                  <span className="shrink-0 text-xs font-semibold text-(--brand)">Odaberi zgradu</span>
                </button>
              ))}
            </div>
            {pages > 1 && (
              <div className="flex items-center justify-between gap-2 text-xs">
                <button
                  type="button"
                  className="underline disabled:opacity-50"
                  disabled={group.page <= 1 || loading}
                  onClick={() => void load(group.page - 1)}
                >
                  Prethodna
                </button>
                <span>Stranica {group.page} / {pages}</span>
                <button
                  type="button"
                  className="underline disabled:opacity-50"
                  disabled={group.page >= pages || loading}
                  onClick={() => void load(group.page + 1)}
                >
                  Sljedeća
                </button>
              </div>
            )}
          </>
        )}
        {!loading && !group && !error && <p className="help">Ovaj upravitelj trenutačno nema aktivnih zgrada.</p>}
      </div>
    </CustomerDialog>
  );
}
