
"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import { createClient } from "@/lib/supabase-browser";
import ThemeToggle from "@/components/ThemeToggle";

type PortalRole = "admin" | "staff" | "agent" | "clerk";

type PortalLoginFormProps = {
  role: PortalRole;
};

const PORTAL_CONFIG = {
  admin: {
    title: "Administrator Login",
    description: "Access the MEBP administration system.",
    destination: "/admin",
  },
  staff: {
    title: "Staff Login",
    description: "Access your MEBP staff workspace.",
    destination: "/staff",
  },
  agent: {
    title: "Agent Login",
    description: "Access your MEBP agent workspace.",
    destination: "/agent",
  },
  clerk: {
    title: "Invoice Clerk Login",
    description: "Sign in to print invoices for customers.",
    destination: "/clerk",
  },
};

export default function PortalLoginForm({
  role,
}: PortalLoginFormProps) {
  const router = useRouter();
  const supabase = createClient();
  const config = PORTAL_CONFIG[role];

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setLoading(true);
    setError("");

    const normalizedEmail = email.trim().toLowerCase();

    const { data, error: loginError } =
      await supabase.auth.signInWithPassword({
        email: normalizedEmail,
        password,
      });

    if (loginError || !data.user) {
      setError("Invalid email or password.");
      setLoading(false);
      return;
    }

    const { data: profile, error: profileError } =
      await supabase
        .from("profiles")
        .select("role, is_active")
        .eq("id", data.user.id)
        .maybeSingle();

    if (profileError || !profile || profile.is_active !== true) {
      await supabase.auth.signOut();

      setError(
        "Your account is inactive or has not been authorised. Contact the administrator."
      );

      setLoading(false);
      return;
    }

    if (
      profile.role !== "admin" &&
      profile.role !== "staff" &&
      profile.role !== "agent" &&
      profile.role !== "clerk"
    ) {
      await supabase.auth.signOut();

      setError("Your account does not have a valid role.");
      setLoading(false);
      return;
    }

    if (profile.role !== role) {
      await supabase.auth.signOut();

      setError(
        `This is the ${role} login page. Your account is registered as ${profile.role}. Please use the correct login page.`
      );

      setLoading(false);
      return;
    }

    router.replace(config.destination);
    router.refresh();
  }

  return (
    <main className="relative flex min-h-screen items-center justify-center bg-gray-50 px-4 py-10 sm:px-6">
      <ThemeToggle className="absolute right-4 top-4" />
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
        <div className="border-b border-gray-100 px-6 py-8 text-center sm:px-8">
          <Image
            src="/mebp-logo wide.jpeg"
            alt="Model Educational Book Publishers Limited"
            width={300}
            height={66}
            priority
            className="mx-auto h-auto w-full max-w-[15rem] object-contain"
          />

          <h1 className="sr-only">
            Model Educational Book Publishers
          </h1>

          <p className="mt-4 text-sm text-gray-500">
            {config.description}
          </p>
        </div>

        <div className="px-6 py-8 sm:px-8">
          <h2 className="text-xl font-semibold text-gray-900">
            {config.title}
          </h2>

          <p className="mt-1 text-sm text-gray-500">
            Sign in using your authorised MEBP account.
          </p>

          <form onSubmit={handleLogin} className="mt-7 space-y-5">
            <div>
              <label
                htmlFor="email"
                className="mb-2 block text-sm font-medium text-gray-700"
              >
                Email address
              </label>

              <input
                id="email"
                type="email"
                autoComplete="username"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="Enter your email"
                className="w-full rounded-lg border border-gray-300 px-4 py-3 text-sm outline-none transition focus:border-green-600 focus:ring-2 focus:ring-green-100"
              />
            </div>

            <div>
              <label
                htmlFor="password"
                className="mb-2 block text-sm font-medium text-gray-700"
              >
                Password
              </label>

              <div className="relative">
                <input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="Enter your password"
                  className="w-full rounded-lg border border-gray-300 px-4 py-3 pr-20 text-sm outline-none transition focus:border-green-600 focus:ring-2 focus:ring-green-100"
                />

                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-medium text-green-700"
                >
                  {showPassword ? "Hide" : "Show"}
                </button>
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-lg border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-700"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-lg bg-green-700 px-5 py-3 text-sm font-semibold text-white transition hover:bg-green-800 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? "Signing in..." : "Sign in"}
            </button>
          </form>

          <p className="mt-4 text-center text-sm">
            <Link
              href="/auth/forgot-password"
              className="font-medium text-green-700 hover:underline"
            >
              Forgot your password?
            </Link>
          </p>

          <p className="mt-6 text-center text-xs leading-5 text-gray-500">
            Access is restricted to authorised MEBP personnel.
            Contact your administrator if you need assistance.
          </p>
        </div>
      </div>
    </main>
  );
}
