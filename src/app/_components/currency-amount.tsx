import { formatUsdCurrency } from "@/lib/formatting/currency";

export function CurrencyAmount({ amount }: { amount: string }) {
  return <data value={amount}>{formatUsdCurrency(amount)}</data>;
}
