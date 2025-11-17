import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

// ---------- DATE HELPERS ----------

// Returns YYYY-MM-DD for the 10th of (year, monthIndex)
function formatTenth(year: number, monthIndex: number) {
  const d = new Date(Date.UTC(year, monthIndex, 10));
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

serve(async (req) => {
  const corsHeaders = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
    "Access-Control-Allow-Headers":
      "Content-Type, Authorization, apikey, x-client-info",
  };

  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseKey, {
      global: { headers: { Authorization: `Bearer ${supabaseKey}` } },
    });

    // ------------------------------
    // GET MEMBERS
    // ------------------------------
    if (req.method === "GET") {
      const { data, error } = await supabase.from("members").select("*");
      if (error) throw error;

      return new Response(JSON.stringify({ success: true, data }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // ------------------------------
    // POST → ADD MEMBER + INITIAL FEE RECORD
    // ------------------------------
    if (req.method === "POST") {
      const contentType = req.headers.get("content-type") || "";

      if (!contentType.includes("multipart/form-data")) {
        return new Response(
          JSON.stringify({ error: "Content-Type must be multipart/form-data" }),
          { status: 400, headers: corsHeaders }
        );
      }

      const formData = await req.formData();

      const name = formData.get("name")?.toString();
      const email = formData.get("email")?.toString();
      const phone = formData.get("phone")?.toString();
      const membership_plan = formData.get("membership_plan")?.toString();
      const gender = formData.get("gender")?.toString();
      const status = formData.get("status")?.toString() || "active"; // ACTIVE vs INACTIVE
      const photo = formData.get("photo") as File | null;

      if (!name || !email || !phone || !membership_plan) {
        return new Response(
          JSON.stringify({ error: "Missing required fields" }),
          { status: 400, headers: corsHeaders }
        );
      }

      // ---------- PHOTO UPLOAD ----------
      let photo_url = "";

      if (photo) {
        const ext = photo.name.split(".").pop();
        const fileName = `${Date.now()}_${Math.random()
          .toString(36)
          .substring(2)}.${ext}`;

        const buf = new Uint8Array(await photo.arrayBuffer());

        const { error: uploadError } = await supabase.storage
          .from("member-photos")
          .upload(fileName, buf, {
            contentType: photo.type,
            upsert: false,
          });

        if (uploadError) throw uploadError;

        const { data: publicURL } = supabase.storage
          .from("member-photos")
          .getPublicUrl(fileName);

        photo_url = publicURL?.publicUrl || "";
      }

      // ---------- DUPLICATE CHECK ----------
      const { data: existing } = await supabase
        .from("members")
        .select("*")
        .or(`email.eq.${email},phone.eq.${phone}`);

      if (existing && existing.length > 0) {
        return new Response(
          JSON.stringify({ error: "Member already exists." }),
          {
            status: 409,
            headers: corsHeaders,
          }
        );
      }

      // ---------- INSERT MEMBER ----------
      const { data: memberInsert, error: memberError } = await supabase
        .from("members")
        .insert([
          {
            name,
            email,
            phone,
            membership_plan,
            gender,
            join_date: new Date(),
            status, // ACTIVE / INACTIVE
            photo_url,
          },
        ])
        .select();

      if (memberError) throw memberError;

      const memberId = memberInsert[0].id;

      // ---------------- DYNAMIC FEE MAP ----------------
      const feeMap: Record<string, number> = {
        silver: 2000,
        gold: 3500,
        platinum: 5000,
        vip: 8000,
      };

      const feeAmount = feeMap[membership_plan.toLowerCase()] ?? 0;

      // Month Name
      const monthName = new Date().toLocaleString("default", { month: "long" });

      // Due date = 10th
      const now = new Date();
      const dueDate = formatTenth(now.getFullYear(), now.getMonth());

      // ---------- INSERT INITIAL FEE RECORD ----------
      const { error: feeError } = await supabase.from("fees").insert([
        {
          member_id: memberId,
          amount: feeAmount, // FEE AMOUNT ONLY STORED HERE
          month: monthName,
          status: "unpaid", // UNPAID / PAID / OVERDUE
          payment_date: null,
          due_date: dueDate,
        },
      ]);

      if (feeError) throw feeError;

      return new Response(
        JSON.stringify({
          success: true,
          message: "Member added successfully!",
          member: memberInsert,
        }),
        { status: 200, headers: corsHeaders }
      );
    }

    // ------------------------------
    // PUT → UPDATE MEMBER
    // ------------------------------
    if (req.method === "PUT") {
      const body = await req.json();
      const { id, ...updates } = body;

      if (!id)
        return new Response(JSON.stringify({ error: "Member ID required" }), {
          status: 400,
          headers: corsHeaders,
        });

      const { data, error } = await supabase
        .from("members")
        .update(updates)
        .eq("id", id)
        .select();

      if (error) throw error;

      return new Response(
        JSON.stringify({
          success: true,
          message: "Member updated",
          data,
        }),
        {
          status: 200,
          headers: corsHeaders,
        }
      );
    }

    // ------------------------------
    // DELETE MEMBER
    // ------------------------------
    if (req.method === "DELETE") {
      const body = await req.json();
      const { id } = body;

      if (!id)
        return new Response(JSON.stringify({ error: "Member ID required" }), {
          status: 400,
          headers: corsHeaders,
        });

      const { data, error } = await supabase
        .from("members")
        .delete()
        .eq("id", id)
        .select();

      if (error) throw error;

      return new Response(
        JSON.stringify({
          success: true,
          message: "Member deleted",
          data,
        }),
        {
          status: 200,
          headers: corsHeaders,
        }
      );
    }

    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: corsHeaders,
    });
  } catch (err) {
    console.error("Error:", err);
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: corsHeaders,
    });
  }
});
