// Company details printed on receipts. Keep in sync with the contact page.
export const COMPANY = {
  name: "Model Educational Book Publishers Limited",
  shortName: "MEBP",
  addressLines: ["6, Kalejaiye Street", "Pedro, Somolu", "Lagos, Nigeria"],
  phones: ["08033961238", "08023010713", "08029080363", "08051153359"],
  email: "mebpubltd@gmail.com",
  website: "www.mebpbooks.com",
  logo: "/mebp-logo wide.jpeg",
} as const;

export function formatNaira(value: number | string | null | undefined) {
  const amount = Number(value ?? 0);
  return `₦${amount.toLocaleString("en-NG", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}
