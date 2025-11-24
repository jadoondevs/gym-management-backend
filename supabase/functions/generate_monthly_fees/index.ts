// functions/monthly-fee/index.ts
// Monthly fee generator with dual auth:
//  - Cron: must provide header `x-cron-secret: <CRON_SECRET>`
//  - Admin: must provide Authorization: Bearer <ADMIN_ACCESS_TOKEN>
// The function validates admin tokens server-side using SERVICE_ROLE_KEY and checks public.admins table.
//
// Env required:
// SUPABASE_URL
// SUPABASE_SERVICE_ROLE_KEY
// CRON_SECRET
//
// Usage:
// - Cron call (no JWT): set header `x-cron-secret: <CRON_SECRET>`
// - Manual admin trigger: set header `Authorization: Bearer <ACCESS_TOKEN>`
//
// Local asset (uploaded): sandbox:/mnt/data/d340ae72-3a37-47b3-b10c-893fe0812def.png

import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const ASSET_URL = "sandbox:/mnt/data/d340ae72-3a37-47b3-b10c-893fe0812def.png";

function formatTenth(year: number, monthIndex: number) {
  const d = new Date(Date.UTC(year, monthIndex, 10));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(
    2,
    "0"
  )}-${String(d.getUTCDate()).padStart(2, "0")}`;
}

// Helper: validate admin JWT by calling auth/v1/user using service role
async function getUserFromToken(
  supabaseUrl: string,
  serviceKey: string,
  bearerToken: string | null
) {
  if (!bearerToken) return null;
  const res = await fetch(`${supabaseUrl}/auth/v1/user`, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${bearerToken}`,
      apikey: serviceKey,
      Accept: "application/json",
    },
  });
  if (!res.ok) return null;
  try {
    return await res.json();
  } catch {
    return null;
  }
}

serve(async (req: Request) => {
  const corsHeaders = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers":
      "Content-Type, Authorization, apikey, x-cron-secret, x-client-info",
  };
  if (req.method === "OPTIONS")
    return new Response(null, { status: 204, headers: corsHeaders });

  try {
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
    const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const CRON_SECRET = Deno.env.get("CRON_SECRET")!;

    if (!SUPABASE_URL || !SERVICE_ROLE_KEY || !CRON_SECRET) {
      return new Response(
        JSON.stringify({ error: "Missing required env variables" }),
        { status: 500, headers: corsHeaders }
      );
    }

    // Create supabase client with service role (trusted server)
    const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
      global: { headers: { Authorization: `Bearer ${SERVICE_ROLE_KEY}` } },
    });

    // ---- AUTH LOGIC (dual) ----
    const incomingCronSecret = (req.headers.get("x-cron-secret") || "").trim();
    let isAuthorized = false;
    let callerInfo: any = null;

    if (incomingCronSecret && incomingCronSecret === CRON_SECRET) {
      // cron invocation allowed
      isAuthorized = true;
    } else {
      // try admin JWT
      const authHeader = req.headers.get("authorization") || "";
      const bearer = authHeader.toLowerCase().startsWith("bearer ")
        ? authHeader.split(" ")[1]
        : null;
      if (!bearer) {
        return new Response(
          JSON.stringify({
            code: 401,
            message: "Missing authorization header or x-cron-secret",
          }),
          { status: 401, headers: corsHeaders }
        );
      }

      // validate token server-side
      const user = await getUserFromToken(
        SUPABASE_URL,
        SERVICE_ROLE_KEY,
        bearer
      );
      if (!user || !user.id) {
        return new Response(
          JSON.stringify({ code: 401, message: "Invalid JWT" }),
          { status: 401, headers: corsHeaders }
        );
      }

      // check admin table
      const { data: adminRows, error: adminErr } = await supabase
        .from("admins")
        .select("id")
        .eq("auth_uid", user.id)
        .limit(1);
      if (adminErr) {
        console.error("admin lookup error:", adminErr);
        return new Response(
          JSON.stringify({ error: "Internal error during admin check" }),
          { status: 500, headers: corsHeaders }
        );
      }
      if (Array.isArray(adminRows) && adminRows.length > 0) {
        isAuthorized = true;
        callerInfo = { userId: user.id, email: user.email };
      } else {
        return new Response(
          JSON.stringify({ code: 403, message: "Forbidden: admin only" }),
          { status: 403, headers: corsHeaders }
        );
      }
    }

    if (!isAuthorized) {
      return new Response(
        JSON.stringify({ code: 401, message: "Unauthorized" }),
        { status: 401, headers: corsHeaders }
      );
    }

    // ---- MAIN JOB: Create monthly fees for active members ----
    const { data: members, error: memberError } = await supabase
      .from("members")
      .select("id, name, email, phone, membership_plan, status")
      .eq("status", "active");

    if (memberError) throw memberError;

    if (!members || members.length === 0) {
      return new Response(
        JSON.stringify({
          success: true,
          message: "No active members found.",
          created: 0,
        }),
        { status: 200, headers: corsHeaders }
      );
    }

    const now = new Date();
    const monthName = now.toLocaleString("default", { month: "long" });
    const dueDate = formatTenth(now.getFullYear(), now.getMonth());

    const feeMap: Record<string, number> = {
      silver: 2000,
      gold: 3500,
      platinum: 5000,
      vip: 8000,
    };

    let created = 0;
    for (const m of members) {
      const plan = (m.membership_plan || "").toString().toLowerCase();
      const feeAmount = feeMap[plan] ?? 0;

      // ensure we don't duplicate for same member/month
      const { data: existing, error: checkErr } = await supabase
        .from("fees")
        .select("id")
        .eq("member_id", m.id)
        .eq("month", monthName)
        .limit(1);

      if (checkErr) throw checkErr;
      if (existing && existing.length > 0) continue;

      const { error: insertErr } = await supabase.from("fees").insert([
        {
          member_id: m.id,
          amount: feeAmount,
          member_name: m.name,
          member_phone: m.phone,
          member_email: m.email,
          month: monthName,
          status: "unpaid",
          payment_date: null,
          due_date: dueDate,
        },
      ]);

      if (!insertErr) created++;
    }

    const result: any = {
      success: true,
      message: `Monthly fee generation complete for ${monthName}`,
      created,
      asset: ASSET_URL,
    };
    if (callerInfo) result.triggered_by = callerInfo;

    return new Response(JSON.stringify(result), {
      status: 200,
      headers: corsHeaders,
    });
  } catch (err: any) {
    console.error("Monthly Fee Generator Error:", err);
    return new Response(
      JSON.stringify({ success: false, error: err?.message || String(err) }),
      { status: 500 }
    );
  }
});
