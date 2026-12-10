import Link from "next/link";

export type Guide = {
  question: string;
  steps: string[];
  link?: { href: string; label: string };
};

/** Questions that open into numbered steps. Uses plain <details>, so it works without scripts. */
export default function GuideList({ guides }: { guides: Guide[] }) {
  return (
    <div className="space-y-3">
      {guides.map((guide) => (
        <details
          key={guide.question}
          className="group rounded-xl border border-gray-200 bg-white px-4 py-3 open:shadow-sm"
        >
          <summary className="cursor-pointer text-lg font-semibold text-gray-900">
            {guide.question}
          </summary>

          <ol className="mt-3 list-decimal space-y-2 pl-6 text-base text-gray-700">
            {guide.steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>

          {guide.link && (
            <Link
              href={guide.link.href}
              className="mt-4 inline-flex min-h-11 items-center rounded-lg bg-green-600 px-4 text-base font-semibold text-white hover:bg-green-700"
            >
              {guide.link.label} →
            </Link>
          )}
        </details>
      ))}
    </div>
  );
}
