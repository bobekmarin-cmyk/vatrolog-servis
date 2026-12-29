import PublicShell from "../_landing/PublicShell";

export default function RegisterLayout({ children }: { children: React.ReactNode }) {
  return <PublicShell variant="auth">{children}</PublicShell>;
}
