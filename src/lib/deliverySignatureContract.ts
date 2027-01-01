export const DELIVERY_ACCEPTANCE_TEXT = "Potvrđujem preuzimanje navedenih stavki.";

export type DeliverySignatureInput = {
  signatureDataUrl: string;
  signerName?: string;
  accepted: true;
  version: string;
};
