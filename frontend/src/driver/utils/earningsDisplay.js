/**
 * Daily-earnings amount shown on the Driver and Delivery home screens, e.g. "1,840.00 MRU".
 *
 * Amounts arrive from the API as decimal strings. They are formatted from the string (never
 * through binary floating point) and always show two decimals so the card reads the same
 * online and offline ("0.00 MRU" when nothing has been earned yet).
 */
export function formatDailyEarnings(amount, currency = "MRU") {
  const raw = amount === null || amount === undefined || amount === "" ? "0" : String(amount).trim();
  const match = /^(-?)(\d+)(?:\.(\d*))?$/.exec(raw.replace(/,/g, ""));
  if (!match) return `0.00 ${currency}`;
  const [, sign, intPart, fracRaw = ""] = match;
  const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const frac = fracRaw.slice(0, 2).padEnd(2, "0");
  return `${sign}${grouped}.${frac} ${currency}`;
}
