type StatusBreakdownProps = {
  pending: number;
  processing: number;
  completed: number;
  cancelled: number;
};

const SEGMENTS = [
  { key: "pending", label: "Pending", bar: "bg-yellow-400" },
  { key: "processing", label: "Processing", bar: "bg-blue-500" },
  { key: "completed", label: "Completed", bar: "bg-green-600" },
  { key: "cancelled", label: "Cancelled", bar: "bg-red-500" },
] as const;

/** One stacked bar with a legend that spells out counts and percentages. */
export default function StatusBreakdown(props: StatusBreakdownProps) {
  const total =
    props.pending + props.processing + props.completed + props.cancelled;

  if (total === 0) {
    return <p className="py-4 text-sm text-gray-500">No orders to show yet.</p>;
  }

  return (
    <div>
      <div
        className="flex h-4 overflow-hidden rounded-full bg-gray-100"
        role="img"
        aria-label={SEGMENTS.map(
          (segment) => `${segment.label} ${props[segment.key]}`
        ).join(", ")}
      >
        {SEGMENTS.map((segment) =>
          props[segment.key] > 0 ? (
            <div
              key={segment.key}
              className={segment.bar}
              style={{ width: `${(props[segment.key] / total) * 100}%` }}
            />
          ) : null
        )}
      </div>

      <ul className="mt-4 grid gap-2 sm:grid-cols-2">
        {SEGMENTS.map((segment) => {
          const value = props[segment.key];

          return (
            <li key={segment.key} className="flex items-center gap-2 text-sm">
              <span
                className={`h-3 w-3 shrink-0 rounded-sm ${segment.bar}`}
                aria-hidden="true"
              />
              <span className="text-gray-700">{segment.label}</span>
              <span className="ml-auto font-semibold text-gray-900">
                {value.toLocaleString()}
              </span>
              <span className="w-10 text-right text-gray-500">
                {Math.round((value / total) * 100)}%
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
