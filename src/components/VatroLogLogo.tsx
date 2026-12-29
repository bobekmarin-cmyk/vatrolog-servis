export default function VatroLogLogo({ size = "md" }: { size?: "sm" | "md" | "lg" }) {
  const classes = {
    sm: "text-lg",
    md: "text-xl",
    lg: "text-3xl",
  };
  // font-bold (700) umjesto extrabold — usklađeno s mail/PDF wordmarkom
  return (
    <span className={`${classes[size]} font-bold tracking-tight`}>
      <span className="text-[#1d1d1f]">Vatro</span>
      <span className="text-[#b41238]">Log</span>
    </span>
  );
}
