
"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase-browser";

export default function AuthCallbackPage() {
  const router = useRouter();
  const [message, setMessage] = useState(
    "Verifying your invitation..."
  );

  useEffect(() => {
    let cancelled = false;

    async function handleCallback() {
      const supabase = createClient();

      const params = new URLSearchParams(
        window.location.hash.slice(1)
      );

      const accessToken = params.get("access_token");
      const refreshToken = params.get("refresh_token");
      const invitationType = params.get("type");

      const authError =
        params.get("error_description") ||
        params.get("error");

      if (authError) {
        setMessage(
          "Your invitation link is invalid or has expired. Please contact the administrator."
        );
        return;
      }

      if (
        !accessToken ||
        !refreshToken ||
        invitationType !== "invite"
      ) {
        setMessage(
          "We couldn't verify this invitation. Please use the invitation link sent to your email."
        );
        return;
      }

      const { error } = await supabase.auth.setSession({
        access_token: accessToken,
        refresh_token: refreshToken,
      });

      if (error) {
        setMessage(
          "Your invitation could not be verified. Please contact the administrator."
        );
        return;
      }

      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      if (userError || !user) {
        await supabase.auth.signOut();

        setMessage(
          "We couldn't verify your account. Please try your invitation link again."
        );
        return;
      }

      if (cancelled) return;

      // Remove authentication tokens from the visible URL.
      window.history.replaceState(
        null,
        "",
        window.location.pathname
      );

      router.replace("/auth/accept-invitation");
    }

    handleCallback();

    return () => {
      cancelled = true;
    };
  }, [router]);

  return (
    <main className="flex min-h-screen items-center justify-center bg-gray-50 px-4">
      <div className="w-full max-w-md rounded-2xl border border-gray-200 bg-white p-8 text-center shadow-sm">
        <h1 className="text-2xl font-bold text-green-700">
          MEBP Account Verification
        </h1>

        <p className="mt-4 text-gray-600">
          {message}
        </p>
      </div>
    </main>
  );
}
