// functions/upload-member-photo/index.ts
import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { verifyAdminAuth } from "../utils/adminAuth.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const BUCKET = "member-photos";

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY, {
  global: { headers: { "x-client-info": "gym-mgmt/upload-photo/1.0" } },
});

function buildPath(memberId: string, filename: string) {
  const ts = Date.now();
  const safeName = filename.replace(/[^a-zA-Z0-9.\-_]/g, "_");
  return `${memberId}/${ts}_${safeName}`;
}

serve(async (req) => {
  const cors = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
  };

  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: cors });
  }

  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: cors,
    });
  }

  // ---- Admin Protect ----
  const auth = await verifyAdminAuth(req);
  if (!auth.ok) {
    return new Response(JSON.stringify({ message: auth.message }), {
      status: auth.status,
      headers: cors,
    });
  }

  try {
    const form = await req.formData();

    const memberId = form.get("member_id")?.toString();
    const file = form.get("file") as File | null;

    if (!memberId) {
      return new Response(JSON.stringify({ error: "Missing member_id" }), {
        status: 400,
        headers: cors,
      });
    }

    if (!file) {
      return new Response(JSON.stringify({ error: "Missing file" }), {
        status: 400,
        headers: cors,
      });
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    const filename = file.name || `photo_${Date.now()}.jpg`;
    const path = buildPath(memberId, filename);

    const upload = await supabase.storage
      .from(BUCKET)
      .upload(path, bytes, { contentType: file.type });

    if (upload.error) {
      console.error(upload.error);
      return new Response(JSON.stringify({ error: upload.error.message }), {
        status: 500,
        headers: cors,
      });
    }

    const { data: urlData } = supabase.storage.from(BUCKET).getPublicUrl(path);

    // Update DB
    const { data: member, error: updateErr } = await supabase
      .from("members")
      .update({ photo_url: urlData.publicUrl })
      .eq("id", memberId)
      .select()
      .maybeSingle();

    if (updateErr) {
      console.error(updateErr);
      await supabase.storage.from(BUCKET).remove([path]);
      return new Response(JSON.stringify({ error: updateErr.message }), {
        status: 500,
        headers: cors,
      });
    }

    return new Response(
      JSON.stringify({ ok: true, url: urlData.publicUrl, member }),
      { status: 200, headers: cors }
    );
  } catch (err: any) {
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: cors,
    });
  }
});
