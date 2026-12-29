"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

const STORAGE_KEY = "vatrolog_cookie_ack_v1";

export default function CookieBanner(): React.ReactElement | null {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    try {
      if (typeof window === "undefined") return;
      const acked = window.localStorage.getItem(STORAGE_KEY);
      if (!acked) queueMicrotask(() => setVisible(true));
    } catch {
      // ignore
    }
  }, []);

  if (!visible) return null;

  const accept = (): void => {
    try {
      window.localStorage.setItem(STORAGE_KEY, new Date().toISOString());
    } catch {
      // ignore
    }
    setVisible(false);
  };

  return (
    <div className="fixed inset-x-0 bottom-0 z-[100] px-4 pb-4 pointer-events-none">
      <div className="mx-auto max-w-4xl pointer-events-auto rounded-md border border-[#dadadd] bg-white p-4 flex flex-col md:flex-row items-start md:items-center gap-3">
        <div className="flex-1 text-sm text-[#1d1d1f]">
          <strong>Kolačići:</strong> Koristimo isključivo nužne kolačiće za autentifikaciju i sigurnost (sesija, CSRF).
          Ne koristimo marketinške kolačiće. Više u{" "}
          <Link href="/legal/privacy" className="text-red-600 hover:underline">Politici privatnosti</Link>.
        </div>
        <button
          type="button"
          onClick={accept}
          className="shrink-0 whitespace-nowrap rounded-md bg-[#1d1d1f] px-4 py-2 text-sm font-semibold text-white hover:bg-[#3a3a3c]"
        >
          U redu, razumijem
        </button>
      </div>
    </div>
  );
}
