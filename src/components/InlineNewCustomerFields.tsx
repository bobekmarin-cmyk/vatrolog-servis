"use client";

import CustomerIdentityForm from "@/components/CustomerIdentityForm";

export default function InlineNewCustomerFields({
  seedQuery,
  onBlockingChange,
}: {
  seedQuery: string;
  onBlockingChange?: (blocked: boolean) => void;
}) {
  const digits = seedQuery.replace(/\D/g, "");
  const seedOib = digits.length === 11 && digits === seedQuery.trim() ? digits : "";

  return (
    <div className="space-y-3 rounded-md border border-[#dadadd] bg-white p-3">
      <input type="hidden" name="createCustomer" value="1" />
      <div>
        <div className="text-sm font-medium text-[#1d1d1f]">Novi kupac</div>
        <p className="help">
          Kupac nije pronađen. Unesi podatke ovdje — kupac i radni nalog spremaju se zajedno.
        </p>
      </div>
      <CustomerIdentityForm namePrefix="newCustomer" seedOib={seedOib} onBlockingChange={onBlockingChange} />
    </div>
  );
}
