// functions/_utils/adminAuth.ts
// Shared admin authentication helper for ALL Edge Functions

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

export async function verifyAdminAuth(req: Request) {
  const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
  const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;

  if (!SUPABASE_URL || !SERVICE_ROLE_KEY || !ANON_KEY) {
    return {
      ok: false,
      status: 500,
      message: "Missing Supabase environment variables",
    };
  }

  const authHeader = req.headers.get("authorization") || "";
  if (!authHeader.toLowerCase().startsWith("bearer ")) {
    return { ok: false, status: 401, message: "Missing Authorization header" };
  }

  const token = authHeader.split(" ")[1];

  /* ===============================
     CASE 1: SERVER-TO-SERVER AGENT
     =============================== */
  if (token === SERVICE_ROLE_KEY) {
    return {
      ok: true,
      source: "agent",
      role: "service",
    };
  }

  /* ===============================
     CASE 2: HUMAN ADMIN (JWT)
     =============================== */
  const userRes = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${token}`,
      apikey: ANON_KEY,
      Accept: "application/json",
    },
  });

  if (!userRes.ok) {
    return { ok: false, status: 401, message: "Invalid user session" };
  }

  const user = await userRes.json();

  if (!user?.id) {
    return { ok: false, status: 401, message: "Invalid user payload" };
  }

  // Check admin table
  const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

  const { data: adminRows, error } = await supabase
    .from("admins")
    .select("id")
    .eq("auth_uid", user.id)
    .limit(1);

  if (error) {
    console.error("Admin lookup failed:", error);
    return { ok: false, status: 500, message: "Admin check failed" };
  }

  if (!adminRows || adminRows.length === 0) {
    return { ok: false, status: 403, message: "Forbidden: admin only" };
  }

  return {
    ok: true,
    source: "user",
    role: "admin",
    user,
  };
}
