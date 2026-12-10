"use server";

import { requireAdmin } from "@/lib/admin-auth";
import { shrinkNextCovers } from "@/lib/covers";

export type ShrinkResult = {
  ok: boolean;
  processed: number;
  savedBytes: number;
  remaining: number;
  errors: string[];
  message?: string;
};

/** Shrinks a few oversized covers. The browser calls this until none remain. */
export async function shrinkCoverBatch(): Promise<ShrinkResult> {
  await requireAdmin();

  try {
    const result = await shrinkNextCovers(3);
    return { ok: true, ...result };
  } catch (error) {
    return {
      ok: false,
      processed: 0,
      savedBytes: 0,
      remaining: 0,
      errors: [],
      message:
        error instanceof Error ? error.message : "Something went wrong.",
    };
  }
}
