import Link from "next/link";
import { Logo } from "./Shared";

const features = [
  ["Kupci, odjeli i lokacije", "Povežite svaki aparat s lokacijom kod kupca. Pretražujte naloge i pratite povijest pregleda."],
  ["Katalozi aparata i ovlaštenja", "Odaberite proizvođača, tip, medij i izvedbu aparata. Vodite ovlaštenja i šifre po proizvođačima."],
  ["Radionica, vozila i izvještaji", "Dodijelite zasebne račune radionici i vozilima. Pratite mjesečni raspored i učinak svakog servisera."],
  ["Dijelovi i evidencijske naljepnice", "Pratite stanje po proizvođaču ili uvozniku. Pronađite dio po tvorničkoj šifri i postavite minimalne zalihe."],
  ["Dokumenti i obavijesti", "Šaljite PDF dokumente i podsjetnike o nadolazećem servisu preko vlastitog Gmail ili SMTP računa."],
];

const questions = [
  ["Tko može koristiti VatroLog?", "Servisi vatrogasnih aparata u Hrvatskoj, od obrta i tvrtki do vatrogasnih društava. Administrator, radionice i servisna vozila mogu imati zasebne račune."],
  ["Mogu li raditi na tabletu ili mobitelu?", "Da. Za puni opseg funkcija preporučujemo računalo i QR skener. Skener dobivate bez naknade uz potpisivanje ugovora."],
  ["Trebam li internet u radionici?", "Da. VatroLog je web-aplikacija za koju je potrebna internetska veza."],
  ["Što je s podacima iz Excela?", "Možemo pomoći s početnim unosom kupaca i osnovnih podataka. Uvoz starih evidencija i radnih naloga iz drugih sustava trenutačno nije dostupan."],
  ["Kako su zaštićeni podaci?", "Svaka tvrtka vidi samo svoje podatke. Za obradu podataka prema GDPR-u dostupni su ugovor o obradi podataka (DPA), pravila privatnosti i uvjeti korištenja."],
  ["Kada počinje probno razdoblje?", "Zahtjev pregledavamo ručno. U roku jednog radnog dana šaljemo pozivnicu e-poštom. Mi pripremamo korisnička imena, a 30 dana počinje kad postavite lozinke. Moguće je dogovoriti i besplatno produljenje."],
  ["Kome se mogu javiti tijekom probe?", "Pomažemo pri početnom postavljanju. Podrška telefonom i e-poštom dostupna je i tijekom probnog rada i nakon njega."],
];

function Details({ data }: { data: string[][] }) {
  return (
    <div>
      {data.map(([title, text]) => (
        <details key={title}>
          <summary>{title}</summary>
          <p>{text}</p>
        </details>
      ))}
    </div>
  );
}

export function Features() {
  return (
    <section id="znacajke" className="vl-section">
      <div className="vl-wrap vl-columns vl-info">
        <div>
          <h2>Od kupca do zadnje naljepnice.</h2>
          <p>Razvijeno u suradnji sa serviserima vatrogasnih aparata u Hrvatskoj.</p>
        </div>
        <Details data={features} />
      </div>
    </section>
  );
}

export function Pricing({ isAuthenticated }: { isAuthenticated: boolean }) {
  return (
    <section id="cijene" className="vl-section vl-trial">
      <div className="vl-wrap vl-columns">
        <div>
          <h2>30 dana za 0 €</h2>
          <p>Sve funkcije, neograničen broj naloga i aparata te pomoć pri postavljanju. Bez kartice i automatske naplate.</p>
          <div className="vl-actions">
            <Link className="vl-cta" href={isAuthenticated ? "/dashboard" : "/register"}>
              {isAuthenticated ? "Otvori aplikaciju" : "Zatraži probni pristup"}
            </Link>
            <a className="vl-link" href="#kontakt">Dogovori prezentaciju</a>
          </div>
        </div>
        <div>
          <h3>Nakon probnog rada</h3>
          <p>Cijenu i uvjete dogovaramo prema broju korisnika, vozila i načinu rada radionice. Ugovor uključuje održavanje, zakonske prilagodbe i ažuriranje kataloga. O posebnim potrebama razgovaramo s vama.</p>
        </div>
      </div>
    </section>
  );
}

export function Faq() {
  return (
    <section id="faq" className="vl-section">
      <div className="vl-wrap vl-columns vl-info">
        <h2>Česta pitanja</h2>
        <Details data={questions} />
      </div>
    </section>
  );
}

export function Contact() {
  return (
    <section id="kontakt" className="vl-section vl-muted">
      <div className="vl-wrap vl-columns">
        <div>
          <h2>Pogledajte kako bi VatroLog radio u vašoj radionici.</h2>
          <p>Dogovorite besplatnu prezentaciju u svom servisu ili kratak razgovor telefonom.</p>
        </div>
        <address>
          <a href="tel:+385976123983">097 612 3983</a>
          <a href="mailto:info@vatrolog.com?subject=Prezentacija%20VatroLoga">info@vatrolog.com</a>
          <small>Radnim danom od 7 do 17 h (Zagreb)</small>
        </address>
      </div>
    </section>
  );
}

export function Footer() {
  return (
    <footer className="vl-wrap vl-bar">
      <a href="#top" aria-label="Povratak na vrh"><Logo /></a>
      <nav aria-label="Podnožje">
        <Link href="/legal/terms">Uvjeti korištenja</Link>
        <Link href="/legal/privacy">Privatnost</Link>
        <Link href="/legal/dpa">DPA</Link>
        <Link href="/legal/google-api">Gmail integracija</Link>
        <Link href="/legal/impressum">Impressum</Link>
        <Link href="/register">Probni pristup</Link>
        <Link href="/login">Prijava</Link>
      </nav>
      <small>© {new Date().getFullYear()} VatroLog</small>
    </footer>
  );
}
