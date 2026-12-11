"use client";

import { useActionState } from "react";
import {
  createPaymentLink,
  recordPayment,
  reversePayment,
  setReceiptDueDate,
  voidReceipt,
  type ReceiptActionState,
} from "@/app/admin/(protected)/receipts/actions";
import { formatNaira } from "@/lib/company";
import type { PaymentLinkRow, PaymentRow } from "@/lib/services/receipts";

const initial: ReceiptActionState = { success: false, message: "" };
// Online payments are paused. Set to true to show the Paystack section again.
const PAYSTACK_ENABLED = false;

const field =
  "w-full rounded-lg border border-gray-300 bg-white px-3 py-3 text-base outline-none focus:border-green-600 sm:py-2 sm:text-sm";

const METHOD: Record<string, string> = {
  cash: "Cash",
  pos: "POS",
  bank_transfer: "Bank transfer",
  cheque: "Cheque",
  paystack: "Paystack (online)",
  other: "Other",
};

function Message({ state }: { state: ReceiptActionState }) {
  if (!state.message) return null;
  return (
    <p role="alert" className={`rounded-lg px-4 py-3 text-sm ${state.success ? "bg-green-50 text-green-700" : "bg-red-50 text-red-700"}`}>
      {state.message}
    </p>
  );
}

function todayLagos() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Lagos" });
}

function ReverseButton({ receiptId, paymentId }: { receiptId: string; paymentId: string }) {
  const [state, action, pending] = useActionState(reversePayment, initial);
  return (
    <form action={action} className="mt-2 flex flex-col gap-2 sm:flex-row">
      <input type="hidden" name="receiptId" value={receiptId} />
      <input type="hidden" name="paymentId" value={paymentId} />
      <input name="reason" required minLength={3} placeholder="Reason for reversing"
        className={`${field} sm:max-w-xs`} />
      <button type="submit" disabled={pending}
        className="rounded-lg border border-red-300 px-4 py-2.5 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-60">
        {pending ? "Reversing..." : "Reverse"}
      </button>
      {state.message && !state.success && <span className="text-sm text-red-700">{state.message}</span>}
    </form>
  );
}

type Props = {
  receiptId: string;
  status: "issued" | "void";
  balance: number;
  paid: number;
  payments: PaymentRow[];
  links: PaymentLinkRow[];
  dueDate: string | null;
};

