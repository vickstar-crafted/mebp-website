import type { Change } from "@/lib/analytics";

type DeltaProps = {
  change: Change;
  /** Text after the figure, for example "vs previous 30 days". */
  suffix?: string;
  /** Set when a rise is bad news, such as pending orders. */
  invert?: boolean;
};

/** Shows an up or down movement in words and arrows, never colour alone. */
export default function Delta({ change, suffix, invert = false }: DeltaProps) {
  if (change.kind === "none") {
    return null;
  }

  let text: string;
  let good: boolean | null = null;

  if (change.kind === "up") {
    text = `▲ ${change.percent}%`;
    good = !invert;
  } else if (change.kind === "down") {
    text = `▼ ${change.percent}%`;
    good = invert;
  } else if (change.kind === "new") {
    text = "▲ New";
    good = !invert;
  } else {
    text = "● No change";
  }

  const colour =
    good === null
      ? "text-gray-600"
      : good
        ? "text-green-700"
        : "text-red-700";

  return (
    <p className="text-xs">
      <span className={`font-semibold ${colour}`}>{text}</span>
      {suffix && <span className="text-gray-500"> {suffix}</span>}
    </p>
  );
}
