// functions/monthly-fee/index.ts
// Monthly fee generator with dual auth (cron secret OR admin JWT via verifyAdminAuth)
// Env required: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, CRON_SECRET

import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { verifyAdminAuth } from "../utils/adminAuth.ts";

function formatTenth(year: number, monthIndex: number) {
  const d = new Date(Date.UTC(year, monthIndex, 10));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(
    2,
    "0"
  )}-${String(d.getUTCDate()).padStart(2, "0")}`;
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
    const CRON_SECRET = (Deno.env.get("CRON_SECRET") || "").trim();

    if (!SUPABASE_URL || !SERVICE_ROLE_KEY || !CRON_SECRET) {
      return new Response(
        JSON.stringify({ error: "Missing required env variables" }),
        { status: 500, headers: corsHeaders }
      );
    }

    // trusted client for DB ops
    const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
      global: { headers: { Authorization: `Bearer ${SERVICE_ROLE_KEY}` } },
    });

    // ---- AUTH: cron OR admin helper ----
    const incomingCronSecret = (req.headers.get("x-cron-secret") || "").trim();
    let authorized = false;
    let triggeredBy: any = null;

    if (incomingCronSecret && incomingCronSecret === CRON_SECRET) {
      authorized = true;
      triggeredBy = { method: "cron" };
    } else {
      // Try verifyAdminAuth helper
      const authResult = await verifyAdminAuth(req);
      if (!authResult.ok) {
        // relay helper's message/status
        return new Response(JSON.stringify({ error: authResult.message }), {
          status: authResult.status,
          headers: corsHeaders,
        });
      }
      authorized = true;
      triggeredBy = {
        method: "admin",
        id: authResult.user.id,
        email: authResult.user.email,
      };
    }

    if (!authorized) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: corsHeaders,
      });
    }

    // ---- MAIN JOB ----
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
          triggered_by: triggeredBy,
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
      triggered_by: triggeredBy,
    };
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
