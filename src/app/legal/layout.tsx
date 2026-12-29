import PublicShell from "../_landing/PublicShell";

export default function LegalLayout({ children }: { children: React.ReactNode }) {
  return <PublicShell variant="doc">{children}</PublicShell>;
}
