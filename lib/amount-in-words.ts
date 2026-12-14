const ONES = [
  "", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine",
  "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen",
  "Seventeen", "Eighteen", "Nineteen",
];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
const SCALES = ["", "Thousand", "Million", "Billion", "Trillion"];

function underThousand(n: number): string {
  const parts: string[] = [];
  const hundreds = Math.floor(n / 100);
  const rest = n % 100;
  if (hundreds > 0) parts.push(`${ONES[hundreds]} Hundred`);
  if (rest > 0) {
    const tail =
      rest < 20 ? ONES[rest] : `${TENS[Math.floor(rest / 10)]}${rest % 10 ? ` ${ONES[rest % 10]}` : ""}`;
    parts.push(hundreds > 0 ? `and ${tail}` : tail);
  }
  return parts.join(" ");
}

function wholeNumberToWords(n: number): string {
  if (n === 0) return "Zero";
  const groups: string[] = [];
  let scale = 0;
  let rest = n;
  while (rest > 0 && scale < SCALES.length) {
    const chunk = rest % 1000;
    if (chunk > 0) {
      const words = underThousand(chunk);
      groups.unshift(SCALES[scale] ? `${words} ${SCALES[scale]}` : words);
    }
    rest = Math.floor(rest / 1000);
    scale += 1;
  }
  return groups.join(", ");
}

/**
 * Writes a naira amount in words for the foot of an invoice,
 * for example 192690 becomes
 * "One Hundred and Ninety Two Thousand, Six Hundred and Ninety Naira Only".
 */
export function amountInWords(value: number | string | null | undefined): string {
  const amount = Math.round(Math.abs(Number(value ?? 0)) * 100);
  if (!Number.isFinite(amount) || amount > 999_999_999_999_99) return "";
  const naira = Math.floor(amount / 100);
  const kobo = amount % 100;
  const nairaPart = `${wholeNumberToWords(naira)} Naira`;
  return kobo > 0
    ? `${nairaPart} and ${wholeNumberToWords(kobo)} Kobo Only`
    : `${nairaPart} Only`;
}
