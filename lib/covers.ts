import "server-only";

import sharp from "sharp";

import { createAdminClient } from "@/lib/supabase-admin";

export const COVER_BUCKET = "book-covers";
export const COVER_BACKUP_BUCKET = "book-covers-originals";

/** Covers bigger than this are worth shrinking. */
export const LARGE_COVER_BYTES = 450 * 1024;

const MAX_WIDTH = 1400;
const QUALITY = 82;

/**
 * Resizes a cover to at most 1400 px wide and saves it as a JPEG.
 * A cover that was 2 MB becomes roughly 150 to 250 KB and looks the same
 * on screen.
 */
export async function shrinkCover(input: Uint8Array): Promise<Buffer> {
  return sharp(input)
    .rotate()
    .resize({ width: MAX_WIDTH, withoutEnlargement: true })
    .jpeg({ quality: QUALITY, mozjpeg: true })
    .toBuffer();
}

export type CoverFile = { name: string; bytes: number };

/** Every cover in storage with its size. */
export async function listCovers(): Promise<CoverFile[]> {
  const storage = createAdminClient().storage.from(COVER_BUCKET);
  const covers: CoverFile[] = [];

  for (let offset = 0; ; offset += 100) {
    const { data, error } = await storage.list("", {
      limit: 100,
      offset,
      sortBy: { column: "name", order: "asc" },
    });

    if (error) throw new Error(`Could not list covers: ${error.message}`);

    for (const file of data ?? []) {
      if (!file.name || !/\.(jpe?g|png|webp)$/i.test(file.name)) continue;
      const size = Number(
        (file.metadata as { size?: number } | null)?.size ?? 0
      );
      covers.push({ name: file.name, bytes: size });
    }

    if (!data || data.length < 100) break;
  }

  return covers;
}

export async function getCoverStatus() {
  const covers = await listCovers();
  const large = covers.filter((c) => c.bytes > LARGE_COVER_BYTES);

  return {
    total: covers.length,
    largeCount: large.length,
    largeBytes: large.reduce((sum, c) => sum + c.bytes, 0),
  };
}

/**
 * Shrinks up to `limit` oversized covers. The original of each is copied to
 * a private backup bucket first (and never overwritten if a backup already
 * exists). Returns how many oversized covers are still left.
 */
export async function shrinkNextCovers(limit: number) {
  const admin = createAdminClient();
  const covers = await listCovers();
  const large = covers.filter((c) => c.bytes > LARGE_COVER_BYTES);
  const batch = large.slice(0, limit);

  // Make sure the private backup bucket exists.
  const { data: bucket } = await admin.storage.getBucket(COVER_BACKUP_BUCKET);
  if (!bucket) {
    const { error } = await admin.storage.createBucket(COVER_BACKUP_BUCKET, {
      public: false,
    });
    if (error && !/already exists/i.test(error.message)) {
      throw new Error(`Could not create the backup bucket: ${error.message}`);
    }
  }

  let savedBytes = 0;
  const errors: string[] = [];
  let processed = 0;

  for (const cover of batch) {
    try {
      const { data: blob, error: downloadError } = await admin.storage
        .from(COVER_BUCKET)
        .download(cover.name);
      if (downloadError || !blob) {
        throw new Error(downloadError?.message ?? "download failed");
      }

      const original = new Uint8Array(await blob.arrayBuffer());
      const smaller = await shrinkCover(original);

      if (smaller.length >= original.length) {
        // Nothing to gain; leave it alone but stop it counting as "large".
        errors.push(`${cover.name}: already as small as it can be`);
        continue;
      }

      const { error: backupError } = await admin.storage
        .from(COVER_BACKUP_BUCKET)
        .upload(cover.name, original, {
          contentType: blob.type || "image/jpeg",
          upsert: false,
        });
      if (backupError && !/already exists|duplicate/i.test(backupError.message)) {
        throw new Error(`backup failed: ${backupError.message}`);
      }

      const { error: uploadError } = await admin.storage
        .from(COVER_BUCKET)
        .upload(cover.name, smaller, {
          contentType: "image/jpeg",
          upsert: true,
          cacheControl: "31536000",
        });
      if (uploadError) throw new Error(uploadError.message);

      savedBytes += original.length - smaller.length;
      processed++;
    } catch (error) {
      errors.push(
        `${cover.name}: ${error instanceof Error ? error.message : "failed"}`
      );
    }
  }

  const remaining = Math.max(0, large.length - processed - errors.length);

  return { processed, savedBytes, errors, remaining };
}
