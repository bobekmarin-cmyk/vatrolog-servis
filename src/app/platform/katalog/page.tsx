import { prisma } from "@/lib/prisma";
import PlatformTabs from "@/components/PlatformTabs";
import PlatformCatalogManager from "@/components/PlatformCatalogManager";
import PlatformTypeOrder from "@/components/PlatformTypeOrder";
import { loadExtinguisherTypes } from "@/lib/extinguisherFormCatalog";
import { requirePlatformSession } from "@/lib/platformAuth";

export const dynamic = "force-dynamic";

export default async function PlatformCatalogPage() {
  await requirePlatformSession();
  const [agents, constructions, types] = await Promise.all([
    prisma.agentType.findMany({
      orderBy: [{ sortOrder: "asc" }, { label: "asc" }],
    }),
    prisma.construction.findMany({
      orderBy: [{ sortOrder: "asc" }, { label: "asc" }],
    }),
    loadExtinguisherTypes(),
  ]);

  return (
    <main className="max-w-5xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Katalog</h1>
        <p className="mt-1 text-sm text-[#55565c]">
          Upravljanje izvedbama, sredstvima gašenja i redoslijedom tipova aparata na cijeloj platformi.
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
        <PlatformTypeOrder types={types} />
      </PlatformTabs>
    </main>
  );
}
