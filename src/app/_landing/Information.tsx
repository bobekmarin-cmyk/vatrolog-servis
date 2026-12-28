import { ArrowUp, Mail, Phone } from "lucide-react";
import Link from "next/link";
import { MobileDisclosure, TrialLink } from "./LandingControls";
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

function Details({ data, preview }: { data: string[][]; preview?: number[] }) {
  return data.map(([title, text], index) => (
    <details key={title} className={preview?.includes(index) ? "vl-preview" : undefined}>
      <summary>{title}</summary>
      <p>{text}</p>
    </details>
  ));
}

export function Features() {
  const intro = "Razvijeno u suradnji sa serviserima vatrogasnih aparata u Hrvatskoj.";
  return (
    <section className="vl-section vl-features">
      <div className="vl-wrap vl-columns vl-info">
        <div>
          <h2>Od kupca do zadnje naljepnice.</h2>
          <p className="vl-wide">{intro}</p>
        </div>
        <MobileDisclosure label="Sve mogućnosti">
          <p className="vl-compact">{intro}</p>
          <Details data={features} />
        </MobileDisclosure>
      </div>
    </section>
  );
}

const terms = "Cijenu i uvjete dogovaramo prema broju korisnika, vozila i načinu rada radionice. Ugovor uključuje održavanje, zakonske prilagodbe i ažuriranje kataloga. O posebnim potrebama razgovaramo s vama.";

export function Pricing({ isAuthenticated }: { isAuthenticated: boolean }) {
  return (
    <section id="cijene" className="vl-section vl-trial">
      <div className="vl-wrap vl-columns">
        <div>
          <h2>30 dana za 0 €</h2>
          <p>
            Sve funkcije, neograničen broj naloga i aparata te pomoć pri postavljanju.
            Bez kartice<span className="vl-wide"> i automatske naplate</span>.
          </p>
          <div className="vl-actions">
            <TrialLink isAuthenticated={isAuthenticated} />
            <a className="vl-link vl-wide" href="#kontakt">Dogovori prezentaciju</a>
          </div>
        </div>
        <div className="vl-wide">
          <h3>Nakon probnog rada</h3>
          <p>{terms}</p>
        </div>
        <details className="vl-compact">
          <summary>Što nakon probnog rada?</summary>
          <p>{terms} Nema automatske naplate.</p>
          <a className="vl-link" href="#kontakt">Dogovori prezentaciju</a>
        </details>
      </div>
    </section>
  );
}

export function Faq() {
  return (
    <section id="faq" className="vl-section">
      <div className="vl-wrap vl-columns vl-info">
        <h2>Česta pitanja</h2>
        <MobileDisclosure label={`Sva pitanja (${questions.length})`} preview>
          <Details data={questions} preview={[0, 1, 5]} />
        </MobileDisclosure>
      </div>
    </section>
  );
}

export function Contact() {
  return (
    <section id="kontakt" className="vl-section vl-muted">
      <div className="vl-wrap vl-columns">
        <div>
          <div className="vl-compact vl-eyebrow">Kontakt</div>
          <h2>
            <span className="vl-wide">Pogledajte kako bi VatroLog radio u vašoj radionici.</span>
            <span className="vl-compact">Želite prezentaciju u svojoj radionici?</span>
          </h2>
          <p className="vl-wide">Dogovorite besplatnu prezentaciju u svom servisu ili kratak razgovor telefonom.</p>
        </div>
        <address>
          <a href="tel:+385976123983">
            <span className="vl-wide">097 612 3983</span>
            <span className="vl-compact"><Phone size={18} aria-hidden /> Nazovi</span>
          </a>
          <a href="mailto:info@vatrolog.com?subject=Prezentacija%20VatroLoga">
            <span className="vl-wide">info@vatrolog.com</span>
            <span className="vl-compact"><Mail size={18} aria-hidden /> Pošalji upit</span>
          </a>
          <small><span className="vl-compact">097 612 3983 · </span>Radnim danom od 7 do 17 h (Zagreb)</small>
        </address>
      </div>
    </section>
  );
}

export function Footer() {
  return (
    <footer className="vl-wrap vl-bar">
      <a href="#top" aria-label="Povratak na vrh"><Logo /></a>
      <a className="vl-compact" href="#top">Na vrh <ArrowUp size={15} aria-hidden /></a>
      <nav aria-label="Podnožje">
        <Link href="/legal/terms">Uvjeti<span className="vl-wide"> korištenja</span></Link>
        <Link href="/legal/privacy">Privatnost</Link>
        <Link href="/legal/dpa">DPA</Link>
        <Link href="/legal/google-api"><span className="vl-wide">Gmail integracija</span><span className="vl-compact">Google API</span></Link>
        <Link href="/legal/impressum">Impressum</Link>
        <Link href="/register">Probni pristup</Link>
        <Link href="/login">Prijava</Link>
      </nav>
      <small>© {new Date().getFullYear()} VatroLog</small>
    </footer>
  );
}
