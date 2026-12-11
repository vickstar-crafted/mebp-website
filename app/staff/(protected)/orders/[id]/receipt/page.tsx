import { notFound } from "next/navigation";
import FinalReceiptView from "@/components/receipts/FinalReceiptView";
import { getMyFinalReceipts } from "@/lib/services/my-receipts";

export const metadata = { title: "Final receipt" };

export default async function StaffFinalReceiptPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const receipts = await getMyFinalReceipts("staff", id);

  if (!receipts) {
    notFound();
  }

  return <FinalReceiptView receipts={receipts} backHref={`/staff/orders/${id}`} />;
}
