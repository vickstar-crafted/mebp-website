"use client";

import { useEffect } from "react";

export default function GlobalError({
  error,
  unstable_retry,
}: {
  error: Error & { digest?: string };
  unstable_retry: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <html lang="en">
      <body style={{ margin: 0, fontFamily: "Arial, Helvetica, sans-serif", background: "#f9fafb", color: "#111827" }}>
        <main style={{ minHeight: "100vh", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "1rem", textAlign: "center" }}>
          <h1 style={{ fontSize: "1.75rem", margin: 0 }}>Something went wrong</h1>
          <p style={{ maxWidth: "26rem", lineHeight: 1.6, color: "#4b5563" }}>
            Model Educational Book Publishers could not load this page. Please try again.
          </p>
          <button
            type="button"
            onClick={() => unstable_retry()}
            style={{ marginTop: "1rem", background: "#15803d", color: "#fff", border: 0, borderRadius: 8, padding: "0.8rem 1.5rem", fontWeight: 600, fontSize: "0.95rem" }}
          >
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
