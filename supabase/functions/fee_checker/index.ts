// functions/fee-checker/index.ts
// Fee checker with dual auth: x-cron-secret OR admin JWT (validated server-side).
// Env required:
// SUPABASE_URL
// SUPABASE_SERVICE_ROLE_KEY
// CRON_SECRET
// BREVO_API_KEY
// FROM_EMAIL
//
// Local uploaded asset path (for docs): sandbox:/mnt/data/d340ae72-3a37-47b3-b10c-893fe0812def.png

import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const ASSET_URL = "sandbox:/mnt/data/d340ae72-3a37-47b3-b10c-893fe0812def.png";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const CRON_SECRET = Deno.env.get("CRON_SECRET")!;

const BREVO_API_KEY = Deno.env.get("BREVO_API_KEY");
const FROM_EMAIL = Deno.env.get("FROM_EMAIL");

if (!SUPABASE_URL || !SERVICE_ROLE_KEY || !CRON_SECRET) {
  console.error(
    "Missing required SUPABASE_URL or SERVICE_ROLE_KEY or CRON_SECRET env vars."
  );
}

// create trusted supabase client
const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  global: { headers: { Authorization: `Bearer ${SERVICE_ROLE_KEY}` } },
});

// helper: validate admin JWT using auth/v1/user endpoint
async function getUserFromToken(bearerToken: string | null) {
  if (!bearerToken) return null;
  const res = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${bearerToken}`,
      apikey: SERVICE_ROLE_KEY,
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

// helper: check admins table
async function isAdmin(authUid: string | null) {
  if (!authUid) return false;
  const { data, error } = await supabase
    .from("admins")
    .select("id")
    .eq("auth_uid", authUid)
    .limit(1);
  if (error) {
    console.error("isAdmin error:", error);
    return false;
  }
  return Array.isArray(data) && data.length > 0;
}

// Brevo HTTP send (re-using your payload approach)
async function sendEmail(to: string, subject: string, text: string) {
  if (!BREVO_API_KEY || !FROM_EMAIL) {
    console.error("Missing BREVO_API_KEY or FROM_EMAIL");
    return { ok: false, error: "missing_credentials" };
  }

  let senderName: string | undefined = undefined;
  let senderEmail = FROM_EMAIL;
  const m = FROM_EMAIL.match(/^(.*)<([^>]+)>$/);
  if (m) {
    senderName = m[1].trim();
    senderEmail = m[2].trim();
  }

  const payload = {
    sender: { name: senderName || undefined, email: senderEmail },
    to: [{ email: to }],
    subject,
    textContent: text,
    htmlContent: text.replace(/\r\n/g, "<br/>").replace(/\n/g, "<br/>"),
  };

  try {
    const res = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        "api-key": BREVO_API_KEY!,
      },
      body: JSON.stringify(payload),
    });
    const textBody = await res.text();
    try {
      const json = JSON.parse(textBody);
      if (!res.ok) return { ok: false, status: res.status, error: json };
      return { ok: true, response: json };
    } catch {
      if (!res.ok) return { ok: false, status: res.status, error: textBody };
      return { ok: true, response: textBody };
    }
  } catch (err) {
    console.error("Brevo fetch error:", err);
    return { ok: false, error: String(err) };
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
    // ---- dual auth: cron secret OR admin JWT ----
    const incomingCronSecret = (req.headers.get("x-cron-secret") || "").trim();
    let authorized = false;
    let triggeredBy: any = null;

    if (incomingCronSecret && incomingCronSecret === CRON_SECRET) {
      authorized = true;
      triggeredBy = { method: "cron", detail: "x-cron-secret" };
    } else {
      // check Authorization bearer token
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
      const user = await getUserFromToken(bearer);
      if (!user || !user.id) {
        return new Response(
          JSON.stringify({ code: 401, message: "Invalid JWT" }),
          { status: 401, headers: corsHeaders }
        );
      }
      const adminOk = await isAdmin(String(user.id));
      if (!adminOk) {
        return new Response(
          JSON.stringify({ code: 403, message: "Forbidden: admin only" }),
          { status: 403, headers: corsHeaders }
        );
      }
      authorized = true;
      triggeredBy = { method: "admin", id: user.id, email: user.email };
    }

    if (!authorized)
      return new Response(
        JSON.stringify({ code: 401, message: "Unauthorized" }),
        { status: 401, headers: corsHeaders }
      );

    // ---- main fee-check logic (unchanged) ----
    const today = new Date().toISOString().split("T")[0];

    const { data: fees, error } = await supabase
      .from("fees")
      .select(
        `
        id,
        member_id,
        amount,
        month,
        status,
        payment_date,
        due_date,
        members (
          id,
          name,
          email,
          status
        )
      `
      )
      .in("status", ["unpaid", "overdue"]);

    if (error) throw error;
    if (!fees || fees.length === 0) {
      return new Response(
        JSON.stringify({
          success: true,
          message: "No pending or overdue fees.",
          updated: 0,
          reminders_sent: 0,
          triggered_by: triggeredBy,
          asset: ASSET_URL,
        }),
        { status: 200, headers: corsHeaders }
      );
    }

    let updatedCount = 0;
    let remindersSent = 0;
    const reminders: any[] = [];

    for (const fee of fees) {
      const member = fee.members;
      if (!member || !member.email) continue;

      // Mark overdue if past due_date (string compare safe with YYYY-MM-DD)
      if (fee.status === "unpaid" && fee.due_date < today) {
        const { error: overdueError } = await supabase
          .from("fees")
          .update({ status: "overdue" })
          .eq("id", fee.id);

        if (!overdueError) {
          updatedCount++;
          fee.status = "overdue";
        }
      }

      const subject = `Gym Fee Reminder - ${fee.month} Fee`;
      const plainText =
        `Hi ${member.name},\n\n` +
        `This is a reminder that your gym fee for ${
          fee.month
        } is currently ${String(fee.status).toUpperCase()}.\n\n` +
        `Amount Due: ${fee.amount}\n` +
        `Due Date: ${fee.due_date}\n\n` +
        `Please make your payment at the earliest.\n\n` +
        `Stay strong 💪\nYour Gym`;

      const result = await sendEmail(member.email, subject, plainText);
      if (result.ok) {
        remindersSent++;
        reminders.push({
          name: member.name,
          email: member.email,
          status: fee.status,
          message: "Reminder sent.",
        });
      } else {
        reminders.push({
          name: member.name,
          email: member.email,
          status: fee.status,
          message: `Send failed: ${result.error}`,
        });
      }
    }

    return new Response(
      JSON.stringify({
        success: true,
        updated: updatedCount,
        reminders_sent: remindersSent,
        reminders,
        triggered_by: triggeredBy,
        asset: ASSET_URL,
      }),
      { status: 200, headers: corsHeaders }
    );
  } catch (err: any) {
    console.error("Fee Checker Error:", err);
    return new Response(
      JSON.stringify({ success: false, error: err?.message || String(err) }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }
});
