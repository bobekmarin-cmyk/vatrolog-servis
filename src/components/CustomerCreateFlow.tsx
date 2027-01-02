"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { X } from "lucide-react";
import { ExistingCustomers, pickerItemToCustomer } from "@/components/CustomerMatches";
import ManagerBuildingsModal from "@/components/ManagerBuildingsModal";
import NewCustomerModal, { type DraftExtras } from "@/components/NewCustomerModal";
import type { CustomerIdentityFormValue } from "@/components/CustomerIdentityForm";
import { customerCategoryBadgeClass, customerCategoryLabel } from "@/lib/customerCategory";
import {
  NAME_MODAL_DELAY_MS,
  clearManagerHit,
  pickerQueryKey,
  type PickerBuilding,
  type PickerBuildingGroup,
  type PickerSearchItem,
} from "@/lib/customerPickerContract";
import { useLocalPickerSearch } from "@/lib/useLocalPickerSearch";
import type { CustomerDTO } from "@/lib/registryLookupClient";

type Props = {
  namePrefix?: string;
  onBlockingChange?: (blocked: boolean) => void;
  onClear?: () => void;
  onExisting?: (customer: CustomerDTO) => void;
  existingAction?: string;
  onConfirm?: (value: CustomerIdentityFormValue) => void;
  onQuickCreate?: (value: CustomerIdentityFormValue) => void;
  onBuilding?: () => void;
  duplicatesEnabled?: boolean;
  children?: ReactNode;
};

function emptyDraft(): CustomerIdentityFormValue {
  return {
    type: "",
    category: "",
    oib: "",
    name: "",
    firstName: "",
    lastName: "",
    shortName: "",
    street: "",
    postalCode: "",
    city: "",
    contactPerson: "",
    phone: "",
    email: "",
  };
}

