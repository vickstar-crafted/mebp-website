import Link from "next/link";
import { notFound } from "next/navigation";
import { getSalesOrderForAdmin } from "@/lib/services/sales-orders";
import { getAdminCollections } from "@/lib/services/collections";
import OrderDetailView from "@/components/orders/OrderDetailView";
import SalesOrderStatusEditor from "./SalesOrderStatusEditor";
import ApprovalPanel from "./ApprovalPanel";
import OrderReceipts from "@/components/receipts/OrderReceipts";
import AdminCollectionCard from "@/components/collections/AdminCollectionCard";

type PageProps = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ receiptError?: string }>;
};

export default async function AdminSalesOrderPage({
  params,
  searchParams,
}: PageProps) {
  const { id } = await params;
  const { receiptError } = await searchParams;
  const order = await getSalesOrderForAdmin(id);

  if (!order) {
    notFound();
  }

  const approved = Boolean(order.approved_at);
  const needsApproval = !approved && order.status === "Pending";
  const collections = approved
    ? await getAdminCollections({ orderId: order.id })
    : [];

  return (
    <div className="space-y-6">
      <Link
        href="/admin/sales-orders"
        className="inline-block text-sm font-medium text-green-700 hover:underline"
      >
        ← Back to Staff &amp; Agent Orders
      </Link>

      <OrderDetailView order={order} createdByName={order.created_by_name} />

      {needsApproval && <ApprovalPanel orderId={order.id} />}

      {approved && (
        <>
          <OrderReceipts source="team" orderId={order.id} error={receiptError} />

          {collections.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-xl font-semibold text-gray-900">
                Payments collected by staff
              </h2>
              <ul className="space-y-4">
                {collections.map((c) => (
                  <AdminCollectionCard key={c.id} collection={c} showOrderLink={false} />
                ))}
              </ul>
            </section>
          )}
        </>
      )}

      <SalesOrderStatusEditor
        orderId={order.id}
        currentStatus={order.status}
        canReopen={!order.rejection_reason}
      />
    </div>
  );
}
