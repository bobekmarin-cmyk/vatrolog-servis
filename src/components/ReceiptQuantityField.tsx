"use client";

import { useEffect, useRef, useState } from "react";
import { Minus, Plus } from "lucide-react";

const max = 500;

export default function ReceiptQuantityField({
  defaultValue = 1,
  min = 1,
  prominent = false,
}: {
  defaultValue?: number;
  min?: number;
  prominent?: boolean;
}) {
  function clamp(value: number) {
    return Number.isFinite(value) ? Math.min(max, Math.max(min, Math.floor(value))) : min;
  }

  const [qty, setQty] = useState(() => clamp(defaultValue));
  const hold = useRef<ReturnType<typeof setTimeout> | null>(null);
  const repeated = useRef(false);

  function clearHold() {
    if (hold.current !== null) clearTimeout(hold.current);
    hold.current = null;
  }

  useEffect(() => clearHold, []);

  function stepButton(delta: 1 | -1) {
    const Icon = delta === 1 ? Plus : Minus;
    const atLimit = delta === 1 ? qty >= max : qty <= min;
    const step = () => setQty((prev) => clamp(prev + delta));
    function repeat() {
      repeated.current = true;
      step();
      hold.current = setTimeout(repeat, 70);
    }
    return (
      <button
        type="button"
        aria-label={delta === 1 ? "Povećaj količinu" : "Smanji količinu"}
        aria-disabled={atLimit}
        className={`btn btn-outline relative ${prominent ? "size-11" : "size-10"} touch-manipulation rounded-none p-0 first:rounded-l-md last:rounded-r-md focus-visible:z-10 aria-disabled:cursor-not-allowed aria-disabled:text-gray-400`}
        onPointerDown={(event) => {
          if (atLimit || !event.isPrimary || event.button !== 0) return;
          clearHold();
          repeated.current = false;
          hold.current = setTimeout(repeat, 320);
        }}
        onPointerUp={clearHold}
        onPointerLeave={clearHold}
        onPointerCancel={clearHold}
        onBlur={clearHold}
        onClick={(event) => {
          if (!atLimit && (!repeated.current || event.detail === 0)) step();
        }}
      >
        <Icon size={16} aria-hidden />
      </button>
    );
  }

  return (
    <div className={prominent ? "min-w-0" : "flex flex-wrap items-center justify-between gap-1 @min-[32rem]:block"}>
      <label
        htmlFor="baseReceivedQty"
        className={prominent ? "mb-1 block text-sm font-semibold text-[#1d1d1f]" : "label"}
      >
        Količina aparata
      </label>
      <div className={`flex ${prominent ? "w-full max-w-[11.5rem]" : "w-40 @min-[32rem]:mt-1"}`}>
        {stepButton(-1)}
        <input
          id="baseReceivedQty"
          type="number"
          inputMode="numeric"
          name="baseReceivedQty"
          className={`input relative mt-0 ${prominent ? "h-11 text-lg" : "h-10 text-base"} min-w-0 flex-1 rounded-none border-x-0 px-1 text-center font-semibold [appearance:textfield] focus-visible:z-10 [&::-webkit-inner-spin-button]:appearance-none`}
          min={min}
          max={max}
          step={1}
          value={qty}
          onChange={(e) => setQty(clamp(Number(e.target.value)))}
          required
        />
        {stepButton(1)}
      </div>
    </div>
  );
}

