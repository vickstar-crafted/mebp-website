import { requireAdmin } from "@/lib/admin-auth";
import type { NextRequest } from "next/server";
import { csvResponse, toCsv } from "@/lib/csv";
import { getReportData, parseReportFilters } from "@/lib/services/reports";
import { getAdminBooks } from "@/lib/services/admin-books";

export async function GET(request: NextRequest) {
  // Route handlers do not run through the admin layout, so check here too.
  await requireAdmin();
  const params = Object.fromEntries(request.nextUrl.searchParams.entries());
  const kind = params.kind;
  const filters = parseReportFilters(params);
  const name = `mebp-${kind}-${filters.from}-to-${filters.to}.csv`;

  if (kind === "inventory") {
    const books = await getAdminBooks();
    return csvResponse(
      toCsv(
        ["Book", "Category", "Quantity", "Low-stock warning at", "Available to order", "Last counted"],
        books.map((b) => [
          b.title,
          b.category_name,
          b.stock?.quantity ?? "Not counted",
          b.stock?.low_stock_threshold ?? "",
          b.in_stock === false ? "No" : "Yes",
          b.stock?.counted_at ? new Date(b.stock.counted_at).toLocaleDateString("en-NG", { timeZone: "Africa/Lagos" }) : "",
        ])
      ),
      "mebp-inventory.csv"
    );
  }

  const data = await getReportData(filters);

  if (kind === "periods") {
    return csvResponse(
      toCsv(["Period", "Receipts", "Revenue (NGN)", "Discounts (NGN)", "Collected (NGN)"],
        data.periods.map((p) => [p.label, p.receipts, p.revenue.toFixed(2), p.discount.toFixed(2), p.collected.toFixed(2)])),
      name
    );
  }
  if (kind === "people") {
    return csvResponse(
      toCsv(["Name", "Role", "Receipts", "Revenue (NGN)", "Discounts (NGN)"],
        data.byPerson.map((p) => [p.name, p.role, p.receipts, p.revenue.toFixed(2), p.discount.toFixed(2)])),
      name
    );
  }
  if (kind === "schools") {
    return csvResponse(
      toCsv(["School / customer", "Receipts", "Revenue (NGN)"],
        data.bySchool.map((s) => [s.name, s.receipts, s.revenue.toFixed(2)])),
      name
    );
  }
  if (kind === "receipts") {
    return csvResponse(
      toCsv(
        ["Receipt", "Issued (Lagos)", "Order", "School / customer", "Recorded by", "Role", "Subtotal (NGN)", "Discount %", "Discount (NGN)", "Total (NGN)", "Paid (NGN)", "Owed (NGN)"],
        data.receiptRows.map((r) => [
          r.receipt_number,
          new Date(r.issued_at).toLocaleString("en-NG", { timeZone: "Africa/Lagos" }),
          r.order_reference,
          r.school_name || r.customer_name,
          r.recorded_by_name ?? "Website",
          r.recorded_by_role,
          Number(r.subtotal).toFixed(2),
          Number(r.discount_percent),
          Number(r.discount_amount).toFixed(2),
          Number(r.total).toFixed(2),
          r.paid.toFixed(2),
          (Number(r.total) - r.paid).toFixed(2),
        ])
      ),
      name
    );
  }

  return new Response("Unknown report", { status: 400 });
}
