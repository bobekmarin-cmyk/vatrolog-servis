import { sendManualDocument } from "@/lib/manualDocumentMail";

export const runtime = "nodejs";

export async function POST(req: Request) {
  return sendManualDocument(req, { adminRegisterOnly: true });
}
