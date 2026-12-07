export function formatApplicationAmount(amount: string): string {
  const [whole, fraction = ""] = amount.split(".");
  const groupedWhole = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const currencySymbol = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  })
    .formatToParts(0)
    .find((part) => part.type === "currency")?.value;

  return `${currencySymbol ?? "USD"}${groupedWhole}.${fraction.padEnd(2, "0")}`;
}

export function formatApplicationDate(date: string): string {
  const parsedDate = new Date(`${date.slice(0, 10)}T00:00:00.000Z`);
  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeZone: "UTC",
  }).format(parsedDate);
}
