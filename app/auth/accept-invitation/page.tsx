
"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase-browser";

export default function AcceptInvitationPage() {
  const supabase = createClient();
  const router = useRouter();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    async function checkInvitation() {
      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();

      if (authError || !user || !user.email_confirmed_at) {
        router.replace("/admin/login");
        return;
      }

      const { data: profile, error: profileError } =
        await supabase
          .from("profiles")
          .select("email, role, is_active")
          .eq("id", user.id)
          .maybeSingle();

      if (
        profileError ||
        !profile ||
        !["staff", "agent", "clerk"].includes(profile.role) ||
        profile.is_active !== false
      ) {
        setError(
          "This invitation is invalid, already activated, or unavailable. Please contact the administrator."
        );
        setLoading(false);
        return;
      }

      setEmail(user.email ?? "");
      setLoading(false);
    }

    checkInvitation();
  }, [router, supabase]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");

    if (password.length < 12) {
      setError("Your password must contain at least 12 characters.");
      return;
    }

    if (password !== confirmPassword) {
      setError("Your passwords do not match.");
      return;
    }

    setSubmitting(true);

    const { error: passwordError } =
      await supabase.auth.updateUser({ password });

    if (passwordError) {
      setError(passwordError.message);
      setSubmitting(false);
      return;
    }

    const { data: activated, error: activationError } =
      await supabase.rpc("activate_mebp_invited_profile");

    if (activationError || activated !== true) {
      setError(
        "Your password was saved, but account activation could not be completed. Please contact the administrator."
      );
      setSubmitting(false);
      return;
    }

    const {
      data: { user },
    } = await supabase.auth.getUser();

    const { data: profile } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", user?.id ?? "")
      .maybeSingle();

    if (profile?.role === "staff") {
      router.replace("/staff");
    } else if (profile?.role === "agent") {
      router.replace("/agent");
    } else if (profile?.role === "clerk") {
      router.replace("/clerk");
    } else {
      await supabase.auth.signOut();
      router.replace("/admin/login");
    }

    router.refresh();
  }

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center">
        <p className="text-gray-600">
          Verifying your invitation...
        </p>
      </main>
    );
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-gray-50 px-4">
      <div className="w-full max-w-md rounded-2xl border border-gray-200 bg-white p-8 shadow-sm">
        <Image
          src="/mebp-logo wide.jpeg"
          alt="Model Educational Book Publishers Limited"
          width={300}
          height={66}
          priority
          className="mx-auto h-auto w-full max-w-[15rem] object-contain"
        />

        <h1 className="mt-6 text-center text-2xl font-bold text-green-700">
          Set Up Your MEBP Account
        </h1>

        <p className="mt-3 text-center text-sm text-gray-600">
          Complete your account setup to access your MEBP portal.
        </p>

        <form onSubmit={handleSubmit} className="mt-8 space-y-5">
          <div>
            <label className="mb-2 block text-sm font-medium">
              Email address
            </label>

            <input
              type="email"
              value={email}
              readOnly
              className="w-full rounded-lg border border-gray-300 bg-gray-100 px-4 py-3"
            />
          </div>

          <div>
            <label className="mb-2 block text-sm font-medium">
              New password
            </label>

            <input
              type="password"
              required
              minLength={12}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-lg border border-gray-300 px-4 py-3"
              placeholder="At least 12 characters"
            />
          </div>

          <div>
            <label className="mb-2 block text-sm font-medium">
              Confirm password
            </label>

            <input
              type="password"
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full rounded-lg border border-gray-300 px-4 py-3"
              placeholder="Enter your password again"
            />
          </div>

          {error && (
            <p className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-lg bg-green-700 px-4 py-3 font-semibold text-white hover:bg-green-800 disabled:opacity-60"
          >
            {submitting ? "Setting up account..." : "Activate Account"}
          </button>
        </form>
      </div>
    </main>
  );
}
