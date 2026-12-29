"use client";

import Link from "next/link";
import { useId, useState } from "react";

type SuccessState = {
  duplicate: boolean;
  message: string;
};

export default function RegisterForm() {
  // Subjekt
  const [companyName, setCompanyName] = useState("");
  const [oib, setOib] = useState("");
  const [street, setStreet] = useState("");
  const [city, setCity] = useState("");
  const [postalCode, setPostalCode] = useState("");

  // Kontakt
  const [contactName, setContactName] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [note, setNote] = useState("");

  const [termsAccepted, setTermsAccepted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [success, setSuccess] = useState<SuccessState | null>(null);

  // Stabilni id-evi za pravilno povezivanje labela i polja (a11y).
  const ids = {
    companyName: useId(),
    oib: useId(),
    postalCode: useId(),
    street: useId(),
    city: useId(),
    contactName: useId(),
    contactEmail: useId(),
    contactPhone: useId(),
    note: useId(),
    terms: useId(),
  };

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setFieldErrors({});

    if (!termsAccepted) {
      setFieldErrors({ termsAccepted: "Morate prihvatiti uvjete." });
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          companyName,
          oib: oib.replace(/\D/g, ""),
          street,
          city,
          postalCode,
          contactName: contactName || undefined,
          contactEmail,
          contactPhone: contactPhone || undefined,
          note: note || undefined,
          termsAccepted,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Greška. Pokušajte ponovno.");
        if (data.fields && typeof data.fields === "object") {
          setFieldErrors(data.fields as Record<string, string>);
        }
      } else {
        setSuccess({
          duplicate: Boolean(data.duplicate),
          message:
            data.message ??
            "Zahtjev je zaprimljen. Pregledat ćemo ga i javiti se na e-mail.",
        });
      }
    } catch {
      setError("Greška u komunikaciji s poslužiteljem.");
    } finally {
      setSubmitting(false);
    }
  }

  if (success) {
    return (
      <div className="vl-auth-success">
        <h3>
          {success.duplicate ? "Zahtjev je već u obradi" : "Zahtjev je zaprimljen"}
        </h3>
        <p>{success.message}</p>
        <ul>
          <li>Pregledamo zahtjev i javimo se u roku 1 radnog dana.</li>
          <li>Ako odobrimo, dobit ćete e-mail s pozivnicom za postavljanje lozinki.</li>
          <li>Probni rad od 30 dana kreće tek nakon odobrenja i prihvaćanja pozivnice.</li>
        </ul>
        <Link href="/" className="vl-cta">
          Natrag na početnu
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="vl-auth-form">
      <div className="vl-auth-register-grid">
      <fieldset className="vl-auth-fieldset">
        <legend>Podaci o subjektu</legend>

        <div>
          <label htmlFor={ids.companyName} className="label">
            Naziv tvrtke / obrta / udruge
          </label>
          <input
            id={ids.companyName}
            required
            value={companyName}
            onChange={(e) => setCompanyName(e.target.value)}
            className="input"
          />
          {fieldErrors.companyName && (
            <p className="vl-auth-field-error">{fieldErrors.companyName}</p>
          )}
        </div>

        <div className="vl-auth-grid">
          <div>
            <label htmlFor={ids.oib} className="label">
              OIB / matični broj
            </label>
            <input
              id={ids.oib}
              required
              maxLength={15}
              inputMode="numeric"
              value={oib}
              onChange={(e) => setOib(e.target.value.replace(/\D/g, "").slice(0, 15))}
              className="input mt-0 font-mono"
            />
            {fieldErrors.oib && <p className="vl-auth-field-error">{fieldErrors.oib}</p>}
          </div>
          <div>
            <label htmlFor={ids.postalCode} className="label">
              Poštanski broj
            </label>
            <input
              id={ids.postalCode}
              required
              value={postalCode}
              onChange={(e) =>
                setPostalCode(e.target.value.replace(/\D/g, "").slice(0, 5))
              }
              inputMode="numeric"
              className="input"
            />
            {fieldErrors.postalCode && (
              <p className="vl-auth-field-error">{fieldErrors.postalCode}</p>
            )}
          </div>
        </div>

        <div className="vl-auth-grid">
          <div>
            <label htmlFor={ids.street} className="label">
              Adresa (ulica i kućni broj)
            </label>
            <input
              id={ids.street}
              required
              value={street}
              onChange={(e) => setStreet(e.target.value)}
              className="input"
            />
            {fieldErrors.street && (
              <p className="vl-auth-field-error">{fieldErrors.street}</p>
            )}
          </div>
          <div>
            <label htmlFor={ids.city} className="label">
              Grad
            </label>
            <input
              id={ids.city}
              required
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="input"
            />
            {fieldErrors.city && <p className="vl-auth-field-error">{fieldErrors.city}</p>}
          </div>
        </div>
      </fieldset>

      <fieldset className="vl-auth-fieldset">
        <legend>Kontakt osoba</legend>

        <div>
          <label htmlFor={ids.contactName} className="label">
            Ime i prezime <span className="vl-auth-optional">(neobavezno)</span>
          </label>
          <input
            id={ids.contactName}
            value={contactName}
            onChange={(e) => setContactName(e.target.value)}
            autoComplete="name"
            className="input"
          />
        </div>

        <div className="vl-auth-grid">
          <div>
            <label htmlFor={ids.contactEmail} className="label">
              E-mail
            </label>
            <input
              id={ids.contactEmail}
              type="email"
              required
              autoComplete="email"
              value={contactEmail}
              onChange={(e) => setContactEmail(e.target.value)}
              className="input"
            />
            {fieldErrors.contactEmail && (
              <p className="vl-auth-field-error">{fieldErrors.contactEmail}</p>
            )}
          </div>
          <div>
            <label htmlFor={ids.contactPhone} className="label">
              Telefon <span className="vl-auth-optional">(neobavezno)</span>
            </label>
            <input
              id={ids.contactPhone}
              type="tel"
              value={contactPhone}
              onChange={(e) => setContactPhone(e.target.value)}
              autoComplete="tel"
              className="input"
            />
          </div>
        </div>

        <div>
          <label htmlFor={ids.note} className="label">
            Napomena <span className="vl-auth-optional">(neobavezno)</span>
          </label>
          <textarea
            id={ids.note}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={2}
            placeholder="Npr. broj radionica, postojeći sustav, željeni početak…"
            className="input textarea"
          />
        </div>
      </fieldset>
      </div>

      <label htmlFor={ids.terms} className="vl-auth-check">
        <input
          id={ids.terms}
          type="checkbox"
          checked={termsAccepted}
          onChange={(e) => setTermsAccepted(e.target.checked)}
        />
        <span>
          Prihvaćam{" "}
          <a href="/legal/terms" target="_blank">
            uvjete korištenja
          </a>{" "}
          i{" "}
          <a href="/legal/privacy" target="_blank">
            politiku privatnosti
          </a>
          .
        </span>
      </label>
      {fieldErrors.termsAccepted && (
        <p className="vl-auth-field-error">{fieldErrors.termsAccepted}</p>
      )}

      <button
        type="submit"
        disabled={submitting}
        className="btn btn-primary h-11 w-full"
      >
        {submitting ? "Šaljemo zahtjev..." : "Pošalji zahtjev za probni pristup"}
      </button>

      <p className="vl-auth-note">
        Ne tražimo lozinku ni broj kartice. Ako odobrimo zahtjev, dobit ćete e-mail s
        pozivnicom za postavljanje korisničkih računa i početak 30-dnevnog probnog rada.
      </p>

      {error && <p className="vl-auth-error">{error}</p>}
    </form>
  );
}
