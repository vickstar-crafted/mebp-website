// Money maths for counter invoices. It must give exactly the same answer as
// the database (which always has the final say), so it works in whole kobo.

export function toKobo(value: number | string): number {
  return Math.round(Number(value) * 100);
}

export function computeTotals(
  lines: { quantity: number; unit_price: number }[],
  discountPercent: number
) {
  let sub = BigInt(0);
  for (const line of lines) {
    sub += BigInt(line.quantity) * BigInt(toKobo(line.unit_price));
  }
  const hundredths = BigInt(Math.round(discountPercent * 100));
  const ten = BigInt(10000);
  const product = sub * hundredths;
  let discount = product / ten;
  if ((product % ten) * BigInt(2) >= ten) discount += BigInt(1);
  const total = sub - discount;
  return {
    subtotal: Number(sub) / 100,
    discount_amount: Number(discount) / 100,
    total: Number(total) / 100,
  };
}

/** A whole number of copies from 1 to 10 000, or null. */
export function parseQuantity(text: string): number | null {
  const t = text.trim();
  if (!/^\d{1,5}$/.test(t)) return null;
  const n = Number(t);
  return n >= 1 && n <= 10000 ? n : null;
}

/** A discount from 0 to 100 with at most two decimals. Empty means none. */
export function parsePercent(text: string): number | null {
  const t = text.trim().replace(",", ".");
  if (t === "") return 0;
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(t)) return null;
  const n = Number(t);
  return n >= 0 && n <= 100 ? n : null;
}
