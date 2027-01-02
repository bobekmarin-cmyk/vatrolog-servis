import { prisma } from "@/lib/prisma";

type Selection = { manufacturerId: string; extinguisherTypeId: string };

/** Postojeći aparat smije zadržati proizvođača i tip i nakon izmjene kataloga. */
export async function extinguisherSelectionError(
  companyId: string,
  { manufacturerId, extinguisherTypeId }: Selection,
  current?: Selection,
) {
  if (manufacturerId !== current?.manufacturerId) {
    const authorization = await prisma.companyManufacturerAuthorization.findUnique({
      where: { companyId_manufacturerId: { companyId, manufacturerId } },
      select: { active: true },
    });
    if (!authorization?.active) return "Nemate aktivno ovlaštenje za odabranog proizvođača.";
  } else if (extinguisherTypeId === current.extinguisherTypeId) {
    return null;
  }

  const supported = await prisma.manufacturerExtinguisherType.findUnique({
    where: { manufacturerId_extinguisherTypeId: { manufacturerId, extinguisherTypeId } },
    select: { manufacturerId: true },
  });
  return supported ? null : "Odabrani proizvođač nema unesen taj tip aparata.";
}
