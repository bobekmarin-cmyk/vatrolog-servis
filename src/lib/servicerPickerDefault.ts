export type ServicerPickerDefaultEntry = {
  id: string;
  activeToday: boolean;
};

/**
 * Početni odabir servisera na formi „Servisiraj aparat”.
 * Ako je na stavci već bio serviser koji je danas prijavljen, ostaje on.
 * Ako je danas prijavljen samo jedan serviser, on se označi automatski.
 * Ako ih je više, ostaje prazan ručni odabir.
 */
export function resolveDefaultServicerId(
  servicers: ServicerPickerDefaultEntry[],
  initialServicerId: string,
): string {
  const initialOk =
    !!initialServicerId &&
    servicers.some((s) => s.id === initialServicerId && s.activeToday);
  if (initialOk) return initialServicerId;

  const active = servicers.filter((s) => s.activeToday);
  if (active.length === 1) return active[0].id;
  return "";
}
