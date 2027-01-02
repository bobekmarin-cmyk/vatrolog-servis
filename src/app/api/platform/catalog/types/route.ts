import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import { invalidateExtinguisherFormCatalog } from "@/lib/extinguisherFormCatalog";
import { getPlatformSession } from "@/lib/platformAuth";
import { prisma } from "@/lib/prisma";

const position = z.object({ id: z.string().min(1), sortOrder: z.int32() });
const change = z.union([
  z.strictObject({ id: z.string().min(1), favorite: z.boolean() }),
  z
    .strictObject({ swap: z.tuple([position, position]), favorite: z.boolean() })
    .refine(({ swap: [a, b] }) => a.id !== b.id && a.sortOrder !== b.sortOrder),
]);

export async function POST(req: Request) {
  if (!(await getPlatformSession())) {
    return NextResponse.json({ error: "Niste prijavljeni (platform)." }, { status: 401 });
  }
  const parsed = change.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Neispravni podaci o tipu aparata." }, { status: 400 });
  }

  const data = parsed.data;
  try {
    if ("id" in data) {
      await prisma.extinguisherType.update({ where: { id: data.id }, data: { favorite: data.favorite } });
    } else {
      // Uvjet na stare pozicije i grupu sprječava prepisivanje tuđih izmjena.
      const [a, b] = data.swap.sort((x, y) => x.id.localeCompare(y.id));
      await prisma.$transaction([
        prisma.extinguisherType.update({
          where: { ...a, favorite: data.favorite },
          data: { sortOrder: b.sortOrder },
        }),
        prisma.extinguisherType.update({
          where: { ...b, favorite: data.favorite },
          data: { sortOrder: a.sortOrder },
        }),
      ]);
    }
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
      return NextResponse.json({ error: "Popis se promijenio. Osvježi stranicu." }, { status: 409 });
    }
    throw error;
  }
  invalidateExtinguisherFormCatalog();
  return NextResponse.json({ ok: true });
}
