export const metadata = {
  title: "Ugovor o obradi podataka (DPA) — VatroLog",
  alternates: { canonical: "/legal/dpa" },
};

export default function DpaPage() {
  return (
    <article>
      <h1>Ugovor o obradi osobnih podataka (DPA)</h1>
      <p className="vl-doc-meta">Sastavni dio Uvjeta korištenja. Zadnje ažuriranje: 13. svibnja 2026.</p>

      <p>
        Ovim Ugovorom o obradi podataka (u daljnjem tekstu: „DPA”) uređuje se odnos između <strong>Kupca</strong> kao voditelja obrade
        i <strong>VatroLog-a</strong> kao izvršitelja obrade, u smislu članka 28. GDPR-a.
      </p>

      <h2>1. Predmet obrade</h2>
      <p>
        VatroLog obrađuje osobne podatke u ime Kupca isključivo radi pružanja ugovorene SaaS usluge (evidencija servisa, izdavanje upisnika i računa, obavijesti).
      </p>

      <h2>2. Trajanje obrade</h2>
      <p>Obrada traje tijekom trajanja pretplate Kupca + 30 dana grace period za izvoz podataka.</p>

      <h2>3. Vrste osobnih podataka i kategorije ispitanika</h2>
      <ul>
        <li>Kontakt podaci kupaca Kupca (ime, adresa, email, telefon, OIB).</li>
        <li>Podaci djelatnika Kupca koji se prijavljuju u aplikaciju.</li>
        <li>Podaci o servisiranim aparatima i uslugama.</li>
      </ul>

      <h2>4. Obveze izvršitelja obrade (VatroLog)</h2>
      <ul>
        <li>Obrađuje podatke samo po dokumentiranim uputama Kupca.</li>
        <li>Osigurava povjerljivost osoba koje pristupaju podacima.</li>
        <li>Implementira odgovarajuće tehničke i organizacijske mjere (šifriranje u prijenosu, hashiranje lozinki, RBAC, audit log, rate limiting, backupi).</li>
        <li>Obavještava Kupca bez odgode u slučaju povrede osobnih podataka (najkasnije 72 sata).</li>
        <li>Pomaže Kupcu u odgovaranju na zahtjeve ispitanika (pristup, ispravak, brisanje, prenosivost).</li>
        <li>Po raskidu briše ili vraća sve osobne podatke Kupcu (osim ako propis nalaže čuvanje).</li>
      </ul>

      <h2>5. Podizvršitelji</h2>
      <p>Kupac ovim DPA-om daje opće odobrenje za angažman sljedećih podizvršitelja:</p>
      <div className="vl-doc-table-wrap">
        <table className="vl-doc-table">
          <thead>
            <tr><th>Podizvršitelj</th><th>Svrha</th><th>Lokacija</th></tr>
          </thead>
          <tbody>
            <tr><td>Vercel Inc.</td><td>Hosting aplikacije</td><td>EU (Frankfurt)</td></tr>
            <tr><td>Cloudflare Inc.</td><td>CDN i R2 object storage</td><td>EU / globalno</td></tr>
            <tr><td>Stripe Inc.</td><td>Naplata pretplate</td><td>Irska / SAD (SCC)</td></tr>
            <tr><td>Sentry</td><td>Error tracking</td><td>EU</td></tr>
            <tr><td>Upstash</td><td>Redis rate limiting</td><td>EU</td></tr>
            <tr><td>Google LLC (Gmail API)</td><td>Slanje servisnih i transakcijskih e-mailova iz korisničkog Gmail računa (opcionalna integracija); pristup samo putem scopeova <code>gmail.send</code> i <code>userinfo.email</code></td><td>SAD (SCC)</td></tr>
          </tbody>
        </table>
      </div>
      <p>O promjenama podizvršitelja obavještavamo Kupca najmanje 30 dana unaprijed uz pravo prigovora.</p>

      <h2>6. Prijenos u treće zemlje</h2>
      <p>
        Gdje se podaci prenose izvan EU/EGP, primjenjuju se Standardne ugovorne klauzule (2021/914/EU) ili druga odgovarajuća zaštita.
      </p>

      <h2>7. Revizija</h2>
      <p>
        Kupac može jednom godišnje zatražiti dokaze usklađenosti (izvještaj o sigurnosnim mjerama, SOC 2 ili usporedivi izvještaj).
      </p>

      <h2>8. Odgovornost</h2>
      <p>Odgovornost stranaka uređena je u skladu s člankom 82. GDPR-a i primjenjivim zakonima Republike Hrvatske.</p>

      <h2>9. Stupanje na snagu</h2>
      <p>DPA stupa na snagu prihvaćanjem Uvjeta korištenja prilikom registracije.</p>
    </article>
  );
}