export default function PaymentsPanel({ receiptId, status, balance, paid, payments, links, dueDate }: Props) {
  const [payState, payAction, paying] = useActionState(recordPayment, initial);
  const [linkState, linkAction, linking] = useActionState(createPaymentLink, initial);
  const [voidState, voidAction, voiding] = useActionState(voidReceipt, initial);
  const [dueState, dueAction, savingDue] = useActionState(setReceiptDueDate, initial);
  const open = status === "issued";

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-gray-200 bg-white p-5 sm:p-6">
        <h2 className="font-semibold">Payments</h2>
        <p className="mt-1 text-sm text-gray-600">
          Paid {formatNaira(paid)} · Balance{" "}
          <span className={balance > 0 ? "font-semibold text-red-700" : "font-semibold text-green-700"}>
            {formatNaira(balance)}
          </span>
        </p>

        {payments.length > 0 && (
          <ul className="mt-4 divide-y divide-gray-100 text-sm">
            {payments.map((p) => (
              <li key={p.id} className="py-3">
                <div className="flex flex-wrap justify-between gap-2">
                  <span className={p.reversed_at ? "text-gray-400 line-through" : "font-medium"}>
                    {formatNaira(p.amount)} · {METHOD[p.method] ?? p.method}
                    {p.reference ? ` · ${p.reference}` : ""}
                  </span>
                  <span className="text-gray-500">
                    {new Date(p.received_at).toLocaleDateString("en-NG", {
                      timeZone: "Africa/Lagos", day: "numeric", month: "short", year: "numeric",
                    })}
                  </span>
                </div>
                {p.note && <p className="text-xs text-gray-500">{p.note}</p>}
                {p.reversed_at && <p className="text-xs text-red-700">Reversed: {p.reverse_reason}</p>}
                {open && !p.reversed_at && p.source === "manual" && (
                  <ReverseButton receiptId={receiptId} paymentId={p.id} />
                )}
              </li>
            ))}
          </ul>
        )}

        {open && balance > 0 && (
          <form action={payAction} className="mt-5 space-y-4 border-t border-gray-100 pt-5">
            <h3 className="text-sm font-semibold">Record a payment (cash, POS, transfer or cheque)</h3>
            <input type="hidden" name="receiptId" value={receiptId} />
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1 block text-sm font-medium text-gray-700">Amount received (₦)</span>
                <input name="amount" required inputMode="decimal" defaultValue={balance.toFixed(2)} className={field} />
              </label>
              <label className="block">
                <span className="mb-1 block text-sm font-medium text-gray-700">Method</span>
                <select name="method" defaultValue="cash" className={field}>
                  <option value="cash">Cash</option>
                  <option value="pos">POS</option>
                  <option value="bank_transfer">Bank transfer</option>
                  <option value="cheque">Cheque</option>
                  <option value="other">Other</option>
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-sm font-medium text-gray-700">POS slip number, transfer reference or cheque number</span>
                <input name="reference" placeholder="Not needed for cash. Needed for POS, transfer and cheque" className={field} />
                <span className="mt-1 block text-xs text-gray-500">For a transfer, use the reference or session ID from the bank alert (or the sender&apos;s account name).</span>
              </label>
              <label className="block">
                <span className="mb-1 block text-sm font-medium text-gray-700">Date received</span>
                <input type="date" name="receivedOn" defaultValue={todayLagos()} max={todayLagos()} className={field} />
              </label>
            </div>
            <label className="block">
              <span className="mb-1 block text-sm font-medium text-gray-700">Note (optional)</span>
              <input name="note" maxLength={300} className={field} />
            </label>
            <Message state={payState} />
            <button type="submit" disabled={paying}
              className="w-full rounded-lg bg-green-700 px-5 py-3 text-sm font-semibold text-white hover:bg-green-800 disabled:opacity-60 sm:w-auto">
              {paying ? "Saving..." : "Record payment"}
            </button>
          </form>
        )}
      </section>

      {open && (
        <section className="rounded-xl border border-gray-200 bg-white p-5 sm:p-6">
          <h2 className="font-semibold">Payment due date</h2>
          <p className="mt-1 text-sm text-gray-600">
            Optional. If the school will pay later, set the date they promised. It shows on the
            Who Owes Us page, and the balance is marked late after this date.
          </p>
          <form action={dueAction} className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
            <input type="hidden" name="receiptId" value={receiptId} />
            <label className="block">
              <span className="mb-1 block text-sm font-medium text-gray-700">Due date</span>
              <input type="date" name="dueDate" defaultValue={dueDate ?? ""} className={field} />
            </label>
            <button type="submit" disabled={savingDue}
              className="rounded-lg border border-green-700 px-5 py-3 text-sm font-semibold text-green-700 hover:bg-green-50 disabled:opacity-60 sm:py-2.5">
              {savingDue ? "Saving..." : "Save due date"}
            </button>
          </form>
          <div className="mt-3"><Message state={dueState} /></div>
        </section>
      )}

      {open && PAYSTACK_ENABLED && (
        <section className="rounded-xl border border-gray-200 bg-white p-5 sm:p-6">
          <h2 className="font-semibold">Online payment (Paystack)</h2>
          <p className="mt-1 text-sm text-gray-600">
            Create a link the customer can open to pay by bank transfer or card. The payment is
            added to this receipt automatically once Paystack confirms it.
          </p>

          {links.length > 0 && (
            <ul className="mt-4 space-y-3 text-sm">
              {links.map((l) => (
                <li key={l.id} className="rounded-lg border border-gray-200 p-3">
                  <div className="flex flex-wrap justify-between gap-2">
                    <span className="font-medium">{formatNaira(l.amount)} · {l.customer_email}</span>
                    <span className={l.status === "paid" ? "text-green-700" : l.status === "cancelled" ? "text-gray-400" : "text-amber-700"}>
                      {l.status === "paid" ? "Paid" : l.status === "cancelled" ? "Cancelled" : "Waiting for payment"}
                    </span>
                  </div>
                  {l.status === "pending" && (
                    <input readOnly value={l.authorization_url}
                      onFocus={(e) => e.currentTarget.select()}
                      className="mt-2 w-full rounded border border-gray-200 bg-gray-50 px-2 py-2 text-xs" />
                  )}
                </li>
              ))}
            </ul>
          )}

          {balance > 0 && (
            <form action={linkAction} className="mt-5 space-y-4">
              <input type="hidden" name="receiptId" value={receiptId} />
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-1 block text-sm font-medium text-gray-700">Customer email</span>
                  <input type="email" name="email" required className={field} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-sm font-medium text-gray-700">Amount (₦)</span>
                  <input name="amount" required inputMode="decimal" defaultValue={balance.toFixed(2)} className={field} />
                </label>
              </div>
              <Message state={linkState} />
              <button type="submit" disabled={linking}
                className="w-full rounded-lg border border-green-700 px-5 py-3 text-sm font-semibold text-green-700 hover:bg-green-50 disabled:opacity-60 sm:w-auto">
                {linking ? "Creating..." : "Create payment link"}
              </button>
            </form>
          )}
        </section>
      )}

      {open && (
        <section className="rounded-xl border border-red-200 bg-white p-5 sm:p-6">
          <h2 className="font-semibold text-red-700">Void this receipt</h2>
          <p className="mt-1 text-sm text-gray-600">
            Use this for a mistake or returned books. The copies go back into counted stock and the
            order can be supplied again. Reverse any payments first.
          </p>
          <form action={voidAction} className="mt-4 space-y-3">
            <input type="hidden" name="receiptId" value={receiptId} />
            <input name="reason" required minLength={3} placeholder="Reason" className={field} />
            <Message state={voidState} />
            <button type="submit" disabled={voiding}
              className="w-full rounded-lg border border-red-300 px-5 py-3 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-60 sm:w-auto">
              {voiding ? "Voiding..." : "Void receipt"}
            </button>
          </form>
        </section>
      )}
    </div>
  );
}
