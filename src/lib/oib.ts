/** Hrvatski OIB: točno 11 znamenki + kontrolna znamenka. Sigurno za klijentski kod. */
export function isValidCroatianOib(value: string): boolean {
  const oib = value.replace(/\D/g, "");
  if (!/^\d{11}$/u.test(oib)) return false;

  let a = 10;
  for (let i = 0; i < 10; i++) {
    a += Number(oib[i]);
    a %= 10;
    if (a === 0) a = 10;
    a *= 2;
    a %= 11;
  }
  const control = 11 - a;
  const checkDigit = control === 10 ? 0 : control;
  return checkDigit === Number(oib[10]);
}
