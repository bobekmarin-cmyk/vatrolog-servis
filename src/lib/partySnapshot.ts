export const PARTY_SNAPSHOT_VERSION = 1;

export type PartyIdentity = {
  id: string | null;
  name: string;
  shortName: string | null;
  oib: string | null;
  street: string | null;
  postalCode: string | null;
  city: string | null;
  address: string | null;
  email: string | null;
  category: string | null;
};

export type PartySnapshot = {
  version: number;
  capturedAt: string;
  customer: PartyIdentity;
  department: { id: string; name: string; email: string | null } | null;
  building: PartyIdentity | null;
  manager: PartyIdentity | null;
  invoiceTo: "BUILDING" | "MANAGER" | null;
  managementId: string | null;
};

export function emptyPartyIdentity(): PartyIdentity {
  return {
    id: null,
    name: "",
    shortName: null,
    oib: null,
    street: null,
    postalCode: null,
    city: null,
    address: null,
    email: null,
    category: null,
  };
}
