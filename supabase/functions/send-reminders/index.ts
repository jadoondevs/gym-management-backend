import { serve } from "https://deno.land/std@0.177.0/http/server.ts";

serve(async (req) => {
  // ✅ Define reusable CORS headers
  const corsHeaders = {
    "Access-Control-Allow-Origin": "*", // or "http://localhost:57941" for stricter local testing
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    // 👇 Add x-client-info to allow Supabase SDK headers
    "Access-Control-Allow-Headers":
      "Content-Type, Authorization, apikey, x-client-info",
  };

  // ✅ Handle preflight (CORS) request
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  try {
    const { name, phone } = await req.json();
    const message = `Hi ${name}, your gym fee is due. Please clear your payment soon. 💪`;

    console.log("Sending reminder to:", phone);

    // ✅ Main response
    return new Response(JSON.stringify({ success: true, message }), {
      status: 200,
      headers: {
        ...corsHeaders,
        "Content-Type": "application/json",
      },
    });
  } catch (err) {
    console.error("Error:", err);

    // ✅ Error response
    return new Response(
      JSON.stringify({ success: false, error: err.message }),
      { status: 500, headers: corsHeaders }
    );
  }
});
