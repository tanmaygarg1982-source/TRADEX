const indianNumber = new Intl.NumberFormat("en-IN", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const rupees = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 2,
});

export const formatNumber = (value: number) => indianNumber.format(value);
export const formatRupees = (value: number) => rupees.format(value);
export const formatPercent = (value: number) => (value > 0 ? "+" : "") + value.toFixed(2) + "%";

export function formatIst(value: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short",
  }).format(new Date(value));
}
