import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { verifyAdminAuth } from "../utils/adminAuth.ts";

serve(async (req) => {
  const auth = await verifyAdminAuth(req);

  if (!auth.ok) {
    return new Response(JSON.stringify({ message: auth.message }), {
      status: auth.status,
    });
  }

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
  );

  try {
    const { id, status } = await req.json();

    if (!id || !status) {
      return new Response(JSON.stringify({ error: "Missing fields" }), {
        status: 400,
      });
    }

    //check if id exists in db
    const { data: existing, error: checkError } = await supabase
      .from("fees")
      .select("id")
      .eq("id", id)
      .limit(1);

    if (checkError) throw checkError;

    if (!existing || existing.length === 0) {
      return new Response(
        JSON.stringify({ error: "Fee record not found", id }),
        { status: 404 }
      );
    }

    let updates: any = { status };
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
      JSON.stringify({ success: true, message: "Fee updated", data }),
      { status: 200 }
    );
  } catch (err: any) {
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
    });
  }
});
