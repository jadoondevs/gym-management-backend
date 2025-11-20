import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

// ---------- DATE HELPERS ----------

// Return YYYY-MM-DD for the 10th of (year, monthIndex)
function formatTenth(year: number, monthIndex: number) {
  const d = new Date(Date.UTC(year, monthIndex, 10));
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

serve(async () => {
  try {
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );

    // -------- Step 1: Fetch ACTIVE members only --------
    const { data: members, error: memberError } = await supabase
      .from("members")
      .select("id, name, email, membership_plan, status")
      .eq("status", "active");

    if (memberError) throw memberError;

    if (!members || members.length === 0) {
      return new Response(
        JSON.stringify({
          success: true,
          message: "No active members found.",
          created: 0,
        }),
        { status: 200 }
      );
    }

    // -------- Step 2: Determine the current month --------
    const now = new Date();
    const monthName = now.toLocaleString("default", { month: "long" });
    const dueDate = formatTenth(now.getFullYear(), now.getMonth());

    // -------- Step 3: Fee amount based on membership plan --------
    const feeMap: Record<string, number> = {
      silver: 2000,
      gold: 3500,
      platinum: 5000,
      vip: 8000,
    };

    let created = 0;

    // -------- Step 4: Loop through members --------
    for (const member of members) {
      const feeAmount = feeMap[member.membership_plan.toLowerCase()] ?? 0;

      // Check if fee already exists for this member & month
      const { data: existingFee, error: checkError } = await supabase
        .from("fees")
        .select("id")
        .eq("member_id", member.id)
        // .eq("member_phone", member.phone)
        // .eq("member_email", member.email)
        .eq("month", monthName);

      if (checkError) throw checkError;

      if (existingFee && existingFee.length > 0) {
        // Skip if fee already exists
        continue;
      }

      // -------- Step 5: Insert new monthly fee --------
      const { error: insertError } = await supabase.from("fees").insert([
        {
          member_id: member.id,
          amount: feeAmount,
          member_phone: member.phone,
          member_email: member.email,
          member_name: member.name,
          month: monthName,
          status: "unpaid",
          payment_date: null,
          due_date: dueDate,
        },
      ]);

      if (!insertError) created++;
    }

    // -------- Step 6: Return response --------
    return new Response(
      JSON.stringify({
        success: true,
        message: `Monthly fee generation complete for ${monthName}.`,
        created,
      }),
      { status: 200 }
    );
  } catch (err) {
    console.error("Monthly Fee Generator Error:", err);
    return new Response(
      JSON.stringify({ success: false, error: err.message }),
      { status: 500 }
    );
  }
});
