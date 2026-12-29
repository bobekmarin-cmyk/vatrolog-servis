import Link from "next/link";
import type { RecentActivityEntry } from "@/lib/auditLog";

type Tone = "neutral" | "success" | "info" | "warning" | "danger";

type ActionMeta = {
  label: string;
  tone: Tone;
};

const TONE_DOT: Record<Tone, string> = {
  neutral: "bg-[#dadadd]",
  success: "bg-emerald-500",
  info: "bg-sky-500",
  warning: "bg-amber-500",
  danger: "bg-red-500",
};

/**
 * Mapira audit action na ljudski-citljivu poruku + boju + ikonu.
 * Pattern match: prvo egzaktan, pa prefix, pa fallback.
 */
function describeAction(action: string): ActionMeta {
  // Egzaktni hitovi (najprecizniji)
  const exact: Record<string, ActionMeta> = {
    "platform.googleLogin.success": { label: "Google prijava", tone: "success" },
    "platform.googleLogin.exchange_failed": {
      label: "Google prijava — token failed",
      tone: "danger",
    },
    "platform.googleLogin.not_allowlisted": {
      label: "Google prijava — nije na allowlist-u",
      tone: "warning",
    },
    "platform.googleLogin.no_match": {
      label: "Google prijava — nema racuna",
      tone: "warning",
    },
    "registration_request.approve": {
      label: "Zahtjev odobren",
      tone: "success",
    },
    "registration_request.reject": {
      label: "Zahtjev odbijen",
      tone: "warning",
    },
    "registration_request.resend_ack": {
      label: "Zahtjev — re-send potvrde",
      tone: "info",
    },
    "registration_request.resend_alert": {
      label: "Zahtjev — re-send alert-a",
      tone: "info",
    },
    "company.impersonate.start": {
      label: "Impersonate start",
      tone: "warning",
    },
    "company.impersonate.stop": {
      label: "Impersonate stop",
      tone: "neutral",
    },
    "company.impersonate.write.enable": {
      label: "Impersonate write-mode ON",
      tone: "danger",
    },
    "company.impersonate.write.disable": {
      label: "Impersonate write-mode OFF",
      tone: "neutral",
    },
    "platform.subscription.block": {
      label: "Tvrtka blokirana",
      tone: "danger",
    },
    "platform.subscription.expire": {
      label: "Pretplata istekla",
      tone: "warning",
    },
    "subscription.updated": {
      label: "Pretplata azurirana",
      tone: "info",
    },
    "platform.account.create": {
      label: "Tenant racun kreiran",
      tone: "success",
    },
    "platform.account.force-logout": {
      label: "Tenant force logout",
      tone: "warning",
    },
    "platform.gmail.connect": {
      label: "Vendor Gmail povezan",
      tone: "success",
    },
    "platform.gmail.disconnect": {
      label: "Vendor Gmail odvojen",
      tone: "warning",
    },
    "platform.gmail.test-send": {
      label: "Test mail iz Gmail-a",
      tone: "info",
    },
    "password.reset": { label: "Reset lozinke", tone: "info" },
  };
  if (exact[action]) return exact[action];

  // Prefix match
  if (action.startsWith("workOrder.")) {
    return { label: humanize(action), tone: "info" };
  }
  if (action.startsWith("customer.")) {
    return { label: humanize(action), tone: "info" };
  }
  if (action.startsWith("part") || action.startsWith("stock")) {
    return { label: humanize(action), tone: "neutral" };
  }
  if (action.startsWith("platform.")) {
    return { label: humanize(action), tone: "neutral" };
  }
  if (action.startsWith("account.")) {
    return { label: humanize(action), tone: "info" };
  }
  if (action.startsWith("dsar.")) {
    return { label: humanize(action), tone: "warning" };
  }
  // fallback
  return { label: action, tone: "neutral" };
}

function humanize(action: string): string {
  return action
    .replace(/_/g, " ")
    .replace(/\./g, " · ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .replace(/^./, (c) => c.toUpperCase());
}

/**
 * Vrijeme prije: "prije 3 min", "prije 2 h", "prije 4 d".
 */
function timeAgo(d: Date, now: Date = new Date()): string {
  const ms = Math.max(0, now.getTime() - d.getTime());
  const s = Math.floor(ms / 1000);
  if (s < 60) return "upravo";
  const m = Math.floor(s / 60);
  if (m < 60) return `prije ${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return `prije ${h} h`;
  const days = Math.floor(h / 24);
  if (days < 30) return `prije ${days} d`;
  const months = Math.floor(days / 30);
  return `prije ${months} mj`;
}

function shortMeta(meta: Record<string, unknown> | null): string | null {
  if (!meta) return null;
  // Citamo nekoliko poznatih kljuceva, jednostavna prezentacija.
  const candidates = ["email", "reason", "error", "from", "to", "name", "newName"];
  for (const k of candidates) {
    const v = meta[k];
    if (typeof v === "string" && v.length > 0) {
      return v.length > 60 ? v.slice(0, 57) + "..." : v;
    }
  }
  return null;
}

export function RecentActivityFeed({ entries }: { entries: RecentActivityEntry[] }) {
  if (entries.length === 0) {
    return (
      <section className="rounded-md border border-[#dadadd] bg-white p-6">
        <h2 className="text-base font-semibold">Posljednje aktivnosti</h2>
        <p className="mt-2 text-sm text-[#55565c]">
          Audit log je prazan. Aktivnosti će se pojaviti čim se nešto dogodi.
        </p>
      </section>
    );
  }

  const now = new Date();

  return (
    <section className="rounded-md border border-[#dadadd] bg-white">
      <div className="flex items-center justify-between border-b border-[#dadadd] px-5 py-3">
        <h2 className="text-base font-semibold">Posljednje aktivnosti</h2>
        <Link
          href="/platform/audit"
          className="text-xs font-medium text-[#55565c] hover:text-[#1d1d1f]"
        >
          Otvori puni log →
        </Link>
      </div>
      <ul className="divide-y divide-[#dadadd]">
        {entries.map((e) => {
          const meta = describeAction(e.action);
          const detail = shortMeta(e.meta);
          return (
            <li key={e.id} className="flex items-start gap-3 px-5 py-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 text-sm">
                  <span
                    className={`inline-block h-1.5 w-1.5 rounded-full ${TONE_DOT[meta.tone]}`}
                    aria-hidden="true"
                  />
                  <span className="font-medium text-[#1d1d1f]">{meta.label}</span>
                  {e.companyName ? (
                    <span className="truncate text-[#55565c]">· {e.companyName}</span>
                  ) : (
                    <span className="text-[#55565c]">· sustav</span>
                  )}
                </div>
                {detail ? (
                  <div className="mt-0.5 truncate text-xs text-[#55565c]">{detail}</div>
                ) : null}
                <div className="mt-0.5 text-[11px] text-[#55565c]">
                  <span title={e.createdAt.toISOString()}>{timeAgo(e.createdAt, now)}</span>
                  <span className="mx-1">·</span>
                  <span className="font-mono">{e.action}</span>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
