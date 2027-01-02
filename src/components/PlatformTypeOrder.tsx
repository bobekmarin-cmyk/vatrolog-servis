"use client";

import { ArrowDown, ArrowUp, Star } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { ExtinguisherFormType } from "@/lib/extinguisherFormCatalog";
import { formatTypeChoice } from "@/lib/formatExtinguisherType";

const button =
  "inline-flex size-9 items-center justify-center rounded-md border border-[#dadadd] enabled:hover:bg-[#fff2f4] disabled:opacity-30 focus-visible:outline-2 focus-visible:outline-[#b41238]";

export default function PlatformTypeOrder({ types }: { types: ExtinguisherFormType[] }) {
  const router = useRouter();
  const [busy, startTransition] = useTransition();
  const [error, setError] = useState("");

  function save(type: ExtinguisherFormType, neighbor?: ExtinguisherFormType) {
    const payload = neighbor
      ? { swap: [type, neighbor].map(({ id, sortOrder }) => ({ id, sortOrder })), favorite: type.favorite }
      : { id: type.id, favorite: !type.favorite };
    setError("");
    startTransition(async () => {
      try {
        const response = await fetch("/api/platform/catalog/types", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        if (!response.ok) {
          const data = await response.json();
          setError(data.error ?? "Promjena nije spremljena.");
          return;
        }
        router.refresh();
      } catch {
        setError("Promjena nije spremljena. Pokušaj ponovno.");
      }
    });
  }

  return (
    <section className="space-y-4" aria-busy={busy}>
      <p className="text-sm text-[#55565c]">
        Zvjezdicom označi najčešće tipove. Na nalogu se favoriti biraju gumbom, a ostali tipovi iz padajućeg
        popisa. Strelicama mijenjaš redoslijed unutar skupine. Promjene se automatski spremaju za sve
        proizvođače i servise.
      </p>
      {error && (
        <p role="alert" className="text-sm text-rose-800">
          {error}
        </p>
      )}
      {!types.length && <p className="text-sm">Još nema tipova aparata.</p>}
      {[true, false].map((favorite) => {
        const group = types.filter((t) => t.favorite === favorite);
        if (!group.length) return null;
        return (
          <div key={String(favorite)} className="surface overflow-hidden">
            <h3 className="bg-[#f6f6f5] px-4 py-2 text-sm font-semibold">
              {favorite ? "Favoriti" : group.length === types.length ? "Svi tipovi" : "Ostali tipovi"}
            </h3>
            <ol className="divide-y divide-[#dadadd]">
              {group.map((type, index) => {
                const { label: name } = formatTypeChoice(type);
                const action = favorite ? "Ukloni iz favorita" : "Dodaj u favorite";
                return (
                  <li key={type.id} className="flex items-center gap-2 px-3 py-2 text-sm sm:gap-3">
                    <button
                      type="button"
                      className={`${button} shrink-0 ${favorite ? "text-[#b41238]" : "text-[#55565c]"}`}
                      aria-pressed={favorite}
                      aria-label={`${action}: ${name}`}
                      title={action}
                      disabled={busy}
                      onClick={() => save(type)}
                    >
                      <Star size={17} fill={favorite ? "currentColor" : "none"} aria-hidden />
                    </button>
                    <span className="min-w-0 flex-1 break-words font-medium">{name}</span>
                    {[-1, 1].map((step) => {
                      const neighbor = group[index + step];
                      const Icon = step < 0 ? ArrowUp : ArrowDown;
                      const label = step < 0 ? "Pomakni gore" : "Pomakni dolje";
                      return (
                        <button
                          key={step}
                          type="button"
                          className={button}
                          aria-label={`${label}: ${name}`}
                          title={label}
                          disabled={busy || !neighbor}
                          onClick={() => save(type, neighbor)}
                        >
                          <Icon size={16} aria-hidden />
                        </button>
                      );
                    })}
                  </li>
                );
              })}
            </ol>
          </div>
        );
      })}
    </section>
  );
}
