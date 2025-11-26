// functions/_utils/adminAuth.ts
// Shared admin authentication helper for ALL Edge Functions

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

/**
 * Validate admin authorization:
 * - Checks Authorization Bearer token
 * - Validates JWT using auth/v1/user
 * - Confirms user is in public.admins table
 *
 * Returns:
 *   { ok: true, user } on success
 *   { ok: false, status, message } on failure
 */
export async function verifyAdminAuth(req: Request) {
  const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
  const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

  if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
    return {
      ok: false,
      status: 500,
      message: "Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY",
    };
  }

  const authHeader = req.headers.get("authorization") || "";
  const bearer = authHeader.toLowerCase().startsWith("bearer ")
    ? authHeader.split(" ")[1]
    : null;

  if (!bearer) {
    return { ok: false, status: 401, message: "Missing authorization header" };
  }

  // Validate JWT → get user
  const userRes = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${bearer}`,
      apikey: SERVICE_ROLE_KEY,
      Accept: "application/json",
    },
  });

  if (!userRes.ok) {
    return { ok: false, status: 401, message: "Invalid JWT" };
  }

  let user;
  try {
    user = await userRes.json();
  } catch {
    return { ok: false, status: 401, message: "Invalid token parse" };
  }

  if (!user || !user.id) {
    return { ok: false, status: 401, message: "Token missing user id" };
  }

  // Now confirm user is admin by checking public.admins table
  const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
    global: { headers: { Authorization: `Bearer ${SERVICE_ROLE_KEY}` } },
  });

  const { data: adminRows, error } = await supabase
    .from("admins")
    .select("id")
    .eq("auth_uid", user.id)
    .limit(1);

  if (error) {
    console.error("Admin check error:", error);
    return { ok: false, status: 500, message: "Admin validation failed" };
  }

  if (!adminRows || adminRows.length === 0) {
    return { ok: false, status: 403, message: "Forbidden: admin only" };
  }

  // SUCCESS
  return { ok: true, user };
}
