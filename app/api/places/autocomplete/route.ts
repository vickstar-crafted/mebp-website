import { NextResponse, type NextRequest } from "next/server";

/**
 * Address suggestions for the location fields, powered by the Google Places
 * API (New). The API key stays on the server and is never sent to browsers.
 *
 * If GOOGLE_MAPS_API_KEY is not set, this returns an empty list and the
 * location fields behave as ordinary text boxes.
 */

// MEBP delivers in Nigeria. Remove this line to suggest places worldwide.
const REGION_CODES = ["ng"];

const MIN_QUERY_LENGTH = 3;
const MAX_QUERY_LENGTH = 120;
const MAX_SUGGESTIONS = 5;

// Basic abuse protection: at most 40 lookups per minute per visitor.
// (Per server instance; set a daily quota on the Google key as the real cap.)
const WINDOW_MS = 60_000;
const MAX_REQUESTS = 40;
const hits = new Map<string, { count: number; resetAt: number }>();

function isRateLimited(key: string) {
  const now = Date.now();
  const entry = hits.get(key);

  if (!entry || entry.resetAt < now) {
    hits.set(key, { count: 1, resetAt: now + WINDOW_MS });

    if (hits.size > 5000) {
      for (const [k, v] of hits) {
        if (v.resetAt < now) hits.delete(k);
      }
    }

    return false;
  }

  entry.count += 1;
  return entry.count > MAX_REQUESTS;
}

type GoogleSuggestion = {
  placePrediction?: {
    placeId?: string;
    text?: { text?: string };
  };
};

export async function GET(request: NextRequest) {
  const apiKey = process.env.GOOGLE_MAPS_API_KEY;

  if (!apiKey) {
    return NextResponse.json({ suggestions: [], disabled: true });
  }

  // Only the site's own pages may call this endpoint.
  const fetchSite = request.headers.get("sec-fetch-site");

  if (fetchSite && fetchSite !== "same-origin") {
    return NextResponse.json({ suggestions: [] }, { status: 403 });
  }

  const forwarded = request.headers.get("x-forwarded-for") ?? "";
  const client = forwarded.split(",")[0]?.trim() || "unknown";

  if (isRateLimited(client)) {
    return NextResponse.json({ suggestions: [] }, { status: 429 });
  }

  const input = (request.nextUrl.searchParams.get("q") ?? "").trim();
  const sessionToken = request.nextUrl.searchParams.get("session") ?? "";

  if (input.length < MIN_QUERY_LENGTH || input.length > MAX_QUERY_LENGTH) {
    return NextResponse.json({ suggestions: [] });
  }

  const body: Record<string, unknown> = {
    input,
    languageCode: "en",
    includedRegionCodes: REGION_CODES,
  };

  if (/^[A-Za-z0-9_-]{16,64}$/.test(sessionToken)) {
    body.sessionToken = sessionToken;
  }

  try {
    const response = await fetch(
      "https://places.googleapis.com/v1/places:autocomplete",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Goog-Api-Key": apiKey,
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(5000),
      }
    );

    if (!response.ok) {
      console.error(
        "Google Places autocomplete failed:",
        response.status,
        (await response.text()).slice(0, 300)
      );

      return NextResponse.json({ suggestions: [] });
    }

    const data = (await response.json()) as {
      suggestions?: GoogleSuggestion[];
    };

    const suggestions = (data.suggestions ?? [])
      .map((item) => ({
        id: item.placePrediction?.placeId ?? "",
        text: item.placePrediction?.text?.text ?? "",
      }))
      .filter((item) => item.id && item.text)
      .slice(0, MAX_SUGGESTIONS);

    return NextResponse.json({ suggestions });
  } catch (error) {
    console.error("Google Places autocomplete error:", error);
    return NextResponse.json({ suggestions: [] });
  }
}
