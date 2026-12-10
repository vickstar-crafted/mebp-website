"use client";

import { TEXT_SIZES, type TextSize } from "@/components/admin/useTextSize";

const LETTER: Record<TextSize, string> = {
  normal: "text-sm",
  large: "text-lg",
  xlarge: "text-2xl",
};

/** Three "A" buttons: small, medium and big text. */
export default function TextSizeControl({
  size,
  onChange,
}: {
  size: TextSize;
  onChange: (size: TextSize) => void;
}) {
  return (
    <div
      className="flex items-center gap-2"
      role="group"
      aria-label="Text size"
    >
      <span className="text-sm font-semibold text-gray-600">Text size</span>

      {TEXT_SIZES.map((item) => (
        <button
          key={item.key}
          type="button"
          onClick={() => onChange(item.key)}
          aria-pressed={size === item.key}
          aria-label={item.label}
          title={item.label}
          className={`flex min-h-11 min-w-11 items-center justify-center rounded-lg border font-bold transition ${
            LETTER[item.key]
          } ${
            size === item.key
              ? "border-green-600 bg-green-50 text-green-700"
              : "border-gray-300 bg-white text-gray-700 hover:bg-gray-100"
          }`}
        >
          A
        </button>
      ))}
    </div>
  );
}
