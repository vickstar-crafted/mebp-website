import Link from "next/link";
import { getOrderableBooks } from "@/lib/services/sales-orders";
import NewOrderForm from "@/components/orders/NewOrderForm";

export default async function AgentNewOrderPage() {
  const books = await getOrderableBooks("agent");

  return (
    <section className="space-y-6">
      <div>
        <Link
          href="/agent/orders"
          className="inline-block text-sm font-medium text-green-700 hover:underline"
        >
          ← Back to My Orders
        </Link>
        <h2 className="mt-3 text-2xl font-bold text-gray-900">New Order</h2>
        <p className="mt-1 text-sm text-gray-600">
          Choose the books and quantities. The Admin team takes it from there.
        </p>
      </div>

      <NewOrderForm books={books} />
    </section>
  );
}
