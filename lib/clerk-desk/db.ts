// The desk's own storage on the clerk's computer (IndexedDB). It keeps the
// downloaded pack, counter invoices waiting to be sent, and print counts.
// None of it is trusted by the office: the database re-checks everything.

import { computeTotals } from "./money";
import type {
  CounterInvoice,
  DraftInvoice,
  OfficePrint,
  PendingBatch,
  StoredPack,
} from "./types";

const DB_NAME = "mebp-clerk-desk";
const DB_VERSION = 1;

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains("meta")) db.createObjectStore("meta", { keyPath: "key" });
        if (!db.objectStoreNames.contains("invoices")) db.createObjectStore("invoices", { keyPath: "number" });
        if (!db.objectStoreNames.contains("prints")) db.createObjectStore("prints", { keyPath: "receipt_id" });
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => db.close();
        resolve(db);
      };
      request.onerror = () => {
        dbPromise = null;
        reject(request.error);
      };
    });
  }
  return dbPromise;
}

function wrap<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function finished(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error("Storage was stopped."));
  });
}

type MetaRow = { key: string; value: unknown };

export type DeskData = {
  pack: StoredPack | null;
  invoices: CounterInvoice[];
  prints: OfficePrint[];
  pending: PendingBatch | null;
};

export async function loadAll(): Promise<DeskData> {
  const db = await openDb();
  const tx = db.transaction(["meta", "invoices", "prints"], "readonly");
  const [packRow, pendingRow, invoices, prints] = await Promise.all([
    wrap(tx.objectStore("meta").get("pack")) as Promise<MetaRow | undefined>,
    wrap(tx.objectStore("meta").get("pending")) as Promise<MetaRow | undefined>,
    wrap(tx.objectStore("invoices").getAll()) as Promise<CounterInvoice[]>,
    wrap(tx.objectStore("prints").getAll()) as Promise<OfficePrint[]>,
  ]);
  invoices.sort((a, b) => (a.number < b.number ? -1 : 1));
  return {
    pack: (packRow?.value as StoredPack | undefined) ?? null,
    pending: (pendingRow?.value as PendingBatch | undefined) ?? null,
    invoices,
    prints,
  };
}

export async function savePack(pack: StoredPack): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(["meta"], "readwrite");
  tx.objectStore("meta").put({ key: "pack", value: pack });
  await finished(tx);
}

export async function setPending(batch: PendingBatch | null): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(["meta"], "readwrite");
  if (batch) tx.objectStore("meta").put({ key: "pending", value: batch });
  else tx.objectStore("meta").delete("pending");
  await finished(tx);
}

/** Wipes everything. Only used when a different clerk signs in with nothing unsent. */
export async function clearAllLocal(): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(["meta", "invoices", "prints"], "readwrite");
  tx.objectStore("meta").clear();
  tx.objectStore("invoices").clear();
  tx.objectStore("prints").clear();
  await finished(tx);
}

export type CreateResult =
  | { ok: true; invoice: CounterInvoice }
  | { ok: false; message: string };

/**
 * Gives the next invoice number (always the lowest unused one, so numbers
 * run in order) and saves the invoice, in one step that cannot be split.
 */
export async function createCounterInvoice(
  draft: DraftInvoice,
  nowIso: string
): Promise<CreateResult> {
  const db = await openDb();
  const tx = db.transaction(["meta", "invoices"], "readwrite");
  const meta = tx.objectStore("meta");
  const invoices = tx.objectStore("invoices");

  const failure = (message: string): CreateResult => {
    try {
      tx.abort();
    } catch {
      /* already finished */
    }
    return { ok: false, message };
  };

  try {
    const packRow = (await wrap(meta.get("pack"))) as MetaRow | undefined;
    const pack = packRow?.value as StoredPack | undefined;
    if (!pack) return failure("Press “Get today's work” first (it needs the internet once).");

    const used = new Set((await wrap(invoices.getAllKeys())) as string[]);
    const number = pack.numbers.find((n) => !used.has(n));
    if (!number) {
      return failure(
        pack.blocked_reason ??
          "There are no invoice numbers left. Connect to the internet, press “Send to the office”, then “Get today's work”."
      );
    }

    // The desk, not the clerk, works out every figure.
    const totals = computeTotals(draft.lines, draft.discount_percent);
    const invoice: CounterInvoice = {
      number,
      clerk_id: pack.clerk_id,
      customer_name: draft.customer_name.trim(),
      lines: draft.lines.map((l) => ({
        book_id: l.book_id,
        title: l.title,
        quantity: l.quantity,
        unit_price: l.unit_price,
      })),
      discount_percent: draft.discount_percent,
      discount_reason: draft.discount_percent > 0 ? draft.discount_reason.trim() : "",
      subtotal: totals.subtotal,
      discount_amount: totals.discount_amount,
      total: totals.total,
      created_at: nowIso,
      print_count: 0,
      voided: false,
      void_reason: "",
      state: "unsent",
      refused_reason: "",
      sent_at: "",
    };
    await wrap(invoices.add(invoice));
    await finished(tx);
    return { ok: true, invoice };
  } catch {
    return failure("The invoice could not be saved on this computer. Nothing was printed.");
  }
}

