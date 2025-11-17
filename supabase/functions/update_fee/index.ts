import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

serve(async (req) => {
  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
  );

  try {
    const body = await req.json();
    const { id, status } = body;

    if (!id || !status)
      return new Response(JSON.stringify({ error: "Missing fields" }), {
        status: 400,
      });

    let updates: any = { status };

    // AUTO-SET PAYMENT DATE
    if (status === "paid") {
      updates.payment_date = new Date().toISOString().split("T")[0];
    }

    const { data, error } = await supabase
      .from("fees")
      .update(updates)
      .eq("id", id)
      .select();

    if (error) throw error;

    return new Response(
      JSON.stringify({
        success: true,
        message: "Fee updated",
        data,
      }),
      { status: 200 }
    );
  } catch (err) {
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
    });
  }
});
