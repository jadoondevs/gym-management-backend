import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

serve(async (req) => {
  const corsHeaders = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
    "Access-Control-Allow-Headers":
      "Content-Type, Authorization, apikey, x-client-info",
  };

  // Handle preflight requests
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseKey, {
      global: { headers: { Authorization: `Bearer ${supabaseKey}` } },
    });

    // ----------------------
    // GET: Fetch all members
    // ----------------------
    if (req.method === "GET") {
      const { data, error } = await supabase.from("members").select("*");
      if (error) throw error;

      return new Response(JSON.stringify({ success: true, data }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // ----------------------
    // POST: Add member + photo upload
    // ----------------------
    if (req.method === "POST") {
      const contentType = req.headers.get("content-type") || "";
      if (!contentType.includes("multipart/form-data")) {
        return new Response(
          JSON.stringify({
            error: "Content-Type must be multipart/form-data",
          }),
          { status: 400, headers: corsHeaders }
        );
      }

      const formData = await req.formData();

      const name = formData.get("name")?.toString();
      const email = formData.get("email")?.toString();
      const phone = formData.get("phone")?.toString();
      const membership_plan = formData.get("membership_plan")?.toString();
      const gender = formData.get("gender")?.toString();
      const fee_due_date = formData.get("fee_due_date")?.toString();
      const status = formData.get("status")?.toString() || "unpaid";
      const photo = formData.get("photo") as File | null;

      if (!name || !email || !phone || !membership_plan) {
        return new Response(
          JSON.stringify({ error: "Missing required fields" }),
          { status: 400, headers: corsHeaders }
        );
      }

      // ----------------------
      // Upload photo to bucket
      // ----------------------
      let photo_url = "";
      if (photo) {
        const fileExt = photo.name.split(".").pop();
        const fileName = `${Date.now()}_${Math.random()
          .toString(36)
          .substring(2)}.${fileExt}`;
        const arrayBuffer = await photo.arrayBuffer();
        const bytes = new Uint8Array(arrayBuffer);

        const { data: uploaded, error: uploadError } = await supabase.storage
          .from("member-photos")
          .upload(fileName, bytes, {
            contentType: photo.type,
            cacheControl: "3600",
            upsert: false,
          });

        console.log("UPLOAD RESULT:", uploaded, uploadError);

        if (uploadError) throw uploadError;

        const { data: publicData } = supabase.storage
          .from("member-photos")
          .getPublicUrl(fileName);

        console.log("PUBLIC URL RESULT:", publicData);

        photo_url = publicData?.publicUrl || "";
      }

      // ----------------------
      // Prevent duplicates
      // ----------------------
      const { data: existing, error: checkError } = await supabase
        .from("members")
        .select("*")
        .or(`email.eq.${email},phone.eq.${phone}`);

      if (checkError) throw checkError;
      if (existing && existing.length > 0) {
        return new Response(
          JSON.stringify({ error: "Member already exists." }),
          {
            status: 409,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          }
        );
      }

      // ----------------------
      // Insert new record
      // ----------------------
      const { data, error } = await supabase
        .from("members")
        .insert([
          {
            name,
            email,
            phone,
            membership_plan,
            gender,
            fee_due_date,
            status,
            join_date: new Date(),
            photo_url,
          },
        ])
        .select();

      if (error) throw error;

      // ✅ Add fee record automatically for this new member
      const memberId = data[0].id;
      const currentMonth = new Date().toLocaleString("default", {
        month: "long",
      });

      const { error: feeError } = await supabase.from("fees").insert([
        {
          member_id: memberId,
          amount: 0, // or initial fee amount logic
          month: currentMonth,
          status: "unpaid",
          payment_date: null,
        },
      ]);

      if (feeError) throw feeError;

      return new Response(
        JSON.stringify({ success: true, message: "Member added!", data }),
        {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    // ----------------------
    // PUT: Update a member
    // ----------------------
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
        JSON.stringify({ success: true, message: "Member updated", data }),
        {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    // ----------------------
    // DELETE: Remove a member
    // ----------------------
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
        JSON.stringify({ success: true, message: "Member deleted", data }),
        {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    //for unsupported methds

    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: corsHeaders,
    });
  } catch (err) {
    console.error("Error:", err);
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
