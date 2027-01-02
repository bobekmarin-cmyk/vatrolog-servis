import { prisma } from "@/lib/prisma";
import PlatformTabs from "@/components/PlatformTabs";
import PlatformCatalogManager from "@/components/PlatformCatalogManager";
import Link from "next/link";
import { requirePlatformSession } from "@/lib/platformAuth";

export const dynamic = "force-dynamic";

export default async function PlatformCatalogPage() {
  await requirePlatformSession();
  const [agents, constructions] = await Promise.all([
    prisma.agentType.findMany({
      orderBy: [{ sortOrder: "asc" }, { label: "asc" }],
    }),
    prisma.construction.findMany({
      orderBy: [{ sortOrder: "asc" }, { label: "asc" }],
    }),
  ]);

  return (
    <main className="max-w-5xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Katalog</h1>
        <p className="mt-1 text-sm text-[#55565c]">
          Upravljanje izvedbama i sredstvima gašenja na cijeloj platformi.
        </p>
      </div>

      <PlatformTabs
        tabs={[
          { id: "constructions", label: "Izvedbe" },
          { id: "agents", label: "Sredstva gašenja" },
          { id: "types", label: "Tipovi aparata" },
        ]}
      >
        <PlatformCatalogManager mode="constructions" constructions={constructions} />
        <PlatformCatalogManager mode="agents" agents={agents} />
        <p className="surface p-4 text-sm">
          Tipove aparata, favorite i njihov redoslijed uređuješ zasebno za svakog proizvođača.
          Otvori <Link href="/platform/manufacturers" className="text-[#b41238] underline">Proizvođače</Link>,
          odaberi proizvođača i otvori karticu „Aparati”.
        </p>
      </PlatformTabs>
    </main>
  );
}
