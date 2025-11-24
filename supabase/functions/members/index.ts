// functions/members/index.ts
// Deno Edge Function that requires admin Authorization (server-side verified).
// Routes supported: GET, POST (multipart), PUT, DELETE
// Env required: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY

import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

/* Internal asset reference (your uploaded screenshot) */
const ASSET_URL = "sandbox:/mnt/data/d340ae72-3a37-47b3-b10c-893fe0812def.png";

/* helper: format 10th of month as YYYY-MM-DD */
function formatTenth(year: number, monthIndex: number) {
  const d = new Date(Date.UTC(year, monthIndex, 10));
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

serve(async (req: Request) => {
  const corsHeaders = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
    "Access-Control-Allow-Headers":
      "Content-Type, Authorization, apikey, x-client-info",
  };
  if (req.method === "OPTIONS")
    return new Response(null, { status: 204, headers: corsHeaders });

  try {
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
    const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
      return new Response(
        JSON.stringify({
          error: "Missing SUPABASE_URL or SERVICE_ROLE_KEY envs",
        }),
        {
          status: 500,
          headers: corsHeaders,
        }
      );
    }

    // service-role supabase client (trusted)
    const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
      global: { headers: { Authorization: `Bearer ${SERVICE_ROLE_KEY}` } },
    });

    // --------- AUTH HELPERS ---------
    // validate JWT against auth/v1/user using SERVICE_ROLE_KEY
    async function getUserFromToken(bearerToken: string | null) {
      if (!bearerToken) return null;
      const resp = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${bearerToken}`,
          apikey: SERVICE_ROLE_KEY, // IMPORTANT: use service role here
          Accept: "application/json",
        },
      });
      const text = await resp.text();
      try {
        const json = text ? JSON.parse(text) : null;
        // debug: console.log('[getUserFromToken] status=', resp.status, json);
        return resp.ok ? json : null;
      } catch (err) {
        // debug fallback
        // console.log('[getUserFromToken] status=', resp.status, 'body=', text);
        return null;
      }
    }

    // Check if a given auth UID exists in public.admins
    async function isAdmin(authUid: string | null) {
      if (!authUid) return false;
      const { data, error } = await supabase
        .from("admins")
        .select("id")
        .eq("auth_uid", authUid)
        .limit(1);
      if (error) {
        console.error("isAdmin check error:", error);
        return false;
      }
      return Array.isArray(data) && data.length > 0;
    }

    // Extract bearer token from Authorization header
    const authHeader = req.headers.get("authorization") || "";
    const bearer = authHeader.toLowerCase().startsWith("bearer ")
      ? authHeader.split(" ")[1]
      : null;
    if (!bearer) {
      return new Response(
        JSON.stringify({ code: 401, message: "Missing authorization header" }),
        {
          status: 401,
          headers: corsHeaders,
        }
      );
    }

    // Validate token -> get user
    const user = await getUserFromToken(bearer);
    if (!user || !user.id) {
      return new Response(
        JSON.stringify({ code: 401, message: "Invalid JWT" }),
        { status: 401, headers: corsHeaders }
      );
    }

    // Check admin membership
    const adminOk = await isAdmin(String(user.id));
    if (!adminOk) {
      return new Response(
        JSON.stringify({ code: 403, message: "Forbidden: admin only" }),
        {
          status: 403,
          headers: corsHeaders,
        }
      );
    }

    // If we reach here, caller is authenticated and is admin.
    // Proceed with original members logic (with service role client)

    const method = req.method.toUpperCase();

    // ---------------- GET members ----------------
    if (method === "GET") {
      const { data, error } = await supabase
        .from("members")
        .select("*")
        .order("id", { ascending: true });
      if (error) throw error;
      return new Response(
        JSON.stringify({ success: true, data, asset: ASSET_URL }),
        {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    // ---------------- POST add member + initial fee ----------------
    if (method === "POST") {
      const contentType = req.headers.get("content-type") || "";
      if (!contentType.includes("multipart/form-data")) {
        return new Response(
          JSON.stringify({ error: "Content-Type must be multipart/form-data" }),
          {
            status: 400,
            headers: corsHeaders,
          }
        );
      }

      const formData = await req.formData();
      const name = formData.get("name")?.toString();
      const email = formData.get("email")?.toString();
      const phone = formData.get("phone")?.toString();
      const membership_plan = formData.get("membership_plan")?.toString();
      const gender = formData.get("gender")?.toString();
      const status = formData.get("status")?.toString() || "active";
      const photo = formData.get("photo") as File | null;

      if (!name || !email || !phone || !membership_plan) {
        return new Response(
          JSON.stringify({ error: "Missing required fields" }),
          { status: 400, headers: corsHeaders }
        );
      }

      // upload photo if provided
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

      // duplicate check
      const { data: existing } = await supabase
        .from("members")
        .select("*")
        .or(`email.eq.${email},phone.eq.${phone}`);
      if (existing && existing.length > 0) {
        return new Response(
          JSON.stringify({ error: "Member already exists." }),
          { status: 409, headers: corsHeaders }
        );
      }

      // insert member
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
            status,
            photo_url,
          },
        ])
        .select();

      if (memberError) throw memberError;
      const memberId = memberInsert[0].id;

      // fee map and insertion
      const feeMap: Record<string, number> = {
        silver: 2000,
        gold: 3500,
        platinum: 5000,
        vip: 8000,
      };
      const feeAmount = feeMap[membership_plan.toLowerCase()] ?? 0;
      const monthName = new Date().toLocaleString("default", { month: "long" });
      const now = new Date();
      const dueDate = formatTenth(now.getFullYear(), now.getMonth());

      const { error: feeError } = await supabase.from("fees").insert([
        {
          member_id: memberId,
          amount: feeAmount,
          month: monthName,
          status: "unpaid",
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

    // ---------------- PUT update member ----------------
    if (method === "PUT") {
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

    // ---------------- DELETE member ----------------
    if (method === "DELETE") {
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

    // default
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: corsHeaders,
    });
  } catch (err: any) {
    console.error("Error:", err);
    return new Response(
      JSON.stringify({ error: err?.message || String(err) }),
      {
        status: 500,
        headers: {
          "Content-Type": "application/json",
          ...{ "Access-Control-Allow-Origin": "*" },
        },
      }
    );
  }
});
