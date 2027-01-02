"use client";

import { useState } from "react";

type Diff = { field: string; label: string; current: string; next: string };

export default function CustomerRegistryRefresh({
  customerId,
  dataSource,
}: {
  customerId: string;
  dataSource?: string | null;
}) {
  const known = dataSource === "COURT" || dataSource === "CTS" || dataSource === "RNO" || dataSource === "TJV" || dataSource === "RKP";
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [diffs, setDiffs] = useState<Diff[] | null>(null);
  const [proposed, setProposed] = useState<Record<string, string>>({});
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  if (!known) return null;

  async function preview() {
    setLoading(true);
    setError(null);
    setSaved(false);
    try {
      const res = await fetch(`/api/customers/${encodeURIComponent(customerId)}/registry-refresh`);
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        setError(json?.error || "Provjera trenutačno nije moguća");
        setDiffs(null);
        return;
      }
      setDiffs(Array.isArray(json?.diffs) ? json.diffs : []);
      setProposed(json?.proposed ?? {});
      setUpdatedAt(json?.updatedAt ?? null);
    } catch {
      setError("Provjera trenutačno nije moguća");
    } finally {
      setLoading(false);
    }
  }

  async function confirm() {
    if (!updatedAt) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/customers/${encodeURIComponent(customerId)}/registry-refresh`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ updatedAt, proposed }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        setError(json?.error || "Spremanje nije uspjelo.");
        return;
      }
      setSaved(true);
      setDiffs(null);
      window.location.reload();
    } catch {
      setError("Spremanje nije uspjelo.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-3">
      <button type="button" className="btn btn-outline" disabled={loading} onClick={() => void preview()}>
        {loading ? "Provjeravam registar…" : "Osvježi iz registra"}
      </button>
      {error && <p className="text-sm text-rose-700">{error}</p>}
      {saved && <p className="text-sm text-emerald-800">Podaci su osvježeni.</p>}
      {diffs && (
        <div className="space-y-2">
          {diffs.length === 0 ? (
            <p className="help">Nema promjena u odnosu na registar.</p>
          ) : (
            <div className="overflow-x-auto rounded-md border border-(--line)">
              <table className="w-full text-sm">
                <thead className="bg-(--background)">
                  <tr className="text-left text-xs font-semibold text-(--muted)">
                    <th className="p-2">Polje</th>
                    <th className="p-2">Trenutačno</th>
                    <th className="p-2">Novo</th>
                  </tr>
                </thead>
                <tbody>
                  {diffs.map((diff) => (
                    <tr key={diff.field} className="border-t border-(--line)">
                      <td className="p-2">{diff.label}</td>
                      <td className="p-2">{diff.current}</td>
                      <td className="p-2">{diff.next}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {diffs.length > 0 && (
            <button type="button" className="btn btn-primary" disabled={loading} onClick={() => void confirm()}>
              Potvrdi izmjene
            </button>
          )}
        </div>
      )}
    </div>
  );
}
