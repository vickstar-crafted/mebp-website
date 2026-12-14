import PageHeader from "@/components/ui/PageHeader";

const STEPS = [
  "Open Invoices. The newest invoices are at the top.",
  "Type the school or customer name, or the invoice number, in the search box and press Search.",
  "Tap the invoice you need to open it.",
  "Check the school name and the books on the screen.",
  "Press the green Print this invoice button. Choose your printer in the window that opens.",
  "Give the printed invoice to the customer.",
];

export default function ClerkHelpPage() {
  return (
    <div className="space-y-6">
      <PageHeader title="Help" description="How to print an invoice for a customer." />

      <section className="rounded-xl border border-gray-200 bg-white p-5 sm:p-6">
        <h2 className="text-xl font-bold text-gray-900">Printing an invoice</h2>
        <ol className="mt-4 list-decimal space-y-3 pl-6 text-lg text-gray-800">
          {STEPS.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      </section>

      <section className="rounded-xl border border-gray-200 bg-white p-5 sm:p-6">
        <h2 className="text-xl font-bold text-gray-900">Good to know</h2>
        <ul className="mt-4 list-disc space-y-3 pl-6 text-lg text-gray-800">
          <li>Every print is counted. If an invoice is printed again, the new copy is marked DUPLICATE COPY.</li>
          <li>Cash sale means the invoice is paid. Credit means the customer still owes the office.</li>
          <li>You cannot change an invoice. If something is wrong, tell the administrator.</li>
          <li>If an invoice is missing, the office has not issued it yet.</li>
        </ul>
      </section>
    </div>
  );
}
