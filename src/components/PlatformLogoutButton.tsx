"use client";

export default function PlatformLogoutButton(props: { className?: string; label?: string }) {
  const { className, label = "Odjava" } = props;
  return (
    <form action="/api/platform/auth/logout" method="post">
      <button
        type="submit"
        className={className ?? "w-full rounded border px-3 py-2 text-sm hover:bg-[#f6f6f5]"}
        title="Odjava (platform)"
      >
        {label}
      </button>
    </form>
  );
}

