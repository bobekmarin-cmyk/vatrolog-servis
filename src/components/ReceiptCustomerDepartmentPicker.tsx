"use client";

import { useEffect, useRef, useState } from "react";
import CustomerPicker from "@/components/CustomerPicker";
import type { CustomerDTO } from "@/lib/registryLookupClient";

type Dept = { id: string; name: string };

export default function ReceiptCustomerDepartmentPicker({
  defaultCustomer,
  defaultDepartmentId = "",
  inlineCreate = false,
  buildingSelected = false,
  duplicatesEnabled = false,
  onBlockingChange,
}: {
  defaultCustomer?: CustomerDTO | null;
  defaultDepartmentId?: string;
  inlineCreate?: boolean;
  buildingSelected?: boolean;
  duplicatesEnabled?: boolean;
  onBlockingChange?: (blocked: boolean) => void;
}) {
  const [customerId, setCustomerId] = useState<string>(defaultCustomer?.id ?? "");
  const [buildingId, setBuildingId] = useState<string>(defaultCustomer?.buildingId ?? "");
  const [buildingChosen, setBuildingChosen] = useState(Boolean(defaultCustomer?.buildingId || defaultCustomer?.buildingName));
  const [departments, setDepartments] = useState<Dept[]>([]);
  const [loading, setLoading] = useState(Boolean(customerId));
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [customerBlocked, setCustomerBlocked] = useState(inlineCreate || !customerId);
  const [departmentId, setDepartmentId] = useState(defaultDepartmentId);
  const [showDeptSelect, setShowDeptSelect] = useState(!defaultDepartmentId);
  const prevCustomerId = useRef(customerId);
  const departmentIdRef = useRef(departmentId);
  departmentIdRef.current = departmentId;

  useEffect(() => {
    let alive = true;
    async function run() {
      setFailed(false);
      if (!customerId) {
        setLoading(false);
        setDepartments([]);
        setDepartmentId("");
        setShowDeptSelect(true);
        return;
      }
      setLoading(true);
      try {
        const res = await fetch(`/api/customers/${encodeURIComponent(customerId)}/departments/list`);
        const json = await res.json();
        if (!alive) return;
        if (!res.ok || !Array.isArray(json.items)) throw new Error();
        const items = json.items as Dept[];
        setDepartments(items);

        // Ako se kupac promijenio, resetiramo odjeljenje.
        if (prevCustomerId.current !== customerId) {
          setDepartmentId("");
          setShowDeptSelect(true);
        } else {
          // Ako imamo default department i postoji u listi, ostavi ga i prikaži "Odabrano".
          const curDept = departmentIdRef.current;
          const ok = curDept && items.some((d) => d.id === curDept);
          if (!ok) {
            setDepartmentId("");
            setShowDeptSelect(true);
          } else {
            setShowDeptSelect(false);
          }
        }
        prevCustomerId.current = customerId;
      } catch {
        if (alive) setFailed(true);
      } finally {
        if (alive) setLoading(false);
      }
    }
    run();
    return () => {
      alive = false;
    };
  }, [customerId, retry]);

  const needsDept = departments.length > 0 && !buildingSelected && !buildingId && !buildingChosen;
  const showDeptBlock = Boolean(customerId) && !buildingSelected && !buildingId && !buildingChosen && (loading || failed || needsDept);
  const blocked = customerBlocked || (inlineCreate && showDeptBlock && (loading || failed || !departmentId));
  useEffect(() => {
    onBlockingChange?.(blocked);
  }, [blocked, onBlockingChange]);

  return (
    <div className="space-y-3">
      <CustomerPicker
        inlineCreate={inlineCreate}
        defaultCustomer={defaultCustomer ?? null}
        duplicatesEnabled={duplicatesEnabled}
        onBlockingChange={setCustomerBlocked}
        onBuildingSelected={setBuildingChosen}
        onChange={(c) => {
          setCustomerId(c?.id ?? "");
          setBuildingId(c?.buildingId ?? "");
          setBuildingChosen(Boolean(c?.buildingId || c?.buildingName));
        }}
      />

      <input type="hidden" name="departmentId" value={buildingSelected || buildingId || buildingChosen ? "" : departmentId} />

      {showDeptBlock ? (
        <div>
          <label className="label">Odjeljenje</label>
          {loading ? (
            <div className="help">Učitavam odjeljenja…</div>
          ) : failed ? (
            <p role="alert" className="text-sm text-rose-700">
              Ne mogu učitati odjeljenja.{" "}
              <button type="button" className="underline" onClick={() => setRetry((n) => n + 1)}>Pokušaj ponovno</button>
            </p>
          ) : departmentId && !showDeptSelect ? (
            <div className="rounded-md bg-white p-3 text-sm">
              <div className="flex items-start justify-between gap-3">
                <div className="font-medium">
                  {departments.find((d) => d.id === departmentId)?.name ?? "Odjeljenje"}
                </div>
                <span className="badge badge-tight badge-success whitespace-nowrap">Odabrano</span>
              </div>
              <button
                type="button"
                className="mt-2 text-xs underline"
                onClick={() => setShowDeptSelect(true)}
              >
                Promijeni odjeljenje
              </button>
            </div>
          ) : (
            <>
              <select
                name="departmentId_select"
                className="select"
                value={departmentId}
                onChange={(e) => {
                  setDepartmentId(e.target.value);
                  if (e.target.value) setShowDeptSelect(false);
                }}
                required
              >
                <option value="">Odaberi odjeljenje…</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
              <p className="help">Kupac ima odjeljenja — odabir je obavezan.</p>
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}

