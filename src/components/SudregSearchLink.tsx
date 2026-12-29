"use client";

import { sudregPublicSearchUrl } from "@/lib/sudregPublicSearch";

export default function SudregSearchLink({
  oib,
  className = "text-xs underline",
}: {
  oib?: string | null;
  className?: string;
}) {
  const digits = String(oib ?? "").replace(/\D/g, "");
  const href = sudregPublicSearchUrl(digits);
  const label =
    digits.length === 11
      ? "Otvori pretragu u Sudskom registru"
      : "Otvori Sudski registar";

  return (
    <a className={className} href={href} target="_blank" rel="noopener noreferrer">
      {label}
    </a>
  );
}
