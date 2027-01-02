"use client";

import { useEffect, useState } from "react";
import { Search } from "lucide-react";
import {
  canSearchRegistry,
  CustomerSearchError,
  exactCustomerName,
  searchOtherRegisters,
  searchPicker,
  searchRegistry,
  type RegistryCandidate,
} from "@/lib/customerSearch";
import {
  LOCAL_SEARCH_DELAY_MS,
  NO_REGISTRY_RESULT_MESSAGE,
  REGISTRY_SEARCH_DELAY_MS,
  REGISTRY_UNAVAILABLE_MESSAGE,
  emptyPickerSearch,
  pickerHasLocalHits,
  type PickerBuilding,
  type PickerBuildingGroup,
  type PickerSearchItem,
  type PickerSearchResponse,
} from "@/lib/customerPickerContract";
import { customerCategoryBadgeClass, customerCategoryLabel } from "@/lib/customerCategory";
import type { PublicRegisterHit, PublicRegisterSearchResponse } from "@/lib/publicRegisterContract";
import type { CustomerDTO } from "@/lib/registryLookupClient";

type Matches = {
  local?: PickerSearchResponse;
  localError?: boolean;
  registry?: RegistryCandidate[];
  registryError?: string;
  registryUnavailable?: boolean;
  registryPending?: boolean;
  requested?: boolean;
  differentPerson?: boolean;
  noneOfThese?: boolean;
  manual?: boolean;
  publicResult?: PublicRegisterSearchResponse;
  publicError?: string;
  publicPending?: boolean;
};

export function pickerItemToCustomer(item: PickerSearchItem): CustomerDTO {
  return {
    id: item.id,
    name: item.name,
    shortName: item.shortName,
    oib: item.oib,
    address: item.address,
    city: item.city,
    category: item.category,
    categoryReviewRequired: item.categoryReviewRequired,
    kind: item.kind,
  };
}

