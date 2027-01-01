import type { Metadata } from "next";
import MobilePortal from "./MobilePortal";

export const metadata: Metadata = {
  title: "Potpis otpremnica",
  robots: { index: false, follow: false },
};

export default function MobileDeliveryPage() {
  return <MobilePortal />;
}
