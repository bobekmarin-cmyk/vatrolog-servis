"use client";

import { useState, type ReactNode } from "react";

type Tab = { id: string; label: string };

type Props = {
  tabs: Tab[];
  children: ReactNode[];
};

export default function PlatformTabs({ tabs, children }: Props) {
  const [active, setActive] = useState(tabs[0]?.id ?? "");

  return (
    <div>
      <div className="mb-6 flex flex-wrap gap-1 border-b border-[#dadadd]">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            className={`
              px-4 py-2.5 text-sm font-medium -mb-px transition-colors whitespace-nowrap
              ${active === t.id
                ? "border-b-2 border-[#1d1d1f] text-[#1d1d1f]"
                : "text-[#55565c] hover:text-[#1d1d1f]"
              }
            `}
            onClick={() => setActive(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tabs.map((t, i) => (
        <div key={t.id} className={active === t.id ? "" : "hidden"}>
          {children[i]}
        </div>
      ))}
    </div>
  );
}
