/** A short, plain explanation of the four order statuses. */
export default function StatusGuide({
  variant = "admin",
}: {
  variant?: "admin" | "team";
}) {
  const team = variant === "team";

  const items = [
    {
      name: "Pending",
      style: "bg-yellow-100 text-yellow-800",
      text: team
        ? "The office has received your order but has not started on it yet."
        : "A new order. Nobody has started on it yet.",
    },
    {
      name: "Processing",
      style: "bg-blue-100 text-blue-800",
      text: team
        ? "The office is working on it. Part of it may be supplied, or it may be supplied and waiting for payment."
        : "Being supplied, or supplied and still waiting for payment.",
    },
    {
      name: "Completed",
      style: "bg-green-100 text-green-800",
      text: "Everything has been supplied and fully paid.",
    },
    {
      name: "Cancelled",
      style: "bg-red-100 text-red-800",
      text: team
        ? "The order will not go ahead. Ask the office if you are not sure why."
        : "The order will not go ahead.",
    },
  ];

  return (
    <details className="mb-6 rounded-xl border border-gray-200 bg-white px-4 py-3">
      <summary className="cursor-pointer text-base font-semibold text-green-700">
        What do Pending, Processing and Completed mean?
      </summary>

      <ul className="mt-3 space-y-2">
        {items.map((item) => (
          <li key={item.name} className="flex flex-wrap items-center gap-3">
            <span
              className={`inline-flex w-28 justify-center rounded-full px-3 py-1 text-sm font-semibold ${item.style}`}
            >
              {item.name}
            </span>
            <span className="min-w-0 flex-1 text-sm text-gray-700">
              {item.text}
            </span>
          </li>
        ))}
      </ul>
    </details>
  );
}