/** Counts one more print of a counter invoice (before it is printed). */
export async function bumpCounterPrint(number: string): Promise<number | null> {
  const db = await openDb();
  const tx = db.transaction(["invoices", "meta"], "readwrite");
  const store = tx.objectStore("invoices");
  const row = (await wrap(store.get(number))) as CounterInvoice | undefined;
  const pending = ((await wrap(tx.objectStore("meta").get("pending"))) as MetaRow | undefined)
    ?.value as PendingBatch | undefined;
  if (!row || row.voided || row.state !== "unsent" || pending?.numbers.includes(number)) {
    tx.abort();
    return null;
  }
  row.print_count += 1;
  store.put(row);
  await finished(tx);
  return row.print_count;
}

/** Cancels a counter invoice that has not been sent yet. */
export async function voidCounterInvoice(number: string, reason: string): Promise<boolean> {
  const db = await openDb();
  const tx = db.transaction(["invoices", "meta"], "readwrite");
  const store = tx.objectStore("invoices");
  const row = (await wrap(store.get(number))) as CounterInvoice | undefined;
  const pending = ((await wrap(tx.objectStore("meta").get("pending"))) as MetaRow | undefined)
    ?.value as PendingBatch | undefined;
  if (!row || row.voided || row.state !== "unsent" || pending?.numbers.includes(number)) {
    tx.abort();
    return false;
  }
  row.voided = true;
  row.void_reason = reason.trim();
  store.put(row);
  await finished(tx);
  return true;
}

/** Counts one more print of an office invoice. Returns this computer's count so far. */
export async function bumpOfficePrint(receiptId: string, nowIso: string): Promise<number> {
  const db = await openDb();
  const tx = db.transaction(["prints"], "readwrite");
  const store = tx.objectStore("prints");
  const row = (await wrap(store.get(receiptId))) as OfficePrint | undefined;
  const next: OfficePrint = {
    receipt_id: receiptId,
    count: (row?.count ?? 0) + 1,
    last_printed_at: nowIso,
  };
  store.put(next);
  await finished(tx);
  return next.count;
}

/** Records what the office said about a batch that was sent. */
export async function applySendResult(
  batch: PendingBatch,
  rejected: Map<string, string>,
  nowIso: string
): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(["meta", "invoices", "prints"], "readwrite");
  const invoices = tx.objectStore("invoices");
  const prints = tx.objectStore("prints");
  const meta = tx.objectStore("meta");

  for (const number of batch.numbers) {
    const row = (await wrap(invoices.get(number))) as CounterInvoice | undefined;
    if (!row) continue;
    const reason = rejected.get(number);
    if (reason) {
      row.state = "refused";
      row.refused_reason = reason;
    } else {
      row.state = "sent";
      row.sent_at = nowIso;
    }
    invoices.put(row);
  }

  const packRow = (await wrap(meta.get("pack"))) as MetaRow | undefined;
  const pack = packRow?.value as StoredPack | undefined;

  for (const sent of batch.prints) {
    const row = (await wrap(prints.get(sent.receipt_id))) as OfficePrint | undefined;
    if (row) {
      const left = row.count - sent.count;
      if (left > 0) prints.put({ ...row, count: left });
      else prints.delete(sent.receipt_id);
    }
    // Keep the shown print count right until the next download.
    const invoice = pack?.invoices.find((i) => i.id === sent.receipt_id);
    if (invoice) invoice.print_count = Number(invoice.print_count) + sent.count;
  }
  if (pack) meta.put({ key: "pack", value: pack });
  meta.delete("pending");

  // Sent invoices older than two weeks are no longer needed here.
  const all = (await wrap(invoices.getAll())) as CounterInvoice[];
  const cutoff = Date.now() - 14 * 24 * 3600 * 1000;
  for (const row of all) {
    if (row.state === "sent" && Date.parse(row.sent_at) < cutoff) invoices.delete(row.number);
  }

  await finished(tx);
}
