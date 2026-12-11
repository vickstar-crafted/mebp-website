import { notFound } from "next/navigation";
import FinalReceiptView from "@/components/receipts/FinalReceiptView";
import { getMyFinalReceipts } from "@/lib/services/my-receipts";

export const metadata = { title: "Final receipt" };

export default async function AgentFinalReceiptPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const receipts = await getMyFinalReceipts("agent", id);

  if (!receipts) {
    notFound();
  }

  return <FinalReceiptView receipts={receipts} backHref={`/agent/orders/${id}`} />;
}