export default function CustomerCreateFlow({
  namePrefix = "",
  onBlockingChange,
  onClear,
  onExisting,
  existingAction = "Odaberi",
  onConfirm,
  onQuickCreate,
  onBuilding,
  duplicatesEnabled = false,
  children,
}: Props) {
  const [oib, setOib] = useState("");
  const [name, setName] = useState("");
  const [draft, setDraft] = useState<CustomerIdentityFormValue>(emptyDraft);
  const [extras, setExtras] = useState<DraftExtras>({ allowIncomplete: false, allowDuplicateOib: false, confirmedMatchIds: "" });
  const [newOpen, setNewOpen] = useState(false);
  const [managerOpen, setManagerOpen] = useState<PickerSearchItem | null>(null);
  const [dismissedKey, setDismissedKey] = useState<string | null>(null);
  const [enterOpen, setEnterOpen] = useState(false);
  const [requestKey] = useState(() => (typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : "new-customer"));
  const oibInput = useRef<HTMLInputElement>(null);
  const search = useLocalPickerSearch(name, oib);
  const queryKey = pickerQueryKey(search.oibTerm, search.nameTerm);
  const managerHit = clearManagerHit(search.local, { oib: search.validOib ? search.oibTerm : "", name: search.nameTerm });

  function fieldName(key: string) {
    return namePrefix ? `${namePrefix}${key.charAt(0).toUpperCase()}${key.slice(1)}` : key;
  }

  const draftReady = Boolean(draft.category) && (draft.category === "PERSON"
    ? Boolean(draft.firstName.trim() && draft.lastName.trim())
    : Boolean(draft.name.trim()));

  useEffect(() => {
    onBlockingChange?.(!draftReady);
  }, [draftReady, onBlockingChange]);

  const emptyConfirmed = search.done && !search.hits && !search.localError && !search.invalidOib && !search.pending;
  const canAutoOpenOib = emptyConfirmed && search.validOib && dismissedKey !== queryKey && !newOpen && !managerOpen;
  if (canAutoOpenOib) setNewOpen(true);

  const managerDismissed = managerHit ? dismissedKey === `manager:${managerHit.id}:${queryKey}` : true;
  if (managerHit && !newOpen && !managerOpen && !managerDismissed) setManagerOpen(managerHit);

  useEffect(() => {
    if (newOpen || managerOpen) return;
    if (!emptyConfirmed || search.validOib || search.oibTerm || search.nameTerm.length < 3) return;
    if (dismissedKey === queryKey && !enterOpen) return;
    const wait = enterOpen ? 0 : NAME_MODAL_DELAY_MS;
    const timer = window.setTimeout(() => setNewOpen(true), wait);
    return () => window.clearTimeout(timer);
  }, [
    dismissedKey,
    emptyConfirmed,
    enterOpen,
    managerOpen,
    newOpen,
    queryKey,
    search.nameTerm,
    search.oibTerm,
    search.validOib,
  ]);

  function closeNew() {
    setNewOpen(false);
    setEnterOpen(false);
    setDismissedKey(queryKey);
  }

  function closeManager() {
    if (managerOpen) setDismissedKey(`manager:${managerOpen.id}:${queryKey}`);
    setManagerOpen(null);
  }

  function selectItem(item: PickerSearchItem | CustomerDTO) {
    const dto = "kind" in item && (item.kind === "customer" || item.kind === "manager") && "categoryReviewRequired" in item
      ? pickerItemToCustomer(item as PickerSearchItem)
      : item as CustomerDTO;
    if (dto.kind === "manager" || dto.category === "MANAGER") {
      const found = search.local?.items.find((row) => row.id === dto.id);
      setManagerOpen(found ?? {
        id: dto.id,
        name: dto.name,
        shortName: dto.shortName ?? null,
        oib: dto.oib,
        city: dto.city ?? null,
        address: dto.address,
        category: "MANAGER",
        categoryReviewRequired: false,
        kind: "manager",
      });
      return;
    }
    onExisting?.(dto);
  }

  function selectBuilding(group: PickerBuildingGroup, building: PickerBuilding) {
    setManagerOpen(null);
    onExisting?.({
      id: group.managerId,
      name: group.managerName,
      oib: group.managerOib,
      address: null,
      kind: "manager",
      category: "MANAGER",
      buildingId: building.id,
      buildingName: building.name,
      buildingAddress: building.address,
      buildingCity: building.city,
      buildingOib: building.oib,
    });
  }

  const items = search.local?.items ?? [];
  const groups = search.local?.buildingGroups ?? [];
  const similarHits = search.hits && !managerHit;

  return (
    <div className="@container space-y-3">
      <input type="hidden" name={fieldName("type")} value={draft.type} />
      <input type="hidden" name={fieldName("category")} value={draft.category} />
      <input type="hidden" name={fieldName("oib")} value={draft.oib} />
      <input type="hidden" name={fieldName("name")} value={draft.category === "PERSON" ? `${draft.firstName} ${draft.lastName}`.trim() : draft.name} />
      <input type="hidden" name={fieldName("firstName")} value={draft.firstName} />
      <input type="hidden" name={fieldName("lastName")} value={draft.lastName} />
      <input type="hidden" name={fieldName("shortName")} value={draft.shortName} />
      <input type="hidden" name={fieldName("street")} value={draft.street} />
      <input type="hidden" name={fieldName("postalCode")} value={draft.postalCode} />
      <input type="hidden" name={fieldName("city")} value={draft.city} />
      <input type="hidden" name={fieldName("contactPerson")} value={draft.contactPerson} />
      <input type="hidden" name={fieldName("phone")} value={draft.phone} />
      <input type="hidden" name={fieldName("email")} value={draft.email} />
      <input type="hidden" name={fieldName("allowIncomplete")} value={extras.allowIncomplete ? "1" : ""} />
      <input type="hidden" name={fieldName("allowDuplicateOib")} value={extras.allowDuplicateOib ? "1" : ""} />
      <input type="hidden" name={fieldName("confirmedMatchIds")} value={extras.confirmedMatchIds} />
      <input type="hidden" name={fieldName("requestKey")} value={requestKey} />

      <div className="grid gap-3 @min-[28rem]:grid-cols-[2fr_3fr]">
        <div>
          <label className="label" htmlFor={fieldName("searchOib")}>OIB</label>
          <div className="relative">
            <input
              ref={oibInput}
              id={fieldName("oib")}
              className="input mt-0 pr-10"
              value={oib}
              onChange={(e) => {
                const next = e.target.value.replace(/\s/g, "");
                setEnterOpen(false);
                setOib(next);
                if (!next && !name) onClear?.();
              }}
              placeholder="11 znamenki"
              inputMode="numeric"
              autoComplete="off"
              aria-invalid={search.invalidOib}
            />
            {oib && (
              <button
                type="button"
                aria-label="Očisti OIB"
                className="absolute inset-y-0 right-0 px-3 text-(--muted) hover:text-(--brand)"
                onClick={() => {
                  setOib("");
                  oibInput.current?.focus();
                }}
              >
                <X size={16} aria-hidden />
              </button>
            )}
          </div>
        </div>
        <div>
          <label className="label" htmlFor={fieldName("searchName")}>Naziv kupca</label>
          <input
            className="input"
            id={fieldName("name")}
            placeholder="Puni ili skraćeni naziv"
            autoComplete="off"
            value={name}
            onChange={(e) => {
              setEnterOpen(false);
              const next = e.target.value;
              setName(next);
              if (!next && !oib) onClear?.();
            }}
            onKeyDown={(event) => {
              if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
              event.preventDefault();
              if (!event.repeat) setEnterOpen(true);
            }}
          />
        </div>
      </div>

      <div aria-live="polite" className="space-y-2 text-sm">
        {search.pending && <p className="help">Tražim među kupcima…</p>}
        {!search.oibTerm && search.nameTerm.length > 0 && search.nameTerm.length < 3 && !search.hits && (
          <p className="help">Dopuni naziv ili upiši OIB.</p>
        )}
        {search.invalidOib && <p className="text-rose-700">Kontrolna znamenka OIB-a nije valjana.</p>}
        {search.oibTerm && !search.fullOib && <p className="help">OIB mora imati točno 11 znamenki.</p>}
        {search.localError && (
          <p className="text-rose-700">
            Ne mogu pretražiti kupce.{" "}
            <button type="button" className="underline" onClick={search.retryLocal}>Pokušaj ponovno</button>
          </p>
        )}
        {!!items.length && onExisting && (
          <ExistingCustomers items={items} onSelect={selectItem} action={existingAction} />
        )}
        {!!groups.length && !managerHit && (
          <div className="space-y-2">
            {groups.map((group) => (
              <div key={group.managerId} className="rounded-md border border-(--line) bg-white">
                <p className="border-b border-(--line) px-3 py-2 text-sm font-medium">
                  Zgrade · {group.managerName}
                </p>
                {group.buildings.map((building) => (
                  <button
                    key={building.id}
                    type="button"
                    className="flex w-full items-center justify-between gap-2 p-3 text-left hover:bg-(--background)"
                    onClick={() => selectBuilding(group, building)}
                  >
                    <span>
                      <span className="block font-medium">{building.name}</span>
                      <span className="block text-xs text-(--muted)">
                        {[building.oib ? `OIB ${building.oib}` : "Bez OIB-a", building.city, building.address].filter(Boolean).join(" · ")}
                      </span>
                    </span>
                    <span className="text-xs font-semibold text-(--brand)">Odaberi zgradu</span>
                  </button>
                ))}
              </div>
            ))}
          </div>
        )}
        {(similarHits || (emptyConfirmed && dismissedKey === queryKey)) && (
          <button type="button" className="btn btn-outline w-full" onClick={() => setNewOpen(true)}>
            Novi kupac
          </button>
        )}
        {draftReady && (
          <div className="rounded-md bg-white p-3">
            <p className="font-medium">{draft.category === "PERSON" ? `${draft.firstName} ${draft.lastName}`.trim() : draft.name}</p>
            <p className="text-xs text-(--muted)">
              <span className={customerCategoryBadgeClass(draft.category)}>{customerCategoryLabel(draft.category)}</span>
              {draft.oib ? ` · OIB ${draft.oib}` : ""}
            </p>
            <button type="button" className="mt-2 text-sm underline" onClick={() => setNewOpen(true)}>
              Uredi novog kupca
            </button>
          </div>
        )}
      </div>

      {draftReady ? children : null}

      {onConfirm && (
        <button
          type="button"
          className="btn btn-primary w-full disabled:opacity-50"
          disabled={!draftReady}
          onClick={() => onConfirm(draft)}
        >
          Potvrdi kupca
        </button>
      )}
      {onQuickCreate && (
        <button
          type="button"
          className="btn btn-primary"
          disabled={!draftReady}
          onClick={() => onQuickCreate(draft)}
        >
          Spremi kupca
        </button>
      )}

      <NewCustomerModal
        open={newOpen}
        seedOib={oib}
        seedName={name.trim()}
        duplicatesEnabled={duplicatesEnabled}
        existingAction={existingAction}
        onClose={closeNew}
        onExisting={(customer) => {
          setNewOpen(false);
          selectItem(customer);
        }}
        onConfirm={onConfirm ? (value) => {
          setDraft(value);
          onConfirm(value);
        } : (value) => setDraft(value)}
        onQuickCreate={onQuickCreate}
        onDraftChange={(value, next) => {
          setDraft(value);
          setExtras(next);
        }}
        onBuilding={onBuilding}
      />

      {managerOpen && (
        <ManagerBuildingsModal
          open
          manager={managerOpen}
          initialGroup={groups.find((group) => group.managerId === managerOpen.id) ?? null}
          onClose={closeManager}
          onSelectManager={(customer) => {
            setManagerOpen(null);
            onExisting?.(customer);
          }}
          onSelectBuilding={selectBuilding}
        />
      )}
    </div>
  );
}
