"use client";

import { useState } from "react";
import { ImageDown } from "lucide-react";

import { shrinkCoverBatch } from "./cover-actions";

const mb = (bytes: number) => (bytes / 1048576).toFixed(1);

export default function CoverOptimiser({
  largeCount,
  largeBytes,
}: {
  largeCount: number;
  largeBytes: number;
}) {
  const [running, setRunning] = useState(false);
  const [done, setDone] = useState(0);
  const [saved, setSaved] = useState(0);
  const [notes, setNotes] = useState<string[]>([]);
  const [finished, setFinished] = useState(false);
  const [error, setError] = useState("");

  async function run() {
    setRunning(true);
    setError("");
    setNotes([]);
    setFinished(false);

    let totalDone = 0;
    let totalSaved = 0;
    const allNotes: string[] = [];

    try {
      // Each call handles a few covers; keep going until none are left.
      for (let guard = 0; guard < 100; guard++) {
        const result = await shrinkCoverBatch();

        if (!result.ok) {
          setError(result.message ?? "Something went wrong.");
          break;
        }

        totalDone += result.processed;
        totalSaved += result.savedBytes;
        allNotes.push(...result.errors);
        setDone(totalDone);
        setSaved(totalSaved);
        setNotes([...allNotes]);

        if (result.remaining <= 0 || (result.processed === 0 && result.errors.length === 0)) {
          setFinished(true);
          break;
        }

        if (result.processed === 0) break;
      }
    } catch {
      setError("The connection was interrupted. You can run it again; covers already done are skipped.");
    } finally {
      setRunning(false);
    }
  }

  if (largeCount === 0 && !finished) {
    return (
      <div className="rounded-xl border border-green-200 bg-green-50 p-4 text-sm text-green-800">
        All book covers are already a good size.
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 sm:p-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex gap-3">
          <ImageDown className="mt-0.5 shrink-0 text-amber-700" size={22} />
          <div>
            <p className="font-semibold text-gray-900">
              {largeCount} book covers are too large ({mb(largeBytes)} MB)
            </p>
            <p className="mt-1 text-sm text-gray-700">
              Large covers make the website slow and sometimes fail to show.
              Optimising shrinks them to a web-friendly size. Each original is
              first copied to a private backup, so nothing is lost.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={run}
          disabled={running}
          className="shrink-0 rounded-xl bg-green-700 px-5 py-3 text-sm font-semibold text-white transition hover:bg-green-800 disabled:opacity-60"
        >
          {running ? `Optimising… ${done} done` : "Optimise covers"}
        </button>
      </div>

      {(running || finished || done > 0) && (
        <p className="mt-4 text-sm font-medium text-gray-800" aria-live="polite">
          {finished
            ? `Finished: ${done} covers optimised, ${mb(saved)} MB saved. Refresh this page to see the new sizes.`
            : `${done} covers done so far, ${mb(saved)} MB saved…`}
        </p>
      )}

      {error && <p className="mt-3 text-sm font-medium text-red-700">{error}</p>}

      {notes.length > 0 && (
        <ul className="mt-3 list-disc space-y-1 pl-5 text-xs text-gray-700">
          {notes.slice(0, 8).map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
