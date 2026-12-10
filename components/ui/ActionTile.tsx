import Link from "next/link";

/** A big, easy-to-tap shortcut with a title and one line of help. */
export default function ActionTile({
  href,
  title,
  hint,
  primary = false,
}: {
  href: string;
  title: string;
  hint: string;
  primary?: boolean;
}) {
  return (
    <Link
      href={href}
      className={`flex min-h-24 flex-col justify-center rounded-xl border p-4 shadow-sm transition ${
        primary
          ? "border-green-700 bg-green-700 text-white hover:bg-green-800"
          : "border-gray-200 bg-white hover:border-green-300 hover:bg-green-50"
      }`}
    >
      <span
        className={`text-lg font-semibold ${
          primary ? "text-white" : "text-gray-900"
        }`}
      >
        {title}
      </span>
      <span
        className={`mt-1 text-sm ${primary ? "text-green-50" : "text-gray-600"}`}
      >
        {hint}
      </span>
    </Link>
  );
}
