import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const supabase = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
);

const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY");
const FROM_EMAIL = Deno.env.get("FROM_EMAIL");

// Helper: send email through Resend API
async function sendEmail(to: string, subject: string, text: string) {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: FROM_EMAIL,
      to,
      subject,
      text,
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    console.error("Email send failed:", errText);
  }
}

serve(async () => {
  try {
    // Fetch unpaid & overdue fees with member info
    const { data: fees, error } = await supabase
      .from("fees")
      .select(
        `
        id,
        member_id,
        amount,
        month,
        status,
        reminder_sent,
        fees_member_id_fkey (
          id,
          name,
          email
        )
      `
      )
      .in("status", ["unpaid", "overdue"]);

    if (error) throw error;

    if (!fees || fees.length === 0) {
      return new Response(
        JSON.stringify({
          success: true,
          updated: 0,
          reminders_sent: 0,
          reminders: [],
          message: "No unpaid or overdue members found.",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    let updatedCount = 0;
    let remindersSent = 0;
    const reminders = [];

    for (const fee of fees) {
      const member = fee.fees_member_id_fkey;
      if (!member) continue;

      const subject = "Gym Fee Reminder 💪";
      const message = `Hi ${member.name},\n\nThis is a friendly reminder that your gym fee for ${fee.month} is marked as "${fee.status}". Please make your payment as soon as possible to keep your membership active.\n\nStay strong,\nYour Gym Management Team 💪`;

      // Send actual email
      await sendEmail(member.email, subject, message);

      reminders.push({
        name: member.name,
        email: member.email,
        message: `Reminder email sent for ${fee.status} fee.`,
      });

      // Update reminder_sent for unpaid fees only
      if (fee.status === "unpaid" && !fee.reminder_sent) {
        const { error: updateError } = await supabase
          .from("fees")
          .update({ reminder_sent: true })
          .eq("id", fee.id);

        if (!updateError) updatedCount++;
      }

      remindersSent++;
    }

    return new Response(
      JSON.stringify({
        success: true,
        updated: updatedCount,
        reminders_sent: remindersSent,
        reminders,
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  } catch (err) {
    console.error("Error:", err);
    return new Response(
      JSON.stringify({
        success: false,
        error: err.message,
      }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }
});
