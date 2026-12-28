"use client";

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import CounterInvoiceView from "@/components/clerk-desk/CounterInvoiceView";
import DeskHelp from "@/components/clerk-desk/DeskHelp";
import NewInvoice from "@/components/clerk-desk/NewInvoice";
import OfficeInvoices from "@/components/clerk-desk/OfficeInvoices";
import TodayPanel from "@/components/clerk-desk/TodayPanel";
import { loadAll, type DeskData } from "@/lib/clerk-desk/db";
import { lagosDateTime } from "@/lib/clerk-desk/logic";
import { getTodaysWork, sendToOffice } from "@/lib/clerk-desk/sync";

type View =
  | { name: "home" }
  | { name: "office" }
  | { name: "new" }
  | { name: "today" }
  | { name: "help" }
  | { name: "counter"; number: string; autoPrint: boolean };

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
};

type Notice = { kind: "ok" | "error"; text: string };

function subscribeOnline(callback: () => void) {
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
}

const STALE_HOURS = 30;

export default function DeskApp() {
  const online = useSyncExternalStore(
    subscribeOnline,
    () => navigator.onLine,
    () => true
  );
  const [data, setData] = useState<DeskData | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [view, setView] = useState<View>({ name: "home" });
  const [busy, setBusy] = useState<"pack" | "send" | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [offlineReady, setOfflineReady] = useState(false);
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null);

  const reload = useCallback(async () => {
    try {
      setData(await loadAll());
      setLoadError(false);
    } catch {
      setLoadError(true);
    }
  }, []);

  useEffect(() => {
    let alive = true;
    loadAll().then(
      (loaded) => {
        if (alive) setData(loaded);
      },
      () => {
        if (alive) setLoadError(true);
      }
    );
    return () => {
      alive = false;
    };
  }, []);

  // A clock for "how old is today's work", refreshed every minute.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);

  // Make the browser keep this computer's saved work, and make the page work offline.
  useEffect(() => {
    try {
      void navigator.storage?.persist?.();
    } catch {
      /* not supported */
    }

    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;

    const onMessage = (event: MessageEvent) => {
      const d = event.data as { type?: string; failed?: number; hasPage?: boolean } | null;
      if (d?.type === "CACHED") setOfflineReady(d.failed === 0 && d.hasPage === true);
    };
    navigator.serviceWorker.addEventListener("message", onMessage);

    navigator.serviceWorker
      .register("/clerk-sw.js", { scope: "/clerk/desk", updateViaCache: "none" })
      .then(() => navigator.serviceWorker.ready)
      .then((registration) => {
        const urls = new Set<string>();
        performance.getEntriesByType("resource").forEach((e) => urls.add(e.name));
        document.querySelectorAll<HTMLScriptElement>("script[src]").forEach((s) => urls.add(s.src));
        document.querySelectorAll<HTMLLinkElement>("link[href]").forEach((l) => urls.add(l.href));
        urls.add(new URL("/clerk-desk.webmanifest", location.origin).href);
        urls.add(new URL("/clerk-desk-192.png", location.origin).href);
        urls.add(new URL("/clerk-desk-512.png", location.origin).href);
        urls.add(new URL("/mebp-logo%20wide.jpeg", location.origin).href);
        urls.add(new URL("/mebp-logo.jpeg", location.origin).href);
        registration.active?.postMessage({ type: "CACHE_URLS", urls: [...urls] });
      })
      .catch(() => setOfflineReady(false));

    const onInstall = (event: Event) => {
      event.preventDefault();
      setInstallEvent(event as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", onInstall);

    return () => {
      navigator.serviceWorker.removeEventListener("message", onMessage);
      window.removeEventListener("beforeinstallprompt", onInstall);
    };
  }, []);

  const pack = data?.pack ?? null;
  const offset = pack?.clock_offset_ms ?? 0;
  const nowIso = useCallback(() => new Date(Date.now() + offset).toISOString(), [offset]);

  const localPrints = useMemo(() => {
    const map = new Map<string, number>();
    data?.prints.forEach((p) => map.set(p.receipt_id, p.count));
    return map;
  }, [data]);

  const unsent = data?.invoices.filter((i) => i.state === "unsent") ?? [];
  const refused = data?.invoices.filter((i) => i.state === "refused") ?? [];
  const hoursOld = pack ? (now - Date.parse(pack.downloaded_at)) / 3600000 : 0;
  const clockMinutes = Math.round(Math.abs(offset) / 60000);

  async function getWork() {
    setBusy("pack");
    setNotice(null);
    const result = await getTodaysWork();
    setBusy(null);
    if (result.ok) {
      setNotice({ kind: "ok", text: "Done. Today's numbers, books and invoices are on this computer." });
      await reload();
    } else {
      setNotice({ kind: "error", text: result.message });
    }
  }

  async function send() {
    setBusy("send");
    setNotice(null);
    const result = await sendToOffice();
    setBusy(null);
    await reload();
    if (!result.ok) {
      setNotice({ kind: "error", text: result.message });
      return;
    }
    const parts = [
      `Sent ${result.invoices} invoice${result.invoices === 1 ? "" : "s"}`,
      result.prints > 0 ? `and ${result.prints} print${result.prints === 1 ? "" : "s"}` : "",
    ].filter(Boolean);
    if (result.refused.length > 0) {
      setNotice({
        kind: "error",
        text: `${parts.join(" ")}. The office did not accept ${result.refused.length} invoice${
          result.refused.length === 1 ? "" : "s"
        }. Open them below and tell the office.`,
      });
    } else {
      setNotice({ kind: "ok", text: `${parts.join(" ")}. The office can see them now.` });
    }
  }

  async function installApp() {
    if (!installEvent) return;
    await installEvent.prompt();
    setInstallEvent(null);
  }

  const nav: { name: View["name"]; label: string }[] = [
    { name: "home", label: "Home" },
    { name: "office", label: "Office invoices" },
    { name: "new", label: "New counter invoice" },
    { name: "today", label: `Today & send${unsent.length ? ` (${unsent.length})` : ""}` },
    { name: "help", label: "Help" },
  ];

  const counterOpen =
    view.name === "counter" ? data?.invoices.find((i) => i.number === view.number) : undefined;

  return (
    <div className="desk-root min-h-screen bg-gray-50 pb-16 text-gray-900">
      <header className="border-b border-gray-200 bg-white">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/mebp-logo.jpeg" alt="MEBP" className="h-12 w-auto" />
          <div className="flex-1">
            <p className="text-lg font-extrabold leading-tight">Invoice Desk</p>
            <p className="text-sm text-gray-600">{pack?.clerk_name || "Not signed in on this computer yet"}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-sm font-semibold">
            <span
              className={`rounded-full px-3 py-1 ${
                online ? "bg-green-100 text-green-800" : "bg-amber-100 text-amber-900"
              }`}
            >
              {online ? "Internet: on" : "Internet: off — you can still work"}
            </span>
            <span
              className={`rounded-full px-3 py-1 ${
                offlineReady ? "bg-green-100 text-green-800" : "bg-gray-100 text-gray-700"
              }`}
            >
              {offlineReady ? "Ready to work offline" : "Not ready offline yet"}
            </span>
          </div>
        </div>
        <nav aria-label="Invoice desk" className="mx-auto flex max-w-4xl flex-wrap gap-2 px-4 pb-3">
          {nav.map((item) => (
            <button
              key={item.name}
              type="button"
              onClick={() => {
                setView({ name: item.name } as View);
                setNotice(null);
              }}
              aria-current={view.name === item.name ? "page" : undefined}
              className={`min-h-12 rounded-xl px-4 text-base font-bold ${
                view.name === item.name
                  ? "bg-green-700 text-white"
                  : "border border-gray-300 bg-white text-gray-900 hover:border-green-700"
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>
      </header>

      <main className="mx-auto max-w-4xl space-y-5 px-4 py-6">
        {loadError && (
          <p role="alert" className="rounded-xl border-2 border-red-300 bg-red-50 p-4 text-lg text-red-800">
            This computer&apos;s saved work could not be opened. Close other windows of the invoice desk and
            reload the page. Do not clear the browser&apos;s data.
          </p>
        )}

        {notice && (
          <p
            role="status"
            className={`rounded-xl px-4 py-3 text-lg ${
              notice.kind === "ok" ? "bg-green-50 text-green-900" : "bg-red-50 text-red-800"
            }`}
          >
            {notice.text}
          </p>
        )}

        {pack?.blocked_reason && (
          <p className="rounded-xl border-2 border-amber-300 bg-amber-50 p-4 text-lg text-amber-900">
            {pack.blocked_reason}
          </p>
        )}
        {pack && hoursOld > STALE_HOURS && (
          <p className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-base text-amber-900">
            Today&apos;s work was last downloaded {lagosDateTime(pack.downloaded_at)}. When you have internet,
            press “Get today&apos;s work”.
          </p>
        )}
        {clockMinutes >= 5 && (
          <p className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-base text-amber-900">
            This computer&apos;s clock is about {clockMinutes} minutes {offset > 0 ? "slow" : "fast"}. The desk
            corrects for it, but please ask for the clock to be set right.
          </p>
        )}
        {refused.length > 0 && (
          <p className="rounded-xl border-2 border-red-300 bg-red-50 p-4 text-base text-red-800">
            The office did not accept {refused.length} invoice{refused.length === 1 ? "" : "s"}. Open “Today
            &amp; send” and tell the office.
          </p>
        )}

        {view.name === "home" && (
          <Home
            online={online}
            busy={busy}
            hasPack={!!pack}
            unsent={unsent.length}
            downloadedAt={pack?.downloaded_at}
            numbersLeft={
              pack
                ? pack.numbers.filter((n) => !data?.invoices.some((i) => i.number === n)).length
                : 0
            }
            onGetWork={getWork}
            go={(name) => setView({ name } as View)}
          />
        )}

        {view.name === "office" &&
          (pack ? (
            <OfficeInvoices
              pack={pack}
              localPrints={localPrints}
              nowIso={nowIso}
              onChanged={() => void reload()}
            />
          ) : (
            <NeedWork online={online} busy={busy === "pack"} onGetWork={getWork} />
          ))}

        {view.name === "new" &&
          (pack ? (
            <NewInvoice
              pack={pack}
              nowIso={nowIso}
              onSaved={async (number) => {
                await reload();
                setView({ name: "counter", number, autoPrint: true });
              }}
            />
          ) : (
            <NeedWork online={online} busy={busy === "pack"} onGetWork={getWork} />
          ))}

        {view.name === "today" && (
          <TodayPanel
            invoices={data?.invoices ?? []}
            prints={data?.prints ?? []}
            online={online}
            sending={busy === "send"}
            sendMessage={null}
            onSend={send}
            onOpen={(number) => setView({ name: "counter", number, autoPrint: false })}
          />
        )}

        {view.name === "counter" &&
          (counterOpen ? (
            <CounterInvoiceView
              key={counterOpen.number}
              invoice={counterOpen}
              autoPrint={view.autoPrint}
              onChanged={() => void reload()}
              onBack={() => setView({ name: "today" })}
            />
          ) : (
            <p className="text-lg text-gray-700">Opening…</p>
          ))}

        {view.name === "help" && <DeskHelp canInstall={!!installEvent} onInstall={installApp} />}
      </main>
    </div>
  );
}

function NeedWork({
  online,
  busy,
  onGetWork,
}: {
  online: boolean;
  busy: boolean;
  onGetWork: () => void;
}) {
  return (
    <div className="space-y-4 rounded-xl border border-gray-300 bg-white p-6 text-lg">
      <p className="font-bold">Today&apos;s work has not been downloaded yet.</p>
      <p>Connect to the internet, sign in, and press the button. You only need the internet for this step.</p>
      <GetWorkButton online={online} busy={busy} onGetWork={onGetWork} />
    </div>
  );
}

function GetWorkButton({
  online,
  busy,
  onGetWork,
}: {
  online: boolean;
  busy: boolean;
  onGetWork: () => void;
}) {
  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={onGetWork}
        disabled={busy || !online}
        className="min-h-14 rounded-xl bg-green-700 px-6 text-lg font-bold text-white hover:bg-green-800 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {busy ? "Getting it..." : "Get today's work"}
      </button>
      <p className="text-base text-gray-700">
        Not signed in? <a className="font-semibold text-green-700 underline" href="/clerk/login">Sign in here</a>, then come back to this page.
      </p>
    </div>
  );
}

function Home({
  online,
  busy,
  hasPack,
  unsent,
  downloadedAt,
  numbersLeft,
  onGetWork,
  go,
}: {
  online: boolean;
  busy: "pack" | "send" | null;
  hasPack: boolean;
  unsent: number;
  downloadedAt?: string;
  numbersLeft: number;
  onGetWork: () => void;
  go: (name: "office" | "new" | "today" | "help") => void;
}) {
  const tile =
    "block min-h-28 w-full rounded-2xl border-2 border-gray-200 bg-white p-5 text-left shadow-sm hover:border-green-700";
  return (
    <div className="space-y-6">
      <section className="space-y-3 rounded-2xl border border-gray-300 bg-white p-5">
        <h2 className="text-xl font-bold">Step 1 — Every morning, with internet</h2>
        <GetWorkButton online={online} busy={busy === "pack"} onGetWork={onGetWork} />
        {hasPack && (
          <p className="text-base text-gray-700">
            Last downloaded: {lagosDateTime(downloadedAt)}. Invoice numbers left: <strong>{numbersLeft}</strong>.
          </p>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-bold">Step 2 — During the day (no internet needed)</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <button type="button" className={tile} onClick={() => go("office")}>
            <span className="block text-xl font-extrabold">Print an office invoice</span>
            <span className="mt-1 block text-base text-gray-700">A customer is collecting their books.</span>
          </button>
          <button type="button" className={tile} onClick={() => go("new")}>
            <span className="block text-xl font-extrabold">New counter invoice</span>
            <span className="mt-1 block text-base text-gray-700">A customer buys at the counter.</span>
          </button>
        </div>
      </section>

      <section className="space-y-3 rounded-2xl border border-gray-300 bg-white p-5">
        <h2 className="text-xl font-bold">Step 3 — Every evening, with internet</h2>
        <button
          type="button"
          onClick={() => go("today")}
          className="min-h-14 rounded-xl bg-green-700 px-6 text-lg font-bold text-white hover:bg-green-800"
        >
          {unsent > 0 ? `Send ${unsent} invoice${unsent === 1 ? "" : "s"} to the office` : "Today & send"}
        </button>
      </section>
    </div>
  );
}
