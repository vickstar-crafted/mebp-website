import Link from "next/link";
import { notFound } from "next/navigation";
import { getMyOrderById } from "@/lib/services/sales-orders";
import OrderDetailView from "@/components/orders/OrderDetailView";

type PageProps = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ created?: string }>;
};

export default async function AgentOrderPage({
  params,
  searchParams,
}: PageProps) {
  const [{ id }, { created }] = await Promise.all([params, searchParams]);

  const order = await getMyOrderById("agent", id);

  if (!order) {
    notFound();
  }

  return (
    <section className="space-y-6">
      <Link
        href="/agent/orders"
        className="inline-block text-sm font-medium text-green-700 hover:underline"
      >
        ← Back to My Orders
      </Link>

      {created === "1" && (
        <p
          role="status"
          className="rounded-lg bg-green-50 px-4 py-3 text-sm font-medium text-green-700"
        >
          Your order has been saved and sent to the Admin team.
        </p>
      )}

      <OrderDetailView order={order} />

      {order.status === "Completed" && (
        <Link
          href={`/agent/orders/${order.id}/receipt`}
          className="flex min-h-[52px] w-full items-center justify-center rounded-lg bg-green-700 px-6 py-3 text-lg font-semibold text-white hover:bg-green-800 sm:w-auto"
        >
          View final receipt
        </Link>
      )}
    </section>
  );
}
