type BarListItem = {
  label: string;
  value: number;
  hint?: string;
};

type BarListProps = {
  items: BarListItem[];
  emptyMessage?: string;
  unit?: string;
};

/** Horizontal bars scaled to the largest value. No chart library needed. */
export default function BarList({
  items,
  emptyMessage = "No data yet.",
  unit = "",
}: BarListProps) {
  if (items.length === 0) {
    return <p className="py-6 text-sm text-gray-500">{emptyMessage}</p>;
  }

  const max = Math.max(...items.map((item) => item.value), 1);

  return (
    <ul className="space-y-3">
      {items.map((item) => (
        <li key={item.label}>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 truncate font-medium text-gray-800">
              {item.label}
            </span>
            <span className="shrink-0 text-gray-600">
              {item.value.toLocaleString()}
              {unit}
            </span>
          </div>
          <div className="mt-1 h-2 rounded-full bg-gray-100">
            <div
              className="h-2 rounded-full bg-green-600"
              style={{ width: `${Math.max((item.value / max) * 100, 2)}%` }}
            />
          </div>
          {item.hint && (
            <p className="mt-0.5 text-xs text-gray-400">{item.hint}</p>
          )}
        </li>
      ))}
    </ul>
  );
}
