"use client";

import Image from "next/image";
import { useState } from "react";
import { BookOpen } from "lucide-react";

const COVER_BASE =
  "https://opigtrpgtyssktfybqqy.supabase.co/storage/v1/object/public/book-covers";

/**
 * A book cover that fills a fixed landscape box edge to edge, so every card
 * in a grid lines up. Covers are full-wrap spreads (back and front), roughly
 * 7:5, so very little is trimmed. Images are resized by Next.js instead of
 * sending the multi-megabyte originals. If a cover is missing, a tidy
 * placeholder with the title is shown.
 */
export default function BookCover({
  slug,
  title,
  sizes = "(min-width: 1280px) 25vw, (min-width: 640px) 33vw, 100vw",
  zoomOnHover = true,
  className = "",
}: {
  slug: string;
  title: string;
  sizes?: string;
  zoomOnHover?: boolean;
  className?: string;
}) {
  // 0 = resized copy from Next.js, 1 = original file, 2 = give up (placeholder).
  // If the resizer is slow or times out, we fall back to the original image
  // so a cover never turns into a blank card just because of a hiccup.
  const [stage, setStage] = useState<0 | 1 | 2>(0);

  return (
    <div
      className={`relative aspect-[7/5] w-full overflow-hidden bg-gray-50 ${className}`}
    >
      {stage === 2 ? (
        <div className="flex h-full w-full flex-col items-center justify-center gap-3 p-6 text-center">
          <BookOpen size={36} className="text-green-700" aria-hidden="true" />
          <p className="line-clamp-4 text-sm font-semibold text-gray-700">
            {title}
          </p>
        </div>
      ) : (
        <Image
          key={stage}
          src={`${COVER_BASE}/${slug}.jpg`}
          alt={title}
          fill
          sizes={sizes}
          unoptimized={stage === 1}
          onError={() => setStage(stage === 0 ? 1 : 2)}
          className={`object-cover transition-transform duration-500 ${
            zoomOnHover ? "group-hover:scale-105" : ""
          }`}
        />
      )}
    </div>
  );
}