export function useCustomerMatches(input: string, person: boolean, oib = "") {
  const term = input.trim();
  const oibTerm = oib.trim();
  const [matches, setMatches] = useState<Matches>({});
  const [retry, setRetry] = useState(0);
  const [query, setQuery] = useState({ input, person, oib });
  if (query.input !== input || query.person !== person || query.oib !== oib) {
    setQuery({ input, person, oib });
    setMatches({});
  }

  const validOib = /^\d{11}$/.test(oibTerm);

  useEffect(() => {
    const name = query.input.trim();
    const nextOib = query.oib.trim();
    const byOib = /^\d{11}$/.test(nextOib);
    if (!byOib && name.length < 2) return;
    const controller = new AbortController();
    const started = performance.now();
    let registryTimer: ReturnType<typeof setTimeout> | undefined;
    const timer = setTimeout(async () => {
      try {
        const local = await searchPicker(byOib ? { oib: nextOib } : { q: name }, controller.signal);
        if (controller.signal.aborted) return;
        setMatches((prev) => ({ ...prev, local, localError: false }));
        const localHits = pickerHasLocalHits(local);
        const eligible = !query.person && !byOib && canSearchRegistry(name, local.items);
        if (eligible && !localHits) {
          registryTimer = setTimeout(() => {
            if (!controller.signal.aborted) {
              setMatches((prev) => ({ ...prev, requested: true }));
            }
          }, Math.max(0, REGISTRY_SEARCH_DELAY_MS - (performance.now() - started)));
        }
      } catch {
        if (!controller.signal.aborted) setMatches({ localError: true });
      }
    }, LOCAL_SEARCH_DELAY_MS);
    return () => {
      clearTimeout(timer);
      clearTimeout(registryTimer);
      controller.abort();
    };
  }, [query, retry]);

  const local = matches.local;
  const localHits = pickerHasLocalHits(local);
  const eligible = !person && !validOib && canSearchRegistry(term, local?.items ?? []);
  const exact = Boolean(local?.items.some((customer) => exactCustomerName(customer, term)));
  const pending = (validOib || term.length >= 2) && !local && !matches.localError;

  useEffect(() => {
    if (!matches.requested || !eligible || !local) return;
    const controller = new AbortController();
    setMatches((prev) => ({ ...prev, registryPending: true, registryError: undefined, registryUnavailable: false }));
    searchRegistry(term, controller.signal).then((items) => {
      if (!controller.signal.aborted) {
        setMatches((prev) => ({ ...prev, requested: false, registryPending: false, registry: items }));
      }
    }).catch((error) => {
      if (controller.signal.aborted) return;
      const limited = error instanceof CustomerSearchError;
      setMatches((prev) => ({
        ...prev,
        requested: false,
        registryPending: false,
        registryUnavailable: !limited,
        registryError: limited
          ? error.message
          : REGISTRY_UNAVAILABLE_MESSAGE,
      }));
    });
    return () => controller.abort();
  }, [eligible, local, localHits, matches.requested, term]);

  function requestRegistry() {
    if (!eligible || matches.requested || matches.registryPending || matches.localError) return;
    setMatches((prev) => ({ ...prev, requested: true }));
  }

  async function loadBuildingPage(page: number) {
    const controller = new AbortController();
    const nextOib = query.oib.trim();
    const name = query.input.trim();
    const byOib = /^\d{11}$/.test(nextOib);
    const next = await searchPicker(
      byOib ? { oib: nextOib, buildingPage: page } : { q: name, buildingPage: page },
      controller.signal,
    );
    setMatches((prev) => ({ ...prev, local: next }));
  }

  async function requestPublicRegisters() {
    if (person) return;
    const q = validOib ? oibTerm : term;
    if (q.length < 2) return;
    const controller = new AbortController();
    setMatches((prev) => ({ ...prev, publicPending: true, publicError: undefined }));
    try {
      const publicResult = await searchOtherRegisters(q, controller.signal);
      setMatches((prev) => ({ ...prev, publicPending: false, publicResult }));
    } catch (error) {
      setMatches((prev) => ({
        ...prev,
        publicPending: false,
        publicError: error instanceof Error ? error.message : "Ostali registri trenutačno nisu dostupni.",
      }));
    }
  }

  const registryDone = Boolean(matches.registry) || Boolean(matches.registryError);
  const registrySkipped = Boolean(local) && !localHits && !eligible && term.length >= 2 && !person && !validOib;
  const showNoResult = !person && !matches.manual && (
    matches.noneOfThese
    || registrySkipped
    || (Boolean(local) && !localHits && registryDone && (matches.registry?.length === 0 || matches.registryUnavailable || Boolean(matches.registryError)))
  );

  return {
    ...matches,
    pending,
    eligible,
    exact,
    term,
    person,
    oib: oibTerm,
    localHits,
    requestRegistry,
    requestPublicRegisters,
    loadBuildingPage,
    blocked: pending || Boolean(matches.requested || matches.registryPending || matches.localError || (person && exact && !matches.differentPerson)),
    showManual: Boolean(matches.manual),
    offerManual: showNoResult || matches.registryUnavailable,
    markNoneOfThese: () => setMatches((prev) => ({ ...prev, noneOfThese: true, registry: prev.registry })),
    startManual: () => setMatches((prev) => ({ ...prev, manual: true, requested: false, registryPending: false })),
    confirmDifferentPerson: () => setMatches((prev) => ({ ...prev, differentPerson: true })),
    retryLocal: () => {
      setMatches({});
      setRetry((n) => n + 1);
    },
    retryRegistry: () => setMatches((prev) => ({
      ...prev,
      registry: undefined,
      registryError: undefined,
      registryUnavailable: false,
      requested: true,
    })),
  };
}

function CategoryBadge({ category, review }: { category?: string | null; review?: boolean }) {
  return (
    <span className={customerCategoryBadgeClass(category)}>
      {customerCategoryLabel(category, review)}
    </span>
  );
}

