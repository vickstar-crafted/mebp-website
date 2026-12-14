
"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase-server";

const LOGIN_PATHS = {
  admin: "/admin/login",
  staff: "/staff/login",
  agent: "/agent/login",
  clerk: "/clerk/login",
} as const;

export async function logout() {
  const supabase = await createClient();

  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    redirect("/admin/login?message=signed_out");
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();

  if (profileError) {
    throw new Error("Unable to determine your account type. Please try again.");
  }

  
  const role = profile?.role;

  let loginPath: string = "/admin/login";

  if (role === "admin") {
    loginPath = LOGIN_PATHS.admin;
  } else if (role === "staff") {
    loginPath = LOGIN_PATHS.staff;
  } else if (role === "agent") {
    loginPath = LOGIN_PATHS.agent;
  } else if (role === "clerk") {
    loginPath = LOGIN_PATHS.clerk;
  }


  const { error: signOutError } = await supabase.auth.signOut();

  if (signOutError) {
    throw new Error("Unable to sign out. Please try again.");
  }

  redirect(`${loginPath}?message=signed_out`);
}
