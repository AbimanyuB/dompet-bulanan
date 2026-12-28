const number = new Intl.NumberFormat("id-ID");
const short = new Intl.NumberFormat("id-ID", { notation: "compact", maximumFractionDigits: 1 });

export const groupDigits = (value: number) => number.format(value);
export const rupiah = (value: number) => `${value < 0 ? "-" : ""}Rp${number.format(Math.abs(value))}`;
export const rupiahShort = (value: number) =>
  `${value < 0 ? "-" : ""}Rp${short.format(Math.abs(value))}`;
export const percent = (part: number, whole: number) =>
  whole > 0 ? `${Math.round((part / whole) * 100)}%` : "0%";

const toDate = (iso: string) => new Date(`${iso}T00:00:00`);
export const monthName = (month: string, style: "long" | "short" = "long") =>
  toDate(`${month}-01`).toLocaleDateString("id-ID", {
    month: style,
    year: style === "long" ? "numeric" : undefined,
  });
export const dayName = (date: string) =>
  toDate(date).toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long" });
export const dayShort = (date: string) =>
  toDate(date).toLocaleDateString("id-ID", { day: "numeric", month: "short" });

export function today(): string {
  const now = new Date();
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()]
    .map((part) => String(part).padStart(2, "0"))
    .join("-");
}

export function shiftMonth(month: string, offset: number): string {
  const [year = 0, number = 1] = month.split("-").map(Number);
  const index = year * 12 + number - 1 + offset;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
}

/** First day of a budget month. After the 15th, payday belongs to the month that follows it. */
export const monthStart = (month: string, payday: number) =>
  `${payday <= 15 ? month : shiftMonth(month, -1)}-${String(payday).padStart(2, "0")}`;

/** The budget month a date belongs to; the same rule as `month_of` in the backend. */
export function monthOf(date: string, payday: number): string {
  const month = date.slice(0, 7);
  const started = Number(date.slice(8)) >= payday;
  if (payday <= 15) return started ? month : shiftMonth(month, -1);
  return started ? shiftMonth(month, 1) : month;
}

/** Days from today up to and including `date`. */
export const daysUntil = (date: string) =>
  Math.round((toDate(date).getTime() - toDate(today()).getTime()) / 86_400_000) + 1;

export const firstName = (name: string) => name.split(" ")[0]!;
export const dayFull = (date: string) =>
  toDate(date).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });
