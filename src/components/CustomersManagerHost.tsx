"use client";

import { useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Settings } from "lucide-react";
import ManagerSettingsPanel from "@/components/ManagerSettingsPanel";
import AddManagerDialog from "@/components/AddManagerDialog";

export function ManagerSettingsButton({ customerId, name }: { customerId: string; name: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  function open() {
    const next = new URLSearchParams(searchParams.toString());
    next.set("managerSettings", customerId);
    router.replace(`${pathname}?${next.toString()}`, { scroll: false });
  }

  return (
    <button
      type="button"
      className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[#dadadd] text-[#55565c] transition-colors hover:border-[#b41238] hover:bg-[#fff2f4] hover:text-[#b41238]"
      title="Postavke upravitelja"
      aria-label={`Postavke upravitelja ${name}`}
      onClick={open}
    >
      <Settings size={14} strokeWidth={1.75} aria-hidden />
    </button>
  );
}

export default function CustomersManagerHost() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const managerSettings = (searchParams.get("managerSettings") ?? "").trim() || null;
  const [addOpen, setAddOpen] = useState(false);

  function closeSettings() {
    const next = new URLSearchParams(searchParams.toString());
    next.delete("managerSettings");
    const qs = next.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }

  return (
    <>
      <button type="button" className="btn btn-outline px-4" onClick={() => setAddOpen(true)}>
        Dodaj upravitelja
      </button>
      <AddManagerDialog open={addOpen} onClose={() => setAddOpen(false)} />
      <ManagerSettingsPanel
        key={managerSettings ?? "closed"}
        customerId={managerSettings}
        open={Boolean(managerSettings)}
        onClose={closeSettings}
      />
    </>
  );
}
