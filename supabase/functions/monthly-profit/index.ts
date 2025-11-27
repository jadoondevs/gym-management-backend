// functions/monthly-profit/index.ts
// Read-only API for public.monthly_profit view
// Follows the style of functions/expenses/index.ts (admin-auth, CORS, helpers)

import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { verifyAdminAuth } from "../utils/adminAuth.ts";

function normalizeMonthInput(input: string | null): string | null {
  if (!input) return null;
  const s = input.trim();

  if (/^\d{4}-\d{2}$/.test(s)) return s;

  if (/^\d{2}-\d{4}$/.test(s)) {
    const [mm, yyyy] = s.split("-");
    return `${yyyy}-${mm}`;
  }

  const parsed = Date.parse(`${s}-01`);
  if (!isNaN(parsed)) {
    const d = new Date(parsed);
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(
      2,
      "0"
    )}`;
  }

  return null;
}

// produce start and next date strings in YYYY-MM-DD for range comparisons
function monthRangeFromYYYYMM(yyyymm: string) {
  const [y, m] = yyyymm.split("-").map(Number);
  const start = new Date(Date.UTC(y, m - 1, 1));
  const next = new Date(Date.UTC(y, m, 1));

  const fmt = (d: Date) =>
    `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(
      2,
      "0"
    )}-${String(d.getUTCDate()).padStart(2, "0")}`;

  return { start: fmt(start), next: fmt(next) };
}

// Convert view's month value to ISO string (defensive)
function normalizeMonthValue(val: any): string | null {
  if (val === null || val === undefined) return null;
  try {
    const d = new Date(val);
    if (!isNaN(d.getTime())) return d.toISOString();
  } catch {
    // fallthrough
  }
  return String(val);
}

serve(async (req: Request) => {
  const corsHeaders = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers":
      "Content-Type, Authorization, apikey, x-client-info",
  };

  if (req.method === "OPTIONS")
    return new Response(null, { status: 204, headers: corsHeaders });

  try {
    // ---------- ADMIN AUTH ----------
    const auth = await verifyAdminAuth(req);

    if (!auth.ok) {
      return new Response(JSON.stringify({ message: auth.message }), {
        status: auth.status,
        headers: corsHeaders,
      });
    }

    // ---------- SUPABASE CLIENT ----------
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
    const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
      console.error(
        "Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY env vars"
      );
      return new Response(JSON.stringify({ error: "Server misconfigured" }), {
        status: 500,
        headers: corsHeaders,
      });
    }

    const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
      global: { headers: { Authorization: `Bearer ${SERVICE_ROLE_KEY}` } },
    });

    const url = new URL(req.url);
    const method = req.method.toUpperCase();

    if (method !== "GET") {
      return new Response(JSON.stringify({ error: "Method not allowed" }), {
        status: 405,
        headers: corsHeaders,
      });
    }

    // parse query params
    const monthRaw = url.searchParams.get("month"); // YYYY-MM or similar
    const month = normalizeMonthInput(monthRaw);

    const fromRaw = url.searchParams.get("from"); // ISO date or YYYY-MM-DD
    const toRaw = url.searchParams.get("to"); // ISO date or YYYY-MM-DD
    const limitQ = url.searchParams.get("limit");
    const offsetQ = url.searchParams.get("offset");

    const limit = limitQ
      ? Math.min(Math.max(parseInt(limitQ, 10) || 0, 0), 1000)
      : null;
    const offset = offsetQ ? Math.max(parseInt(offsetQ, 10) || 0, 0) : null;

    // If a specific month was requested, query the view for that month range
    if (month) {
      const { start, next } = monthRangeFromYYYYMM(month);

      const { data, error } = await supabase
        .from("monthly_profit")
        .select("month,total_income,total_expense,profit")
        .gte("month", start)
        .lt("month", next)
        .order("month", { ascending: false });

      if (error) throw error;

      const normalized = (data ?? []).map((r: any) => ({
        ...r,
        month: normalizeMonthValue(r.month),
        total_income: r.total_income ?? 0,
        total_expense: r.total_expense ?? 0,
        profit: r.profit ?? 0,
      }));

      // If you expect a single row for the month, unwrap it:
      const single = normalized[0] ?? null;

      return new Response(
        JSON.stringify({
          success: true,
          month,
          result: single,
        }),
        { status: 200, headers: corsHeaders }
      );
    }

    // Otherwise, allow optional from/to filtering or full list
    let query = supabase
      .from("monthly_profit")
      .select("month,total_income,total_expense,profit")
      .order("month", { ascending: false });

    if (fromRaw) {
      query = query.gte("month", fromRaw);
    }
    if (toRaw) {
      query = query.lte("month", toRaw);
    }

    if (limit !== null && offset !== null) {
      const start = offset;
      const end = offset + limit - 1;
      query = query.range(start, end);
    } else if (limit !== null) {
      query = query.limit(limit);
    }

    const res = await query;
    if (res.error) throw res.error;

    const normalizedList = (res.data ?? []).map((r: any) => ({
      ...r,
      month: normalizeMonthValue(r.month),
      total_income: r.total_income ?? 0,
      total_expense: r.total_expense ?? 0,
      profit: r.profit ?? 0,
    }));

    return new Response(
      JSON.stringify({
        success: true,
        data: normalizedList,
        count: Array.isArray(normalizedList) ? normalizedList.length : null,
      }),
      { status: 200, headers: corsHeaders }
    );
  } catch (err: any) {
    console.error("monthly-profit function error:", err);
    return new Response(JSON.stringify({ error: err.message || String(err) }), {
      status: 500,
      headers: corsHeaders,
    });
  }
});
