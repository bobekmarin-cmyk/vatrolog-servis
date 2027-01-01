import { redirect } from "next/navigation";
import { registryRedirect, type SearchParams } from "../../otpremnice/registry";

export default async function LegacyDeliveryNotes({ searchParams }: { searchParams: Promise<SearchParams> }) {
  redirect(registryRedirect(await searchParams));
}
