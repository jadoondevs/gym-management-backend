import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const supabase = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
);

const BREVO_HOST = Deno.env.get("BREVO_HOST")!;
const BREVO_PORT = Number(Deno.env.get("BREVO_PORT") || "587");
const BREVO_USER = Deno.env.get("BREVO_USER")!;
const BREVO_PASS = Deno.env.get("BREVO_PASS")!;
const FROM_EMAIL = Deno.env.get("FROM_EMAIL")!;

if (!BREVO_HOST || !BREVO_USER || !BREVO_PASS || !FROM_EMAIL) {
  console.error(
    "Missing one of BREVO_HOST / BREVO_USER / BREVO_PASS / FROM_EMAIL env vars."
  );
}

// ---------- SMTP helper for STARTTLS ----------
// improved sendEmail with dot-stuffing, CRLF, 8bit encoding and better headers
// uses Brevo HTTP API v3 (smtp/email)
// Brevo HTTP API sendEmail replacement
async function sendEmail(to: string, subject: string, text: string) {
  const API_KEY = Deno.env.get("BREVO_API_KEY");
  const FROM_EMAIL = Deno.env.get("FROM_EMAIL"); // e.g. "Gym <shujahat2002@gmail.com>"

  if (!API_KEY || !FROM_EMAIL) {
    console.error("Missing BREVO_API_KEY or FROM_EMAIL");
    return { ok: false, error: "missing_credentials" };
  }

  // parse name & email from FROM_EMAIL if provided as "Name <email>"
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
    htmlContent: text
      .replace(/\r\n/g, "<br/>")
      .replace(/\n/g, "<br/>"),
  };

  try {
    const res = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: {
        "Accept": "application/json",
        "Content-Type": "application/json",
        "api-key": API_KEY,
      },
      body: JSON.stringify(payload),
    });

    const bodyText = await res.text();
    let bodyJson: any = null;
    try { bodyJson = JSON.parse(bodyText); } catch { bodyJson = bodyText; }

    if (!res.ok) {
      console.error("Brevo API error:", res.status, bodyJson);
      return { ok: false, status: res.status, error: bodyJson };
    }

    // success: Brevo returns messageId
    return { ok: true, response: bodyJson };
  } catch (err) {
    console.error("Brevo fetch error:", err);
    return { ok: false, error: String(err) };
  }
}




// ---------- Main Edge Function ----------
serve(async () => {
  try {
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
        }),
        { status: 200 }
      );
    }

    let updatedCount = 0;
    let remindersSent = 0;
    const reminders: any[] = [];

    for (const fee of fees) {
      const member = fee.members;
      if (!member || !member.email) continue;

      // Mark overdue if past due_date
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
        } is currently ${fee.status.toUpperCase()}.\n\n` +
        `Amount Due: ${fee.amount}\n` +
        `Due Date: ${fee.due_date}\n\n` +
        `Please make your payment at the earliest.\n\n` +
        `Stay strong 💪\nYour Gym`;

      // send via SMTP
      const result = await sendEmail(member.email, subject, plainText);
      if (result.ok) {
        remindersSent++;
        reminders.push({
          name: member.name,
          email: member.email,
          status: fee.status,
          message: `Reminder sent.`,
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
      }),
      { status: 200 }
    );
  } catch (err: any) {
    console.error("Fee Checker Error:", err);
    return new Response(
      JSON.stringify({ success: false, error: err?.message || String(err) }),
      { status: 500 }
    );
  }
});
