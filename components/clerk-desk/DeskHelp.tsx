"use client";

/** Plain steps for installing the desk and for using it each day. */
export default function DeskHelp({
  canInstall,
  onInstall,
}: {
  canInstall: boolean;
  onInstall: () => void;
}) {
  return (
    <div className="space-y-6 text-lg leading-8 text-gray-900">
      <h2 className="text-2xl font-bold">How to use the invoice desk</h2>

      <section className="space-y-2 rounded-xl border border-gray-300 bg-white p-5">
        <h3 className="text-xl font-bold">Put it on the computer (once)</h3>
        <ol className="list-decimal space-y-1 pl-6">
          <li>Connect the computer to the internet and open this page in Chrome or Edge.</li>
          <li>
            Look at the right end of the address bar for a small <strong>install</strong> icon (a
            computer with a down arrow) and click it. In Edge you can also open the menu (three dots) →
            <strong> Apps → Install this site as an app</strong>.
          </li>
          <li>Click <strong>Install</strong>. A shortcut called “Invoice Desk” appears. Use it from now on.</li>
          <li>Sign in, then press <strong>Get today&apos;s work</strong> while the internet is on.</li>
        </ol>
        {canInstall && (
          <button
            type="button"
            onClick={onInstall}
            className="mt-2 min-h-14 rounded-xl bg-green-700 px-6 text-lg font-bold text-white hover:bg-green-800"
          >
            Install on this computer
          </button>
        )}
        <p className="text-base text-gray-700">
          Keep Chrome or Edge up to date. On a very old computer, ask for help to update the browser first.
        </p>
      </section>

      <section className="space-y-2 rounded-xl border border-gray-300 bg-white p-5">
        <h3 className="text-xl font-bold">Every morning</h3>
        <ol className="list-decimal space-y-1 pl-6">
          <li>Open “Invoice Desk” while the internet is on.</li>
          <li>Press <strong>Get today&apos;s work</strong>. It brings new invoice numbers, the book list and the office&apos;s invoices.</li>
          <li>Now you can work even if the light or the internet goes.</li>
        </ol>
      </section>

      <section className="space-y-2 rounded-xl border border-gray-300 bg-white p-5">
        <h3 className="text-xl font-bold">During the day</h3>
        <ul className="list-disc space-y-1 pl-6">
          <li><strong>Office invoices:</strong> search for the customer, open the invoice and press Print. A second print is marked DUPLICATE COPY.</li>
          <li><strong>New counter invoice:</strong> type the customer, pick each book, type how many, and type a discount only if allowed. Press “Check before you print”, read it, then Print.</li>
          <li>After printing, <strong>nothing can be changed</strong>. If it is wrong, cancel it (give a reason) and make a new one.</li>
          <li>Invoice numbers come by themselves, in order. Never skip one. Every number must be used or cancelled.</li>
        </ul>
      </section>

      <section className="space-y-2 rounded-xl border border-gray-300 bg-white p-5">
        <h3 className="text-xl font-bold">Every evening</h3>
        <ol className="list-decimal space-y-1 pl-6">
          <li>Connect to the internet.</li>
          <li>Open <strong>Today &amp; send</strong> and press <strong>Send to the office</strong>.</li>
          <li>Wait for the green message. Then hand over the cash for the invoices you made.</li>
        </ol>
        <p className="text-base text-gray-700">
          Do not clear the browser&apos;s data or history for this site. Work that is not yet sent would be lost.
        </p>
      </section>
    </div>
  );
}
