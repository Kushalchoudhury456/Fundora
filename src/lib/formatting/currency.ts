const usdFormatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const ZERO = BigInt(0);
const ONE = BigInt(1);
const HUNDRED = BigInt(100);

export function formatUsdCurrency(amount: string): string {
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(amount);
  if (!match) {
    throw new RangeError("The currency amount must be a decimal string.");
  }

  const negative = match[1] === "-";
  let whole = BigInt(match[2]);
  const fraction = match[3] ?? "";
  let cents =
    BigInt(fraction.padEnd(3, "0").slice(0, 2)) +
    (fraction[2] >= "5" ? ONE : ZERO);

  if (cents === HUNDRED) {
    whole += ONE;
    cents = ZERO;
  }

  const parts = usdFormatter.formatToParts(
    negative && whole !== ZERO ? -whole : whole,
  );
  if (negative && whole === ZERO && cents !== ZERO) {
    const sign = usdFormatter
      .formatToParts(BigInt(-1))
      .find((part) => part.type === "minusSign");
    const currencyIndex = parts.findIndex((part) => part.type === "currency");
    if (!sign || currencyIndex < 0) {
      throw new RangeError("The USD currency format is unavailable.");
    }
    parts.splice(currencyIndex, 0, sign);
  }

  const formattedCents = cents.toString().padStart(2, "0");
  return parts
    .map((part) =>
      part.type === "fraction" ? formattedCents : part.value,
    )
    .join("");
}
