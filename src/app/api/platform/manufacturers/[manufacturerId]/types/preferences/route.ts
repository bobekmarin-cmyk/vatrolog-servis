import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getPlatformSession } from "@/lib/platformAuth";
import { prisma } from "@/lib/prisma";

const position = z.strictObject({ id: z.string().min(1), sortOrder: z.int32() });
const change = z.union([
  z.strictObject({ id: z.string().min(1), favorite: z.boolean() }),
  z.strictObject({
    constructionId: z.string().min(1),
    swap: z.tuple([position, position]),
  }).refine(({ swap: [a, b] }) => a.id !== b.id && a.sortOrder !== b.sortOrder),
]);

export async function POST(
  req: Request,
  { params }: { params: Promise<{ manufacturerId: string }> },
) {
  if (!(await getPlatformSession())) {
    return NextResponse.json({ error: "Niste prijavljeni na platformu." }, { status: 401 });
  }
  const parsed = change.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Neispravni podaci o tipu aparata." }, { status: 400 });
  }

  const { manufacturerId } = await params;
  const link = (extinguisherTypeId: string) => ({
    manufacturerId_extinguisherTypeId: { manufacturerId, extinguisherTypeId },
  });
  const data = parsed.data;
  try {
    if ("id" in data) {
      await prisma.manufacturerExtinguisherType.update({
        where: link(data.id),
        data: { favorite: data.favorite },
      });
    } else {
      // Oba favorita moraju još pripadati istoj izvedbi i biti na očekivanim mjestima.
      const [a, b] = data.swap.sort((x, y) => x.id.localeCompare(y.id));
      await prisma.$transaction([a, b].map(({ id, sortOrder }) =>
        prisma.manufacturerExtinguisherType.update({
          where: {
            ...link(id),
            sortOrder,
            favorite: true,
            extinguisherType: { constructionId: data.constructionId },
          },
          data: { sortOrder: id === a.id ? b.sortOrder : a.sortOrder },
        }),
      ));
    }
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
      return NextResponse.json({ error: "Popis se promijenio. Osvježi stranicu." }, { status: 409 });
    }
    throw error;
  }
  return NextResponse.json({ ok: true });
}
