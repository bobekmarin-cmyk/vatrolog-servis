import Link from "next/link";
import { redirect } from "next/navigation";
import { Check, FileText, Search, X } from "lucide-react";
import ExistingDeliverySignatureButton from "@/components/ExistingDeliverySignatureButton";
import Pagination from "@/components/Pagination";
import { deliveryPdfUrl } from "@/components/issueWorkshopDelivery";
import { getSession } from "@/lib/auth";
import { FEATURE_KEYS, getCompanyFeatures, isFeatureEnabledForRole } from "@/lib/companyFeatures";
import { formatDateDdMmYyyy, formatDateTimeHr } from "@/lib/dateFormat";
import { getCompanyPlan, planAllows, planUpgradeMessage } from "@/lib/subscriptionPlan";
import { getTenantMailStatus } from "@/lib/tenantMail";
import RegistryMail, { PendingMailRefresh } from "./RegistryMail";
import { noteActions, pageSize, registryFilters, registryPath, type SearchParams } from "./registry";
import { loadRegistry } from "./registryData";
import styles from "./registry.module.css";

export const metadata = { title: "Otpremnice" };

export default async function DeliveryNotesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (session.role !== "ADMIN") redirect("/dashboard");
  const features = await getCompanyFeatures(session.companyId);
  if (!isFeatureEnabledForRole(session.role, features, FEATURE_KEYS.WORK_ORDERS)) redirect("/?forbidden=1");
  const query = registryFilters(await searchParams);
  const { filters } = query;
  const filtered = Object.values(filters).some(Boolean);
  const [{ notes, current, total, statuses }, plan, mail] = await Promise.all([
    loadRegistry(session.companyId, query),
    getCompanyPlan(session.companyId),
    getTenantMailStatus(session.companyId),
  ]);
  const mailDisabled = !planAllows(plan, "MAIL_SENDING") ? planUpgradeMessage("MAIL_SENDING")
    : !mail.activeProvider ? "E-pošta nije konfigurirana." : undefined;
  const pagination = { basePath: registryPath, params: filters, page: current, pageSize, total };

  return (
    <main className={`${styles.registry} space-y-5`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">Evidencija otpremnica</h1>
        <Link className="btn btn-outline" href="/work-orders">← Radni nalozi</Link>
      </div>

      <form key={JSON.stringify(filters)} method="get" action={registryPath}
        className={`surface ${styles.filters}`} aria-label="Filtri otpremnica">
        <label className="label">
          Pretraga
          <input type="search" name="q" className="input" defaultValue={filters.q}
            placeholder="Broj otpremnice, nalog ili kupac" />
        </label>
        <label className="label">
          Izdano od
          <input type="date" name="from" className="input" defaultValue={filters.from} />
        </label>
        <label className="label">
          Izdano do
          <input type="date" name="to" className="input" defaultValue={filters.to} />
        </label>
        <label className="label">
          Status
          <select name="status" className="input" defaultValue={filters.status}>
            <option value="">Svi statusi</option>
            <option value="active">Aktivna</option>
            <option value="replaced">Zamijenjena</option>
            <option value="processing">U obradi</option>
          </select>
        </label>
        <label className="label">
          Potpis
          <select name="signed" className="input" defaultValue={filters.signed}>
            <option value="">Sve</option>
            <option value="yes">Potpisane</option>
            <option value="no">Nepotpisane</option>
          </select>
        </label>
        <div className="flex gap-2">
          <button className="btn btn-primary h-9 flex-1" type="submit">
            <Search size={16} aria-hidden /> Traži
          </button>
          {filtered && (
            <Link href={registryPath} className="btn btn-outline size-9 p-0" aria-label="Očisti filtre" title="Očisti filtre">
              <X size={16} aria-hidden />
            </Link>
          )}
        </div>
      </form>

      <section className={`surface ${styles.results}`} aria-label="Izdane otpremnice">
        <Pagination {...pagination} />
        {Array.from(statuses.values()).some((row) => row.status === "PENDING") && <PendingMailRefresh />}
        {notes.length === 0 ? (
          <p className="border-t border-[#dadadd] p-6 text-center text-sm text-[#55565c]">
            {filtered ? <>Nema otpremnica za odabrane filtre. <Link className="underline" href={registryPath}>Očisti filtre</Link></>
              : "Još nema izdanih otpremnica."}
          </p>
        ) : (
          <table className={`${styles.table} w-full text-left text-sm`}>
            <thead className="bg-[#f6f6f5] text-xs text-[#55565c]">
              <tr>
                <th scope="col">Otpremnica</th>
                <th scope="col">Izdana</th>
                <th scope="col">Radni nalog</th>
                <th scope="col">Kupac</th>
                <th scope="col">Izdao</th>
                <th scope="col">Status</th>
                <th scope="col">Potpis</th>
                <th scope="col" className="text-right">Dokumenti</th>
              </tr>
            </thead>
            <tbody>
              {notes.map((note) => {
                const { archive, sign, mail: canMail } = noteActions(note);
                const pdf = deliveryPdfUrl(note.workOrderId, note.id);
                const pdfTitle = `Otvori PDF otpremnice ${note.number}`;
                const unavailable = !note.ready ? "PDF je u obradi." : "Radni nalog nije zaključan.";
                const customer = note.customerName || "—";
                return (
                  <tr key={note.id} className="hover:bg-[#f6f6f5]/70">
                    <td className={`${styles.number} font-semibold`}>
                      {archive ? (
                        <a className="underline underline-offset-2" href={pdf} target="_blank" rel="noopener" title={pdfTitle}>
                          {note.number}
                        </a>
                      ) : <span title={unavailable}>{note.number}</span>}
                    </td>
                    <td className={styles.issued}>
                      <span className={styles.caption}>Izdana </span>
                      <time dateTime={note.issuedAt.toISOString()} title={formatDateTimeHr(note.issuedAt)}>
                        {formatDateDdMmYyyy(note.issuedAt)}
                      </time>
                    </td>
                    <td className={styles.order}>
                      <span className={styles.caption}>Nalog </span>
                      <Link className="text-[#b41238] hover:underline" href={`/work-orders/${note.workOrderId}`} prefetch={false}>
                        {note.orderNumber}
                      </Link>
                    </td>
                    <td className={styles.customer}>{customer}</td>
                    <td className={`${styles.issuer} text-xs text-[#55565c]`}>
                      <span className={styles.caption}>Izdao </span>{note.issuedBy ?? "—"}
                    </td>
                    <td className={styles.status}>
                      {note.supersededAt ? <span className="badge badge-neutral badge-tight">Zamijenjena</span>
                        : note.ready ? <span className="badge badge-success badge-tight">Aktivna</span>
                        : <span className="badge badge-warning badge-tight">U obradi</span>}
                    </td>
                    <td className={styles.signature}>
                      {note.signedAt ? (
                        <time className="inline-flex items-center gap-1 whitespace-nowrap text-emerald-800"
                          dateTime={note.signedAt.toISOString()} title={`Potpisana ${formatDateTimeHr(note.signedAt)} (Zagreb)`}>
                          <Check size={16} strokeWidth={2.5} aria-hidden />
                          <span>
                            <span className={styles.caption}>Potpisana </span>{formatDateDdMmYyyy(note.signedAt)}
                          </span>
                        </time>
                      ) : sign ? (
                        <ExistingDeliverySignatureButton workOrderId={note.workOrderId} deliveryNoteId={note.id} />
                      ) : <span className="text-xs text-[#55565c]">Bez potpisa</span>}
                    </td>
                    <td className={styles.actions}>
                      <div className="flex justify-end gap-1.5">
                        {archive ? (
                          <a className="btn btn-outline size-8 p-0 text-[#55565c]" href={pdf} target="_blank"
                            rel="noopener" aria-label={pdfTitle} title={pdfTitle}>
                            <FileText size={15} strokeWidth={1.75} aria-hidden />
                          </a>
                        ) : (
                          <button type="button" disabled className="btn btn-outline size-8 p-0 opacity-40"
                            title={unavailable} aria-label={unavailable}>
                            <FileText size={15} strokeWidth={1.75} aria-hidden />
                          </button>
                        )}
                        <RegistryMail workOrderId={note.workOrderId} orderNumber={note.orderNumber}
                          deliveryNoteId={note.id} number={note.number} customerName={customer}
                          customerEmail={canMail ? note.customerEmail : null} mailDisabled={mailDisabled}
                          status={statuses.get(note.id)?.status ?? "UNSENT"}
                          readOnly={canMail ? undefined : note.supersededAt ? "Zamijenjena otpremnica"
                            : !archive ? unavailable : "Primatelj ne odgovara nalogu."} />
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        {total > pageSize && <Pagination {...pagination} />}
      </section>
    </main>
  );
}
