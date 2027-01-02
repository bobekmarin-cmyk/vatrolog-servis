"use client";

import { useEffect, useState } from "react";
import { isValidCroatianOib } from "@/lib/oib";
import { searchPicker } from "@/lib/customerSearch";
import {
  LOCAL_SEARCH_DELAY_MS,
  pickerHasLocalHits,
  type PickerSearchResponse,
} from "@/lib/customerPickerContract";

export function useLocalPickerSearch(name: string, oib: string) {
  const nameTerm = name.trim();
  const oibTerm = oib.replace(/\s/g, "");
  const [local, setLocal] = useState<PickerSearchResponse | undefined>();
  const [localError, setLocalError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [query, setQuery] = useState({ name, oib });
  if (query.name !== name || query.oib !== oib) {
    setQuery({ name, oib });
    setLocal(undefined);
    setLocalError(false);
  }

  const fullOib = /^\d{11}$/.test(oibTerm);
  const validOib = fullOib && isValidCroatianOib(oibTerm);
  const invalidOib = fullOib && !validOib;
  const searching = Boolean(validOib || (!oibTerm && nameTerm.length >= 2));

  useEffect(() => {
    const nextOib = query.oib.replace(/\s/g, "");
    const nextName = query.name.trim();
    const nextFull = /^\d{11}$/.test(nextOib);
    const nextValid = nextFull && isValidCroatianOib(nextOib);
    if (nextOib && !nextValid) return;
    if (!nextValid && nextName.length < 2) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const result = await searchPicker(nextValid ? { oib: nextOib } : { q: nextName }, controller.signal);
        if (controller.signal.aborted) return;
        setLocal(result);
        setLocalError(false);
      } catch {
        if (!controller.signal.aborted) {
          setLocalError(true);
          setLocal(undefined);
        }
      }
    }, LOCAL_SEARCH_DELAY_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, retry]);

  const pending = searching && !local && !localError;
  const done = Boolean(local) && !localError && !invalidOib;
  const hits = pickerHasLocalHits(local);

  return {
    local,
    localError,
    invalidOib,
    pending,
    done,
    hits,
    validOib,
    fullOib,
    nameTerm,
    oibTerm,
    retryLocal: () => {
      setLocal(undefined);
      setLocalError(false);
      setRetry((n) => n + 1);
    },
  };
}