export function ExistingCustomers({ items, onSelect, action }: {
  items: Array<CustomerDTO | PickerSearchItem>;
  onSelect: (customer: CustomerDTO) => void;
  action: string;
}) {
  return (
    <div className="space-y-1">
      <p className="font-medium">{items.length === 1 ? "Postojeći kupac" : "Postojeći kupci"}</p>
      <div className="max-h-60 divide-y divide-(--line) overflow-y-auto rounded-md border border-(--line) bg-white">
        {items.map((customer) => (
          <button
            key={customer.id}
            type="button"
            className="flex w-full items-center justify-between gap-2 p-3 text-left hover:bg-(--background)"
            onClick={() => onSelect({
              id: customer.id,
              name: customer.name,
              shortName: customer.shortName,
              oib: customer.oib,
              address: customer.address,
              city: "city" in customer ? customer.city : null,
              category: "category" in customer ? customer.category : null,
              kind: "kind" in customer ? customer.kind : "customer",
            })}
          >
            <span className="min-w-0 break-words">
              <span className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{customer.name}</span>
                {"category" in customer ? (
                  <CategoryBadge category={customer.category} review={"categoryReviewRequired" in customer ? customer.categoryReviewRequired : false} />
                ) : null}
              </span>
              <span className="block text-xs text-(--muted)">
                {[
                  customer.oib ? `OIB ${customer.oib}` : "Bez OIB-a",
                  "city" in customer ? customer.city : null,
                  customer.address,
                ].filter(Boolean).join(" · ")}
              </span>
            </span>
            <span className="shrink-0 text-xs font-semibold text-(--brand)">{action}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function BuildingGroups({ groups, onSelectBuilding, onPage }: {
  groups: PickerBuildingGroup[];
  onSelectBuilding: (group: PickerBuildingGroup, building: PickerBuilding) => void;
  onPage: (page: number) => void;
}) {
  if (!groups.length) return null;
  return (
    <div className="space-y-3">
      {groups.map((group) => {
        const pages = Math.max(1, Math.ceil(group.total / group.pageSize));
        return (
          <div key={group.managerId} className="rounded-md border border-(--line) bg-white">
            <p className="border-b border-(--line) px-3 py-2 text-sm font-medium">
              Zgrade upravitelja ({group.total}) · {group.managerName}
            </p>
            <div className="divide-y divide-(--line)">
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
                        .filter(Boolean).join(" · ")}
                    </span>
                  </span>
                  <span className="shrink-0 text-xs font-semibold text-(--brand)">Odaberi zgradu</span>
                </button>
              ))}
            </div>
            {pages > 1 && (
              <div className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
                <button
                  type="button"
                  className="underline disabled:opacity-50"
                  disabled={group.page <= 1}
                  onClick={() => onPage(group.page - 1)}
                >
                  Prethodna
                </button>
                <span>Stranica {group.page} / {pages}</span>
                <button
                  type="button"
                  className="underline disabled:opacity-50"
                  disabled={group.page >= pages}
                  onClick={() => onPage(group.page + 1)}
                >
                  Sljedeća
                </button>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function sourceLabel(source: string, status: string) {
  if (status === "disabled") return `${source} nije aktiviran`;
  if (status === "unavailable") return `${source} nije pretražen`;
  if (status === "stale") return `${source} iz zadnje dostupne verzije`;
  return source;
}

export default function CustomerMatches({
  search,
  onSelect,
  onSelectBuilding,
  action,
  onRegistry,
  onPublic,
}: {
  search: ReturnType<typeof useCustomerMatches>;
  onSelect: (customer: CustomerDTO) => void;
  onSelectBuilding?: (group: PickerBuildingGroup, building: PickerBuilding) => void;
  action: string;
  onRegistry: (oib: string) => void;
  onPublic?: (hit: PublicRegisterHit) => void;
}) {
  const { term, person, local, localError, pending, registry, registryError, eligible, requested } = search;
  if (!term && !search.oib) return null;
  const items = local?.items ?? [];
  const groups = local?.buildingGroups ?? [];
  return (
    <div className="space-y-2 text-sm" aria-live="polite">
      {pending && <p className="help">Tražim među kupcima…</p>}
      {localError && (
        <p className="text-rose-700">
          Ne mogu pretražiti kupce.{" "}
          <button type="button" className="underline" onClick={search.retryLocal}>Pokušaj ponovno</button>
        </p>
      )}
      {!!items.length && <ExistingCustomers items={items} onSelect={onSelect} action={action} />}
      {!!groups.length && onSelectBuilding && (
        <BuildingGroups groups={groups} onSelectBuilding={onSelectBuilding} onPage={search.loadBuildingPage} />
      )}
      {person && search.exact && !search.differentPerson && (
        <button type="button" className="text-xs underline" onClick={search.confirmDifferentPerson}>
          Dodaj drugu osobu istog imena
        </button>
      )}
      {!person && !search.exact && !localError && search.localHits && eligible && !registry && (
        <button
          type="button"
          className="btn btn-outline w-full"
          disabled={requested || search.registryPending}
          onClick={search.requestRegistry}
        >
          <Search size={16} aria-hidden />
          {requested || search.registryPending ? "Pretražujem Sudski registar…" : "Pretraži Sudski registar"}
        </button>
      )}
      {!person && !localError && !search.localHits && term.length > 0 && term.length < 3 && !search.oib && (
        <p className="help">Dopuni naziv ili upiši OIB.</p>
      )}
      {(requested || search.registryPending) && <p className="help">Pretražujem Sudski registar…</p>}
      {registryError && (
        <div className="text-rose-700">
          <p>{search.registryUnavailable ? REGISTRY_UNAVAILABLE_MESSAGE : registryError}</p>
          {search.registryUnavailable && registryError !== REGISTRY_UNAVAILABLE_MESSAGE ? <p>{registryError}</p> : null}
          <button type="button" className="mt-1 font-medium underline" onClick={search.retryRegistry}>
            Pokušaj ponovno
          </button>
        </div>
      )}
      {registry?.length === 0 && !search.noneOfThese && (
        <p className="help">{NO_REGISTRY_RESULT_MESSAGE}</p>
      )}
      {!!registry?.length && !search.noneOfThese && (
        <div className="space-y-1">
          <p className="font-medium">Sudski registar · odaberi tvrtku</p>
          {registry.map((item) => (
            <button
              type="button"
              key={item.oib}
              className="block w-full rounded-md border border-(--line) bg-white p-3 text-left hover:bg-(--background)"
              onClick={() => onRegistry(item.oib)}
            >
              <span className="block font-medium">{item.name}</span>
              <span className="text-xs text-(--muted)">
                {[`OIB ${item.oib}`, item.address || item.city].filter(Boolean).join(" · ")}
              </span>
            </button>
          ))}
          <button type="button" className="text-xs underline" onClick={search.markNoneOfThese}>
            Nijedan od ponuđenih
          </button>
        </div>
      )}
      {search.offerManual && !search.showManual && (
        <div className="space-y-2">
          {(search.noneOfThese || registry?.length === 0) && !registryError && (
            <p className="help">{NO_REGISTRY_RESULT_MESSAGE}</p>
          )}
          <button type="button" className="btn btn-outline w-full" onClick={() => void search.requestPublicRegisters()}>
            Pretraži ostale registre
          </button>
          <button type="button" className="btn btn-outline w-full" onClick={search.startManual}>
            Ručni unos
          </button>
        </div>
      )}
      {search.publicPending && <p className="help">Pretražujem ostale registre…</p>}
      {search.publicError && <p className="text-rose-700">{search.publicError}</p>}
      {search.publicResult && (
        <div className="space-y-2">
          <p className="font-medium">Ostali registri</p>
          <ul className="text-xs text-(--muted)">
            {search.publicResult.sources.map((source) => (
              <li key={source.source}>{sourceLabel(source.source, source.status)}</li>
            ))}
          </ul>
          {search.publicResult.results.length === 0 && (
            <p className="help">Nema rezultata u ostalim registrima. Ručni unos ostaje dostupan.</p>
          )}
          {search.publicResult.results.map((hit) => (
            <button
              type="button"
              key={`${hit.source}:${hit.key}`}
              className="block w-full rounded-md border border-(--line) bg-white p-3 text-left hover:bg-(--background)"
              onClick={() => onPublic?.(hit)}
            >
              <span className="block font-medium">{hit.name}</span>
              <span className="text-xs text-(--muted)">
                {[hit.source, hit.oib ? `OIB ${hit.oib}` : null, hit.city, hit.address].filter(Boolean).join(" · ")}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export { emptyPickerSearch };
