// functions/fee-checker/index.ts
// Dual auth: Cron OR Admin JWT (via verifyAdminAuth helper)
// Fee overdue updates + Brevo reminders

import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { verifyAdminAuth } from "../utils/adminAuth.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const CRON_SECRET = (Deno.env.get("CRON_SECRET") || "").trim();

const BREVO_API_KEY = Deno.env.get("BREVO_API_KEY")!;
const FROM_EMAIL = Deno.env.get("FROM_EMAIL")!;

// trusted server client
const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  global: { headers: { Authorization: `Bearer ${SERVICE_ROLE_KEY}` } },
});

// ========== EMAIL SENDER ==========
async function sendEmail(to: string, subject: string, text: string) {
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
    htmlContent: text.replace(/\n/g, "<br/>"),
  };

  try {
    const res = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        "api-key": BREVO_API_KEY,
      },
      body: JSON.stringify(payload),
    });

    const body = await res.text();
    let parsed;
    try {
      parsed = JSON.parse(body);
    } catch {
      parsed = body;
    }

    if (!res.ok) return { ok: false, error: parsed };
    return { ok: true, response: parsed };
  } catch (err) {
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
    let authorized = false;
    let triggeredBy: any = null;

    // ---- 1) CRON SECRET CHECK ----
    const headerCron = (req.headers.get("x-cron-secret") || "").trim();
    if (headerCron && headerCron === CRON_SECRET) {
      authorized = true;
      triggeredBy = { method: "cron" };
    }

    // ---- 2) ADMIN JWT CHECK ----
    if (!authorized) {
      const auth = await verifyAdminAuth(req);
      if (!auth.ok) {
        return new Response(JSON.stringify({ error: auth.message }), {
          status: auth.status,
          headers: corsHeaders,
        });
      }
      authorized = true;
      triggeredBy = {
        method: "admin",
        id: auth.user.id,
        email: auth.user.email,
      };
    }

    // ---- AUTH SUCCESS ----

    // ================================
    //       MAIN FEE CHECK LOGIC
    // ================================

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

      // Mark overdue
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

      // Send email
      const subject = `Gym Fee Reminder - ${fee.month} Fee`;
      const text =
        `Hi ${member.name},\n\n` +
        `This is a reminder that your gym fee for ${
          fee.month
        } is currently ${fee.status.toUpperCase()}.\n\n` +
        `Amount Due: ${fee.amount}\n` +
        `Due Date: ${fee.due_date}\n\n` +
        `Please make your payment at the earliest.\n\n` +
        `Stay strong 💪\nYour Gym`;

      const result = await sendEmail(member.email, subject, text);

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
      JSON.stringify({ success: false, error: err.message }),
      { status: 500 }
    );
  }
});
