import { niceMax, type Bucket } from "@/lib/analytics";

type TrendChartProps = {
  buckets: Bucket[];
  metric: "orders" | "copies";
  /** Shorter chart for the dashboard. */
  compact?: boolean;
};

/**
 * Column chart drawn with plain HTML and CSS. The newest column is darker.
 * On narrow screens it scrolls sideways instead of squashing the columns.
 */
export default function TrendChart({
  buckets,
  metric,
  compact = false,
}: TrendChartProps) {
  const values = buckets.map((bucket) => bucket[metric]);
  const ceiling = niceMax(Math.max(...values, 0));
  const lines = [4, 3, 2, 1, 0].map((step) => (ceiling / 4) * step);
  const height = compact ? "h-36" : "h-56";
  const labelEvery = buckets.length > 14 ? 3 : buckets.length > 8 ? 2 : 1;
  const noun = metric === "orders" ? "orders" : "copies";

  const summary = buckets
    .map((bucket) => `${bucket.longLabel}: ${bucket[metric]} ${noun}`)
    .join(". ");

  return (
    <div className="flex gap-2">
      {/* Scale */}
      <div
        className={`flex ${height} shrink-0 flex-col justify-between pb-0 text-right text-[11px] leading-none text-gray-500`}
        aria-hidden="true"
      >
        {lines.map((line) => (
          <span key={line}>{Math.round(line).toLocaleString()}</span>
        ))}
      </div>

      <div className="min-w-0 flex-1 overflow-x-auto">
        <div
          role="img"
          aria-label={`Chart of ${noun}. ${summary}`}
          style={{ minWidth: `${buckets.length * (compact ? 26 : 30)}px` }}
        >
          <div className={`relative ${height}`}>
            {/* Gridlines */}
            <div className="absolute inset-0 flex flex-col justify-between">
              {lines.map((line) => (
                <div
                  key={line}
                  className={`border-t ${line === 0 ? "border-gray-300" : "border-dashed border-gray-200"}`}
                />
              ))}
            </div>

            {/* Columns */}
            <div className="absolute inset-0 flex items-end gap-1 sm:gap-1.5">
              {buckets.map((bucket, index) => {
                const value = bucket[metric];
                const isLatest = index === buckets.length - 1;

                return (
                  <div
                    key={bucket.key}
                    title={`${bucket.longLabel}: ${value.toLocaleString()} ${noun}`}
                    className="group relative flex h-full min-w-0 flex-1 flex-col justify-end"
                  >
                    {value > 0 && (
                      <span className="mb-0.5 text-center text-[10px] font-medium leading-none text-gray-700">
                        {value.toLocaleString()}
                      </span>
                    )}
                    <div
                      className={`w-full rounded-t ${
                        isLatest ? "bg-green-800" : "bg-green-500"
                      } ${value === 0 ? "h-px bg-transparent" : ""}`}
                      style={{
                        height:
                          value === 0
                            ? undefined
                            : `${Math.max((value / ceiling) * 100, 2)}%`,
                      }}
                    />
                  </div>
                );
              })}
            </div>
          </div>

          {/* Labels */}
          <div className="mt-1.5 flex gap-1 sm:gap-1.5" aria-hidden="true">
            {buckets.map((bucket, index) => (
              <div
                key={bucket.key}
                className="min-w-0 flex-1 text-center text-[10px] leading-tight text-gray-500"
              >
                {index % labelEvery === 0 || index === buckets.length - 1 ? (
                  <span className="whitespace-nowrap">{bucket.label}</span>
                ) : null}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
