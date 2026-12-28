// Talks to the office (the website) to download the day's work and to send
// the counter invoices and print counts at the end of the day.

import {
  applySendResult,
  clearAllLocal,
  loadAll,
  savePack,
  setPending,
} from "./db";
import type { CounterInvoice, DeskPack, OfficePrint, PendingBatch, StoredPack } from "./types";

const HEADERS = { "Content-Type": "application/json", "x-mebp-desk": "1" };
const BATCH_INVOICES = 80;
const BATCH_PRINTS = 250;

export type Failure = {
  ok: false;
  code: "network" | "auth" | "wrong_user" | "other";
  message: string;
};

async function post(path: string, body: unknown): Promise<
  { ok: true; json: Record<string, unknown> } | Failure
> {
  let response: Response;
  try {
    response = await fetch(path, {
      method: "POST",
      headers: HEADERS,
      credentials: "same-origin",
      cache: "no-store",
      body: JSON.stringify(body),
    });
  } catch {
    return {
      ok: false,
      code: "network",
      message: "Could not reach the office. Check the internet and try again. Your work is safe on this computer.",
    };
  }

  let json: Record<string, unknown> | null = null;
  try {
    json = (await response.json()) as Record<string, unknown>;
  } catch {
    json = null;
  }

  if (!json || json.ok !== true) {
    const code = json?.code;
    return {
      ok: false,
      code: code === "auth" || code === "wrong_user" ? code : "other",
      message:
        typeof json?.message === "string"
          ? json.message
          : "The office could not do this just now. Try again in a few minutes.",
    };
  }
  return { ok: true, json };
}

/** Downloads today's numbers, book list and office invoices. */
export async function getTodaysWork(): Promise<{ ok: true } | Failure> {
  const result = await post("/api/clerk/pack", {});
  if (!result.ok) return result;

  const pack = result.json.pack as DeskPack | undefined;
  const clerk = result.json.clerk as { id?: string; name?: string } | undefined;
  if (
    !pack ||
    !clerk?.id ||
    !Array.isArray(pack.numbers) ||
    !Array.isArray(pack.books) ||
    !Array.isArray(pack.invoices)
  ) {
    return { ok: false, code: "other", message: "The office sent something unexpected. Try again." };
  }

  const current = await loadAll();
  if (current.pack && current.pack.clerk_id !== clerk.id) {
    const waiting =
      current.invoices.some((i) => i.state === "unsent") || current.prints.length > 0;
    if (waiting) {
      return {
        ok: false,
        code: "wrong_user",
        message:
          "This computer still has unsent work from another person. That person must sign in and press “Send to the office” first.",
      };
    }
    await clearAllLocal();
  }

  const offset = Date.parse(pack.server_time) - Date.now();
  const stored: StoredPack = {
    ...pack,
    books: pack.books.map((b) => ({ id: Number(b.id), title: String(b.title), price: Number(b.price) })),
    max_discount_percent: Number(pack.max_discount_percent) || 0,
    downloaded_at: new Date().toISOString(),
    clerk_id: clerk.id,
    clerk_name: clerk.name ?? "",
    clock_offset_ms: Number.isFinite(offset) ? offset : 0,
  };
  await savePack(stored);
  return { ok: true };
}

export type SendSummary = {
  ok: true;
  invoices: number;
  prints: number;
  refused: { number: string; reason: string }[];
};

function buildBatch(clerkId: string, invoices: CounterInvoice[], prints: OfficePrint[]): PendingBatch {
  const chosen = invoices.slice(0, BATCH_INVOICES);
  const chosenPrints = prints.slice(0, BATCH_PRINTS);
  return {
    batch_id: crypto.randomUUID(),
    clerk_id: clerkId,
    numbers: chosen.map((i) => i.number),
    prints: chosenPrints,
    payload: {
      batch_id: "",
      device_label: deviceLabel(),
      invoices: chosen.map((i) =>
        i.voided
          ? {
              number: i.number,
              printed_at: i.created_at,
              print_count: i.print_count,
              voided: true,
              void_reason: i.void_reason,
            }
          : {
              number: i.number,
              customer_name: i.customer_name,
              printed_at: i.created_at,
              print_count: i.print_count,
              discount_percent: i.discount_percent,
              discount_reason: i.discount_reason,
              lines: i.lines.map((l) => ({
                book_id: l.book_id,
                quantity: l.quantity,
                unit_price: l.unit_price,
              })),
            }
      ),
      prints: chosenPrints.map((p) => ({
        receipt_id: p.receipt_id,
        count: p.count,
        last_printed_at: p.last_printed_at,
      })),
    },
  };
}

function deviceLabel() {
  const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
  return `Invoice desk on ${nav.userAgentData?.platform || navigator.platform || "a computer"}`.slice(0, 60);
}

/**
 * Sends everything waiting. A batch is kept until the office confirms it, and
 * is re-sent unchanged if the reply was lost, so nothing is sent twice.
 */
export async function sendToOffice(): Promise<SendSummary | Failure> {
  let sentInvoices = 0;
  let sentPrints = 0;
  const refused: { number: string; reason: string }[] = [];

  for (let round = 0; round < 20; round++) {
    const data = await loadAll();
    const clerkId = data.pack?.clerk_id;
    if (!clerkId) {
      return { ok: false, code: "other", message: "Press “Get today's work” first." };
    }

    let batch = data.pending;
    if (!batch) {
      const unsent = data.invoices.filter((i) => i.state === "unsent");
      if (unsent.length === 0 && data.prints.length === 0) break;
      batch = buildBatch(clerkId, unsent, data.prints);
      (batch.payload as { batch_id: string }).batch_id = batch.batch_id;
      await setPending(batch);
    }

    const result = await post("/api/clerk/sync", {
      expected_clerk_id: batch.clerk_id,
      payload: batch.payload,
    });
    if (!result.ok) return result;

    const reply = (result.json.result ?? {}) as {
      rejected?: { number?: string; reason?: string }[];
    };
    const rejected = new Map<string, string>();
    for (const r of reply.rejected ?? []) {
      if (typeof r.number === "string") {
        rejected.set(r.number, typeof r.reason === "string" ? r.reason : "The office did not accept this invoice.");
      }
    }

    await applySendResult(batch, rejected, new Date().toISOString());
    sentInvoices += batch.numbers.length - rejected.size;
    sentPrints += batch.prints.reduce((n, p) => n + p.count, 0);
    for (const [number, reason] of rejected) refused.push({ number, reason });
  }

  return { ok: true, invoices: sentInvoices, prints: sentPrints, refused };
}
