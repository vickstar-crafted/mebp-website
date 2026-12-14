"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import AuthShell from "@/components/auth/AuthShell";
import { createClient } from "@/lib/supabase-browser";

type Phase = "checking" | "ready" | "invalid" | "done";

export default function ResetPasswordPage() {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>("checking");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function establishSession() {
      const supabase = createClient();
      const hash = new URLSearchParams(window.location.hash.slice(1));
      const query = new URLSearchParams(window.location.search);

      let ok = false;

      const accessToken = hash.get("access_token");
      const refreshToken = hash.get("refresh_token");
      const code = query.get("code");

      if (hash.get("error") || hash.get("error_description") || query.get("error")) {
        ok = false;
      } else if (accessToken && refreshToken && hash.get("type") === "recovery") {
        const { error: sessionError } = await supabase.auth.setSession({
          access_token: accessToken,
          refresh_token: refreshToken,
        });
        ok = !sessionError;
      } else if (code) {
        const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
        ok = !exchangeError;
      }

      if (cancelled) return;

      // Keep tokens and codes out of the address bar and browser history.
      window.history.replaceState(null, "", window.location.pathname);
      setPhase(ok ? "ready" : "invalid");
    }

    establishSession();
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    if (password.length < 12) {
      setError("Your password must contain at least 12 characters.");
      return;
    }
    if (password !== confirm) {
      setError("Your passwords do not match.");
      return;
    }

    setSaving(true);
    const supabase = createClient();

    const { data: userData } = await supabase.auth.getUser();
    const userId = userData.user?.id;

    const { error: updateError } = await supabase.auth.updateUser({ password });
    if (updateError) {
      setError(updateError.message);
      setSaving(false);
      return;
    }

    let destination = "/staff/login";
    if (userId) {
      const { data: profile } = await supabase
        .from("profiles")
        .select("role")
        .eq("id", userId)
        .maybeSingle();
      if (profile?.role === "admin") destination = "/admin/login";
      else if (profile?.role === "agent") destination = "/agent/login";
      else if (profile?.role === "clerk") destination = "/clerk/login";
    }

    // Make the person sign in with the new password.
    await supabase.auth.signOut();
    setPhase("done");
    setTimeout(() => router.replace(destination), 1500);
  }

  return (
    <AuthShell title="Choose a new password">
      {phase === "checking" && <p className="text-sm text-gray-600">Checking your reset link...</p>}

      {phase === "invalid" && (
        <div className="space-y-4">
          <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
            This reset link is invalid or has expired. Please request a new one.
          </p>
          <Link href="/auth/forgot-password" className="block text-center text-sm font-medium text-green-700 hover:underline">
            Request a new link
          </Link>
        </div>
      )}

      {phase === "done" && (
        <p role="status" className="rounded-lg bg-green-50 px-4 py-3 text-sm text-green-800">
          Password changed. Taking you to sign in...
        </p>
      )}

      {phase === "ready" && (
        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label htmlFor="password" className="mb-2 block text-sm font-medium text-gray-700">
              New password (at least 12 characters)
            </label>
            <input
              id="password" type="password" autoComplete="new-password" required minLength={12}
              value={password} onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-lg border border-gray-300 px-4 py-3 text-base outline-none transition focus:border-green-600 focus:ring-2 focus:ring-green-100 sm:text-sm"
            />
          </div>
          <div>
            <label htmlFor="confirm" className="mb-2 block text-sm font-medium text-gray-700">
              Confirm new password
            </label>
            <input
              id="confirm" type="password" autoComplete="new-password" required minLength={12}
              value={confirm} onChange={(e) => setConfirm(e.target.value)}
              className="w-full rounded-lg border border-gray-300 px-4 py-3 text-base outline-none transition focus:border-green-600 focus:ring-2 focus:ring-green-100 sm:text-sm"
            />
          </div>
          {error && (
            <div role="alert" className="rounded-lg border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-700">
              {error}
            </div>
          )}
          <button type="submit" disabled={saving}
            className="w-full rounded-lg bg-green-700 px-5 py-3 text-sm font-semibold text-white transition hover:bg-green-800 disabled:cursor-not-allowed disabled:opacity-60">
            {saving ? "Saving..." : "Change password"}
          </button>
        </form>
      )}
    </AuthShell>
  );
}
