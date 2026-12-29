"use client";

import { useEffect, useState } from "react";
import { Search } from "lucide-react";
import {
  canSearchRegistry,
  CustomerSearchError,
  exactCustomerName,
  searchCustomers,
  searchRegistry,
  type RegistryCandidate,
} from "@/lib/customerSearch";
import type { CustomerDTO } from "@/lib/registryLookupClient";

type Matches = {
  local?: CustomerDTO[];
  localError?: boolean;
  registry?: RegistryCandidate[];
  registryError?: string;
  requested?: boolean;
  differentPerson?: boolean;
};

export function useCustomerMatches(term: string, person: boolean) {
  const [matches, setMatches] = useState<Matches>({});
  const [retry, setRetry] = useState(0);
  const [query, setQuery] = useState({ term, person });
  // Discard results and explicit consent immediately, including when switching between modes.
  if (query.term !== term || query.person !== person) {
    setQuery({ term, person });
    setMatches({});
  }

  useEffect(() => {
    if (term.length < 2) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const local = await searchCustomers(term, controller.signal);
        if (!controller.signal.aborted) setMatches((prev) => ({ ...prev, local }));
      } catch {
        if (!controller.signal.aborted) setMatches({ localError: true });
      }
    }, 220);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [term, retry, person]);

  const { local, requested } = matches;
  const eligible = !person && canSearchRegistry(term, local ?? []);
  const exact = local?.some((customer) => exactCustomerName(customer, term));
  const pending = term.length >= 2 && !local && !matches.localError;
  // Enter may arrive during debounce. Wait for tenant results before contacting Sudreg.
  useEffect(() => {
    if (!requested || !eligible || !local) return;
    const controller = new AbortController();
    searchRegistry(term, controller.signal).then((items) => {
      if (!controller.signal.aborted) setMatches({ local, registry: items });
    }).catch((error) => {
      if (!controller.signal.aborted) setMatches({
        local,
        registryError: error instanceof CustomerSearchError ? error.message : "Pretraga Sudskog registra nije uspjela. Pokušaj ponovno.",
      });
    });
    return () => controller.abort();
  }, [eligible, local, requested, term]);

  function requestRegistry() {
    if (!eligible || requested || matches.localError) return;
    setMatches({ local, requested: true });
  }

  return {
    ...matches, pending, eligible, exact, term, person, requestRegistry,
    blocked: pending || Boolean(matches.localError || (exact && !matches.differentPerson)),
    confirmDifferentPerson: () => setMatches({ local, differentPerson: true }),
    retryLocal: () => {
      setMatches({});
      setRetry((n) => n + 1);
    },
  };
}

export function ExistingCustomers({ items, onSelect, action }: {
  items: CustomerDTO[];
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
            onClick={() => onSelect(customer)}
          >
            <span className="min-w-0 break-words">
              <span className="block font-medium">{customer.name}</span>
              <span className="block text-xs text-(--muted)">
                {[customer.oib ? `OIB ${customer.oib}` : "Bez OIB-a", customer.address, customer.contactPerson, customer.phone]
                  .filter(Boolean).join(" · ")}
              </span>
            </span>
            <span className="shrink-0 text-xs font-semibold text-(--brand)">{action}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

export default function CustomerMatches({ search, onSelect, action, onRegistry }: {
  search: ReturnType<typeof useCustomerMatches>;
  onSelect: (customer: CustomerDTO) => void;
  action: string;
  onRegistry: (oib: string) => void;
}) {
  const { term, person, local, localError, pending, registry, registryError, eligible, requested } = search;
  if (!term) return null;
  return (
    <div className="space-y-2 text-sm" aria-live="polite">
      {pending && <p className="help">Tražim među kupcima…</p>}
      {localError && (
        <p className="text-rose-700">
          Ne mogu pretražiti kupce.{" "}
          <button type="button" className="underline" onClick={search.retryLocal}>Pokušaj ponovno</button>
        </p>
      )}
      {!!local?.length && <ExistingCustomers items={local} onSelect={onSelect} action={action} />}
      {person && search.exact && !search.differentPerson && (
        <button type="button" className="text-xs underline" onClick={search.confirmDifferentPerson}>
          Dodaj drugu osobu istog imena
        </button>
      )}
      {!person && !search.exact && !localError && (
        <>
          {eligible ? (
            <button
              type="button"
              className="btn btn-outline w-full"
              disabled={requested}
              onClick={search.requestRegistry}
            >
              <Search size={16} aria-hidden />
              {requested ? "Pretražujem Sudski registar…" : "Pretraži Sudski registar"}
            </button>
          ) : (
            <p className="help">Za dohvat iz Sudskog registra unesi OIB ili početak punog naziva tvrtke (3–100 znakova).</p>
          )}
          {registryError && <p className="text-rose-700">{registryError}</p>}
          {registry?.length === 0 && <p className="help">Nema rezultata u Sudskom registru. Provjeri naziv ili unesi OIB.</p>}
          {!!registry?.length && (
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
            </div>
          )}
        </>
      )}
    </div>
  );
}
