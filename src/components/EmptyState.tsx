import Link from "next/link";
import { Inbox, type LucideIcon } from "lucide-react";

type Action = {
  href: string;
  label: string;
  primary?: boolean;
};

/**
 * Generički prazno-stanje blok za liste (kupci, aparati, nalozi, ...).
 * Koristi se kao prijedlog "prvog koraka" za novog tenant-a.
 */
export default function EmptyState({
  icon: Icon = Inbox,
  title,
  description,
  actions = [],
  hint,
}: {
  icon?: LucideIcon;
  title: string;
  description?: string;
  actions?: Action[];
  hint?: string;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 px-4 py-12 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-md border border-[#dadadd] bg-white text-[#55565c]">
        <Icon size={22} strokeWidth={1.75} aria-hidden />
      </div>
      <h2 className="text-base font-semibold text-[#1d1d1f]">{title}</h2>
      {description && (
        <p className="max-w-md text-sm text-[#55565c]">{description}</p>
      )}
      {actions.length > 0 && (
        <div className="mt-1 flex flex-col gap-2 sm:flex-row">
          {actions.map((a) => (
            <Link
              key={a.href + a.label}
              href={a.href}
              className={
                a.primary
                  ? "btn btn-primary px-4 text-sm"
                  : "btn btn-outline px-4 text-sm"
              }
            >
              {a.label}
            </Link>
          ))}
        </div>
      )}
      {hint && (
        <p className="mt-2 max-w-md text-xs text-[#55565c]">{hint}</p>
      )}
    </div>
  );
}
