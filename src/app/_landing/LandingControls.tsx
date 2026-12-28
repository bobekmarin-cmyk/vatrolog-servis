"use client";

import { ArrowRight, ChevronDown } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useId, useState } from "react";

export function TrialLink({ isAuthenticated }: { isAuthenticated: boolean }) {
  return (
    <Link className="vl-cta" href={isAuthenticated ? "/dashboard" : "/register"}>
      {isAuthenticated ? "Otvori aplikaciju" : (
        <>
          <span className="vl-wide">Zatraži probni pristup</span>
          <span className="vl-compact">Isprobaj besplatno</span>
        </>
      )}
      <ArrowRight className="vl-compact" size={17} aria-hidden />
    </Link>
  );
}

// Keep one server-rendered list at every width. Only the mobile layout folds it.
export function MobileDisclosure({ label, children, preview = false }: {
  label: string;
  children: ReactNode;
  preview?: boolean;
}) {
  const id = useId();
  const [expanded, setExpanded] = useState(false);
  const Icon = preview ? ChevronDown : ArrowRight;
  const toggle = (
    <button
      type="button"
      className="vl-compact vl-more"
      aria-controls={id}
      aria-expanded={expanded}
      onClick={() => setExpanded(!expanded)}
    >
      {expanded ? "Prikaži manje" : label}
      <Icon size={18} aria-hidden />
    </button>
  );

  return (
    <div>
      {!preview && toggle}
      <div id={id} className={expanded ? undefined : "vl-folded"}>{children}</div>
      {preview && toggle}
    </div>
  );
}
