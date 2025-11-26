// functions/expenses/index.ts
// Secure Expenses API with admin-only access using verifyAdminAuth helper.
// Supports: GET (grouped, filtered), POST, PUT, DELETE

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

function groupExpensesWithDetails(expenses: any[]) {
  const grouped = new Map<string, { total: number; expenses: any[] }>();

  for (const e of expenses) {
    const amt =
      typeof e.amount === "string" ? parseFloat(e.amount) : e.amount ?? 0;
    const d = e.date ? new Date(e.date) : new Date();
    const month = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(
      2,
      "0"
    )}`;

    if (!grouped.has(month)) grouped.set(month, { total: 0, expenses: [] });
    const entry = grouped.get(month)!;

    entry.total += amt;
    entry.expenses.push({
      id: e.id,
      title: e.title,
      description: e.description,
      amount: amt,
      date: e.date,
    });
  }

  return Array.from(grouped.entries())
    .map(([month, val]) => ({
      month,
      total: Number(val.total.toFixed(2)),
      expenses: val.expenses,
    }))
    .sort((a, b) => a.month.localeCompare(b.month));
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

    const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
      global: { headers: { Authorization: `Bearer ${SERVICE_ROLE_KEY}` } },
    });

    const url = new URL(req.url);
    const method = req.method.toUpperCase();

    // ============================================================
    //                         GET
    // ============================================================
    if (method === "GET") {
      const group = url.searchParams.get("group");
      const monthRaw = url.searchParams.get("month");
      const month = normalizeMonthInput(monthRaw);

      // ---- GET /expenses?group=monthly&month=YYYY-MM ----
      if (group === "monthly") {
        if (month) {
          const { start, next } = monthRangeFromYYYYMM(month);

          const { data, error } = await supabase
            .from("expenses")
            .select("id,title,description,amount,date")
            .gte("date", start)
            .lt("date", next)
            .order("date", { ascending: true });

          if (error) throw error;

          const total = (data || []).reduce(
            (sum, e) =>
              sum +
              (typeof e.amount === "string"
                ? parseFloat(e.amount)
                : e.amount ?? 0),
            0
          );

          return new Response(
            JSON.stringify({
              success: true,
              month,
              total: Number(total.toFixed(2)),
              expenses: data,
              asset: ASSET_URL,
            }),
            { status: 200, headers: corsHeaders }
          );
        }

        // ---- GET /expenses?group=monthly ----
        const { data, error } = await supabase
          .from("expenses")
          .select("id,title,description,amount,date")
          .order("date", { ascending: true });

        if (error) throw error;

        return new Response(
          JSON.stringify({
            success: true,
            grouped: groupExpensesWithDetails(data || []),
            asset: ASSET_URL,
          }),
          { status: 200, headers: corsHeaders }
        );
      }

      // ---- fallback: GET all ----
      const limit = url.searchParams.get("limit");
      const order = url.searchParams.get("order");

      let query = supabase.from("expenses").select("*");

      if (order) {
        const [col, direction] = order.split(".");
        query = query.order(col, { ascending: direction !== "desc" });
      }

      if (limit) {
        query = query.limit(parseInt(limit, 10));
      }

      const res = await query;
      if (res.error) throw res.error;

      return new Response(JSON.stringify({ success: true, data: res.data }), {
        status: 200,
        headers: corsHeaders,
      });
    }

    // ============================================================
    //                         POST
    // ============================================================
    if (method === "POST") {
      const payload = await req.json().catch(() => null);
      if (!payload?.title) {
        return new Response(
          JSON.stringify({ error: "Missing required field: title" }),
          { status: 400, headers: corsHeaders }
        );
      }

      const { data, error } = await supabase
        .from("expenses")
        .insert([
          {
            title: payload.title,
            description: payload.description ?? null,
            amount: payload.amount ?? null,
            date: payload.date ?? null,
          },
        ])
        .select();

      if (error) throw error;

      return new Response(JSON.stringify({ success: true, expense: data }), {
        status: 201,
        headers: corsHeaders,
      });
    }

    // ============================================================
    //                         PUT
    // ============================================================
    if (method === "PUT") {
      const payload = await req.json().catch(() => null);

      if (!payload?.id) {
        return new Response(JSON.stringify({ error: "Missing expense id" }), {
          status: 400,
          headers: corsHeaders,
        });
      }

      const updates: any = {};
      ["title", "description", "amount", "date"].forEach((field) => {
        if (payload[field] !== undefined) updates[field] = payload[field];
      });

      const { data, error } = await supabase
        .from("expenses")
        .update(updates)
        .eq("id", payload.id)
        .select();

      if (error) throw error;

      return new Response(JSON.stringify({ success: true, updated: data }), {
        status: 200,
        headers: corsHeaders,
      });
    }

    // ============================================================
    //                         DELETE
    // ============================================================
    if (method === "DELETE") {
      const payload = await req.json().catch(() => null);

      if (!payload?.id) {
        return new Response(JSON.stringify({ error: "Missing expense id" }), {
          status: 400,
          headers: corsHeaders,
        });
      }

      const { data, error } = await supabase
        .from("expenses")
        .delete()
        .eq("id", payload.id)
        .select();

      if (error) throw error;

      return new Response(JSON.stringify({ success: true, deleted: data }), {
        status: 200,
        headers: corsHeaders,
      });
    }

    // Unsupported method
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: corsHeaders,
    });
  } catch (err: any) {
    console.error("expenses function error:", err);
    return new Response(JSON.stringify({ error: err.message || String(err) }), {
      status: 500,
      headers: corsHeaders,
    });
  }
});
