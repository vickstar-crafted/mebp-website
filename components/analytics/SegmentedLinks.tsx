import Link from "next/link";

type Option = { label: string; href: string; active: boolean };

/** A row of links that behaves like tabs. Big tap targets for phones. */
export default function SegmentedLinks({
  label,
  options,
}: {
  label: string;
  options: Option[];
}) {
  return (
    <nav aria-label={label} className="min-w-0">
      <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-gray-500">
        {label}
      </p>
      <div className="inline-flex max-w-full flex-wrap gap-1 rounded-xl border border-gray-200 bg-white p-1 shadow-sm">
        {options.map((option) => (
          <Link
            key={option.label}
            href={option.href}
            scroll={false}
            aria-current={option.active ? "page" : undefined}
            className={`rounded-lg px-3.5 py-2 text-sm font-medium transition ${
              option.active
                ? "bg-green-700 text-white"
                : "text-gray-600 hover:bg-green-50 hover:text-green-700"
            }`}
          >
            {option.label}
          </Link>
        ))}
      </div>
    </nav>
  );
}
