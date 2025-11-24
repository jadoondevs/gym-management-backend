// functions/expenses/index.ts
// Deno Edge Function for expenses with monthly grouping + details and month filter.
// Uses SERVICE_ROLE_KEY (trusted server).
// Env required: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY

import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

// internal asset path (your uploaded screenshot)
const ASSET_URL = "sandbox:/mnt/data/d340ae72-3a37-47b3-b10c-893fe0812def.png";

function normalizeMonthInput(input: string | null): string | null {
  if (!input) return null;
  const s = input.trim();
  // Accept YYYY-MM
  if (/^\d{4}-\d{2}$/.test(s)) return s;
  // Accept MM-YYYY -> convert to YYYY-MM
  if (/^\d{2}-\d{4}$/.test(s)) {
    const [mm, yyyy] = s.split("-");
    return `${yyyy}-${mm}`;
  }
  // Try parsing "MonthName YYYY" (e.g., November 2025)
  const parsed = Date.parse(`${s}-01`);
  if (!isNaN(parsed)) {
    const d = new Date(parsed);
    const y = d.getUTCFullYear();
    const m = String(d.getUTCMonth() + 1).padStart(2, "0");
    return `${y}-${m}`;
  }
  return null;
}

function monthRangeFromYYYYMM(yyyymm: string) {
  const [y, m] = yyyymm.split("-").map((v) => parseInt(v, 10));
  const start = new Date(Date.UTC(y, m - 1, 1));
  const next = new Date(Date.UTC(y, m - 1 + 1, 1));
  // Format as YYYY-MM-DD for PostgREST comparisons
  const fmt = (d: Date) =>
    `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(
      2,
      "0"
    )}-${String(d.getUTCDate()).padStart(2, "0")}`;
  return { start: fmt(start), next: fmt(next) };
}

function groupExpensesWithDetails(expenses: Array<any>) {
  const map = new Map<string, { total: number; expenses: any[] }>();
  for (const e of expenses) {
    const amt =
      typeof e.amount === "string" ? parseFloat(e.amount) : e.amount ?? 0;
    const dt = e.date ? new Date(e.date) : new Date();
    const month = `${dt.getUTCFullYear()}-${String(
      dt.getUTCMonth() + 1
    ).padStart(2, "0")}`;
    if (!map.has(month)) map.set(month, { total: 0, expenses: [] });
    const entry = map.get(month)!;
    entry.total += isNaN(amt) ? 0 : amt;
    entry.expenses.push({
      id: e.id,
      title: e.title,
      description: e.description,
      amount: typeof e.amount === "string" ? parseFloat(e.amount) : e.amount,
      date: e.date,
    });
  }
  const arr = Array.from(map.entries()).map(([month, val]) => ({
    month,
    total: Number(val.total.toFixed(2)),
    expenses: val.expenses,
  }));
  arr.sort((a, b) => a.month.localeCompare(b.month));
  return arr;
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

    const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
      global: { headers: { Authorization: `Bearer ${SERVICE_ROLE_KEY}` } },
    });

    const url = new URL(req.url);
    const method = req.method.toUpperCase();

    // GET - grouped monthly with optional month filter
    if (method === "GET") {
      const group = url.searchParams.get("group");
      const monthParamRaw = url.searchParams.get("month"); // expected YYYY-MM or MM-YYYY (or MonthName YYYY)
      const monthNormalized = normalizeMonthInput(monthParamRaw);

      if (group === "monthly") {
        // If month is provided, return only that month's details + total
        if (monthNormalized) {
          const { start, next } = monthRangeFromYYYYMM(monthNormalized);
          // Query expenses where date >= start AND date < next
          const { data, error } = await supabase
            .from("expenses")
            .select("id,title,description,amount,date")
            .gte("date", start)
            .lt("date", next)
            .order("date", { ascending: true });

          if (error) throw error;
          const expenses = Array.isArray(data) ? data : [];

          // compute total
          const total = expenses.reduce((s: number, e: any) => {
            const amt =
              typeof e.amount === "string"
                ? parseFloat(e.amount)
                : e.amount ?? 0;
            return s + (isNaN(amt) ? 0 : amt);
          }, 0);

          return new Response(
            JSON.stringify({
              success: true,
              month: monthNormalized,
              total: Number(total.toFixed(2)),
              expenses,
              asset: ASSET_URL,
            }),
            {
              status: 200,
              headers: { ...corsHeaders, "Content-Type": "application/json" },
            }
          );
        }

        // No month provided → return grouped months with details
        const { data, error } = await supabase
          .from("expenses")
          .select("id,title,description,amount,date")
          .order("date", { ascending: true });

        if (error) throw error;
        const expenses = Array.isArray(data) ? data : [];
        const grouped = groupExpensesWithDetails(expenses);

        return new Response(
          JSON.stringify({ success: true, grouped, asset: ASSET_URL }),
          {
            status: 200,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          }
        );
      }

      // fallback: return all expenses w/ optional limit/order
      const limit = url.searchParams.get("limit");
      const order = url.searchParams.get("order");
      let query = supabase.from("expenses").select("*");
      if (order) {
        const parts = order.split(".");
        query = (query as any).order(parts[0], {
          ascending: parts[1] !== "desc",
        });
      }
      if (limit) query = (query as any).limit(parseInt(limit, 10));
      const res = await query;
      if ((res as any).error) throw (res as any).error;
      return new Response(
        JSON.stringify({ success: true, data: (res as any).data }),
        {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    // POST: add expense
    if (method === "POST") {
      const payload = await req.json().catch(() => null);
      if (!payload || !payload.title) {
        return new Response(
          JSON.stringify({ error: "Missing payload or required field: title" }),
          {
            status: 400,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          }
        );
      }
      const toInsert = {
        title: String(payload.title),
        description: payload.description ?? null,
        amount: payload.amount ?? null,
        date: payload.date ?? null,
      };
      const { data, error } = await supabase
        .from("expenses")
        .insert([toInsert])
        .select();
      if (error) throw error;
      return new Response(JSON.stringify({ success: true, expense: data }), {
        status: 201,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // PUT: update expense
    if (method === "PUT") {
      const payload = await req.json().catch(() => null);
      const id = payload?.id;
      if (!id)
        return new Response(JSON.stringify({ error: "Missing expense id" }), {
          status: 400,
          headers: corsHeaders,
        });
      const updates: any = {};
      if (payload.title !== undefined) updates.title = payload.title;
      if (payload.description !== undefined)
        updates.description = payload.description;
      if (payload.amount !== undefined) updates.amount = payload.amount;
      if (payload.date !== undefined) updates.date = payload.date;
      const { data, error } = await supabase
        .from("expenses")
        .update(updates)
        .eq("id", id)
        .select();
      if (error) throw error;
      return new Response(JSON.stringify({ success: true, updated: data }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // DELETE: delete expense
    if (method === "DELETE") {
      const payload = await req.json().catch(() => null);
      const id = payload?.id;
      if (!id)
        return new Response(JSON.stringify({ error: "Missing expense id" }), {
          status: 400,
          headers: corsHeaders,
        });
      const { data, error } = await supabase
        .from("expenses")
        .delete()
        .eq("id", id)
        .select();
      if (error) throw error;
      return new Response(JSON.stringify({ success: true, deleted: data }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: corsHeaders,
    });
  } catch (err: any) {
    console.error("expenses function error:", err);
    return new Response(
      JSON.stringify({ error: err?.message || String(err) }),
      {
        status: 500,
        headers: {
          "Content-Type": "application/json",
          "Access-Control-Allow-Origin": "*",
        },
      }
    );
  }
});
