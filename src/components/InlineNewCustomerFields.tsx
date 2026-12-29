"use client";

import { useEffect, useMemo, useState } from "react";
import SudregSearchLink from "@/components/SudregSearchLink";

type RegistryResponse = {
  oib: string;
  name: string;
  shortName: string | null;
  street: string | null;
  postalCode: string | null;
  city: string | null;
  email: string | null;
};

export default function InlineNewCustomerFields({
  seedQuery,
}: {
  seedQuery: string;
}) {
  const seedOib = seedQuery.replace(/\D/g, "").slice(0, 11);
  const seedLooksLikeOib = seedOib.length === 11 && seedQuery.replace(/\D/g, "") === seedQuery.trim();
  const [oib, setOib] = useState(seedLooksLikeOib ? seedOib : "");
  const [name, setName] = useState(seedLooksLikeOib ? "" : seedQuery.trim());
  const [shortName, setShortName] = useState("");
  const [street, setStreet] = useState("");
  const [postalCode, setPostalCode] = useState("");
  const [city, setCity] = useState("");
  const [contactPerson, setContactPerson] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [lookupSuccess, setLookupSuccess] = useState(false);
  const [likelyCraft, setLikelyCraft] = useState(false);
  const [oibCheckMessage, setOibCheckMessage] = useState<string | null>(null);
  const [oibDuplicate, setOibDuplicate] = useState(false);

  const cleanedOib = useMemo(() => oib.replace(/\D/g, ""), [oib]);

  useEffect(() => {
    const nextOib = seedQuery.replace(/\D/g, "").slice(0, 11);
    const looksLikeOib = nextOib.length === 11 && seedQuery.replace(/\D/g, "") === seedQuery.trim();
    if (looksLikeOib) {
      setOib(nextOib);
    } else if (seedQuery.trim()) {
      setName((prev) => prev || seedQuery.trim());
    }
  }, [seedQuery]);

  async function checkOibAvailability(value: string) {
    const normalized = value.replace(/\D/g, "");
    if (normalized.length !== 11) {
      setOibCheckMessage(null);
      setOibDuplicate(false);
      return;
    }
    try {
      const res = await fetch(`/api/customers/oib-availability?oib=${normalized}`, {
        method: "GET",
        headers: { Accept: "application/json" },
      });
      const payload = (await res.json()) as {
        available?: boolean;
        existingCustomer?: { name?: string } | null;
        error?: string;
      };
      if (!res.ok) {
        setOibDuplicate(false);
        setOibCheckMessage(payload.error ?? "Ne mogu provjeriti OIB.");
        return;
      }
      if (payload.available) {
        setOibDuplicate(false);
        setOibCheckMessage("OIB je slobodan.");
        return;
      }
      setOibDuplicate(true);
      setOibCheckMessage(
        `OIB je već zauzet (${payload.existingCustomer?.name ?? "postojeći kupac"}). Odaberi postojećeg kupca iz pretrage.`,
      );
    } catch {
      setOibDuplicate(false);
      setOibCheckMessage("Ne mogu provjeriti OIB.");
    }
  }

  async function handleLookup() {
    if (lookupLoading) return;
    if (cleanedOib.length !== 11) {
      setLookupError("OIB mora imati točno 11 znamenki.");
      setLookupSuccess(false);
      setLikelyCraft(false);
      return;
    }
    setLookupLoading(true);
    setLookupError(null);
    setLookupSuccess(false);
    setLikelyCraft(false);
    try {
      const res = await fetch(`/api/customers/registry-lookup?oib=${cleanedOib}`, {
        method: "GET",
        headers: { Accept: "application/json" },
      });
      const payload = (await res.json()) as RegistryResponse & { error?: string };
      if (!res.ok) {
        if (res.status === 404) {
          setLikelyCraft(true);
          setLookupError(null);
        } else {
          setLookupError(payload.error ?? "Dohvat podataka nije uspio.");
        }
        return;
      }
      setName(payload.name ?? "");
      setShortName(payload.shortName ?? "");
      setStreet(payload.street ?? "");
      setPostalCode(payload.postalCode ?? "");
      setCity(payload.city ?? "");
      setEmail(payload.email ?? "");
      setLookupSuccess(true);
    } catch {
      setLookupError("Ne mogu dohvatiti podatke iz registra. Pokušaj ponovno.");
    } finally {
      setLookupLoading(false);
    }
  }

  return (
    <div className="space-y-3 rounded-md border border-[#dadadd] bg-white p-3">
      <input type="hidden" name="createCustomer" value="1" />
      <div>
        <div className="text-sm font-medium text-[#1d1d1f]">Novi kupac</div>
        <p className="help">
          Kupac nije pronađen. Unesi podatke ovdje — kupac i radni nalog spremaju se zajedno.
        </p>
      </div>

      <div>
        <label className="label" htmlFor="newCustomerOib">
          OIB
        </label>
        <div className="mt-1 flex flex-wrap gap-2">
          <input
            id="newCustomerOib"
            name="newCustomerOib"
            className="input mt-0 min-w-[12rem] flex-1"
            required
            value={oib}
            onChange={(e) => {
              const normalized = e.target.value.replace(/\D/g, "").slice(0, 11);
              setOib(normalized);
              setLookupError(null);
              setLookupSuccess(false);
              setLikelyCraft(false);
              setOibCheckMessage(null);
              setOibDuplicate(false);
            }}
            onBlur={() => {
              void checkOibAvailability(oib);
            }}
            placeholder="11 znamenki"
            inputMode="numeric"
            pattern="\d{11}"
          />
          <button
            type="button"
            className="btn btn-outline whitespace-nowrap"
            onClick={() => {
              void handleLookup();
            }}
            disabled={lookupLoading}
          >
            {lookupLoading ? "Dohvaćam..." : "Dohvati podatke"}
          </button>
        </div>
        <p className="help mt-1">
          <SudregSearchLink oib={cleanedOib} />
          {" — "}
          javna pretraga; dohvat popunjava naziv i adresu kad je registar dostupan.
        </p>
        {oibCheckMessage ? (
          <p className={`text-xs ${oibDuplicate ? "text-rose-600" : "text-emerald-700"}`}>{oibCheckMessage}</p>
        ) : null}
      </div>

      {lookupError ? (
        <div className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{lookupError}</div>
      ) : null}
      {lookupSuccess ? (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
          Podaci su uspješno dohvaćeni iz Sudskog registra.
        </div>
      ) : null}
      {likelyCraft ? (
        <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          Nije pronađeno u Sudskom registru — nastavi ručni unos (vjerojatno obrt).
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-3">
        <div>
          <label className="label" htmlFor="newCustomerName">
            Naziv subjekta
          </label>
          <input
            id="newCustomerName"
            name="newCustomerName"
            className="input mt-1"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <div>
          <label className="label" htmlFor="newCustomerShortName">
            Skraćeni naziv
          </label>
          <input
            id="newCustomerShortName"
            name="newCustomerShortName"
            className="input mt-1"
            value={shortName}
            onChange={(e) => setShortName(e.target.value)}
          />
        </div>
      </div>
      <div>
        <label className="label" htmlFor="newCustomerStreet">
          Ulica i broj
        </label>
        <input
          id="newCustomerStreet"
          name="newCustomerStreet"
          className="input mt-1"
          required
          value={street}
          onChange={(e) => setStreet(e.target.value)}
        />
      </div>
      <div className="grid grid-cols-1 gap-3">
        <div>
          <label className="label" htmlFor="newCustomerPostalCode">
            Poštanski broj
          </label>
          <input
            id="newCustomerPostalCode"
            name="newCustomerPostalCode"
            className="input mt-1"
            value={postalCode}
            onChange={(e) => setPostalCode(e.target.value)}
            inputMode="numeric"
          />
        </div>
        <div>
          <label className="label" htmlFor="newCustomerCity">
            Grad
          </label>
          <input
            id="newCustomerCity"
            name="newCustomerCity"
            className="input mt-1"
            required
            value={city}
            onChange={(e) => setCity(e.target.value)}
          />
        </div>
      </div>
      <div className="grid grid-cols-1 gap-3">
        <div>
          <label className="label" htmlFor="newCustomerContactPerson">
            Kontakt osoba (opcionalno)
          </label>
          <input
            id="newCustomerContactPerson"
            name="newCustomerContactPerson"
            className="input mt-1"
            value={contactPerson}
            onChange={(e) => setContactPerson(e.target.value)}
          />
        </div>
        <div>
          <label className="label" htmlFor="newCustomerPhone">
            Kontakt broj (opcionalno)
          </label>
          <input
            id="newCustomerPhone"
            name="newCustomerPhone"
            className="input mt-1"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
          />
        </div>
      </div>
      <div>
        <label className="label" htmlFor="newCustomerEmail">
          Email (opcionalno)
        </label>
        <input
          id="newCustomerEmail"
          name="newCustomerEmail"
          type="email"
          className="input mt-1"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </div>
    </div>
  );
}
