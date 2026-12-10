import { ReactNode } from "react";
import Card from "@/components/ui/Card";

type StatCardProps = {
  label: string;
  value: string | number;
  hint?: string;
  footer?: ReactNode;
};

export default function StatCard({ label, value, hint, footer }: StatCardProps) {
  return (
    <Card className="p-5">
      <p className="text-sm text-gray-500">{label}</p>
      <p className="mt-2 text-2xl font-semibold text-gray-900">{value}</p>
      {footer && <div className="mt-1.5">{footer}</div>}
      {hint && <p className="mt-1 text-xs text-gray-500">{hint}</p>}
    </Card>
  );
}
