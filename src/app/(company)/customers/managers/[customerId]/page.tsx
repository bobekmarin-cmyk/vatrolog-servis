import { redirect } from "next/navigation";

export default async function BuildingManagerDetailRedirectPage({
  params,
}: {
  params: Promise<{ customerId: string }>;
}) {
  const { customerId } = await params;
  redirect(`/customers?managerSettings=${encodeURIComponent(customerId)}`);
}
