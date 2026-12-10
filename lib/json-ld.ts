/**
 * Serialises structured data for a <script type="application/ld+json"> tag.
 * JSON.stringify alone does not escape "<", so a value containing
 * "</script>" could break out of the tag. Escaping it removes that risk.
 */
export function jsonLd(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, "\\u003c")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}
