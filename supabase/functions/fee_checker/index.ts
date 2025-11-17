import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const supabase = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
);

const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY");
const FROM_EMAIL = Deno.env.get("FROM_EMAIL");

// ----------- Email Sender (Resend) -----------
async function sendEmail(to: string, subject: string, text: string) {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ from: FROM_EMAIL, to, subject, text }),
  });

  if (!res.ok) {
    console.error("Email send failed:", await res.text());
  }
}

serve(async () => {
  try {
    const today = new Date().toISOString().split("T")[0];

    // Fetch unpaid and overdue fees with member info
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
      .in("status", ["unpaid", "overdue"]); // check only unpaid & overdue

    if (error) throw error;

    if (!fees || fees.length === 0) {
      return new Response(
        JSON.stringify({
          success: true,
          message: "No pending or overdue fees.",
          updated: 0,
          reminders_sent: 0,
          reminders: [],
        }),
        { status: 200 }
      );
    }

    let updatedCount = 0;
    let remindersSent = 0;
    const reminders: any[] = [];

    for (const fee of fees) {
      const member = fee.members;
      if (!member) continue;

      // --- Step 1: Mark overdue if past due_date ---
      if (fee.status === "unpaid" && fee.due_date < today) {
        const { error: overdueError } = await supabase
          .from("fees")
          .update({ status: "overdue" })
          .eq("id", fee.id);

        if (!overdueError) {
          updatedCount++;
          fee.status = "overdue"; // update local reference
        }
      }

      // --- Step 2: Send daily email reminder ---
      const subject = `Gym Fee Reminder - ${fee.month} Fee`;
      const message =
        `Hi ${member.name},\n\n` +
        `This is a reminder that your gym fee for ${
          fee.month
        } is currently **${fee.status.toUpperCase()}**.\n\n` +
        `Amount Due: ${fee.amount}\n` +
        `Due Date: ${fee.due_date}\n\n` +
        `Please make your payment at the earliest.\n\n` +
        `Stay strong 💪\nYour Gym`;

      await sendEmail(member.email, subject, message);

      reminders.push({
        name: member.name,
        email: member.email,
        status: fee.status,
        message: `Reminder sent for ${fee.status}.`,
      });

      remindersSent++;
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
  } catch (err) {
    console.error("Fee Checker Error:", err);
    return new Response(
      JSON.stringify({ success: false, error: err.message }),
      { status: 500 }
    );
  }
});
