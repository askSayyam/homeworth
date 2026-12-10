const usd0 = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const int = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });

export const money = (n: number | null | undefined) => (n == null ? "—" : usd0.format(n));
export const num = (n: number | null | undefined, digits = 0) =>
  n == null ? "—" : new Intl.NumberFormat("en-US", { maximumFractionDigits: digits, minimumFractionDigits: digits }).format(n);
export const count = (n: number) => int.format(n);

/** $742k / $1.09M — compact for dimension-line end labels */
export function moneyShort(n: number) {
  if (n === 0) return "$0";
  if (Math.abs(n) >= 1_000_000) return `$${(n / 1_000_000).toFixed(2)}M`;
  return `$${Math.round(n / 1000)}k`;
}

export const signedMoney = (n: number) => `${n >= 0 ? "+" : "−"}${moneyShort(Math.abs(n))}`;

export const pct = (n: number, digits = 1) => `${(n * 100).toFixed(digits)}%`;

export const dateShort = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

export const dateTime = (iso: string) =>
  new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/** Survey bearing notation, e.g. N 12°04'18" E */
export function bearing(deg: number) {
  const d = ((deg % 360) + 360) % 360;
  const ns = d <= 90 || d >= 270 ? "N" : "S";
  const ew = d <= 180 ? "E" : "W";
  let a = ns === "N" ? (d <= 90 ? d : 360 - d) : Math.abs(180 - d);
  a = Math.min(a, 90);
  const total = Math.round(a * 3600);
  const deg_ = Math.floor(total / 3600);
  const min = Math.floor((total % 3600) / 60);
  const sec = total % 60;
  return `${ns} ${String(deg_).padStart(2, "0")}°${String(min).padStart(2, "0")}'${String(sec).padStart(2, "0")}" ${ew}`;
}
