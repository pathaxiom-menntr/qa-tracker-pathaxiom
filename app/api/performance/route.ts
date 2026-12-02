import { NextResponse } from "next/server";
import { queryDb, execDb } from "@/lib/db";
import { getCaller } from "@/lib/auth-check";
import { PerfEndpoint } from "@/lib/types";

const FALLBACK_FAST: PerfEndpoint[] = [
  { ep: "/assessments/{id}/submit-preview", avg: 76, p95: 96, p99: 134, err: 0, max: 210, category: "fast" },
  { ep: "/assessments/{id}/runtime", avg: 79, p95: 103, p99: 142, err: 0, max: 240, category: "fast" },
  { ep: "/assessments/{id}/start", avg: 86, p95: 113, p99: 165, err: 0, max: 280, category: "fast" },
  { ep: "/student/assignments", avg: 88, p95: 125, p99: 184, err: 10.5, max: 310, category: "fast" },
  { ep: "/assessments/{id}/submit", avg: 93, p95: 118, p99: 151, err: 0, max: 290, category: "fast" },
  { ep: "/auth/me/context", avg: 100, p95: 145, p99: 185, err: 10.5, max: 350, category: "fast" },
  { ep: "/assessments/{id}/consent", avg: 101, p95: 176, p99: 305, err: 0, max: 420, category: "fast" },
];

const FALLBACK_SLOW: PerfEndpoint[] = [
  { ep: "/answers/coding/run", avg: 646, p95: 604, p99: 804, err: 0, max: 15935, category: "slow" },
  { ep: "/answers/coding/save", avg: 701, p95: 652, p99: 10090, err: 0, max: 16040, category: "slow" },
];

export async function GET(req: Request) {
  try {
    const caller = await getCaller(req);
    if (!caller) {
      return NextResponse.json({ error: "Unauthorized. Please log in." }, { status: 401 });
    }
    await execDb(`
      CREATE TABLE IF NOT EXISTS perf_endpoints (
        id SERIAL PRIMARY KEY,
        endpoint TEXT UNIQUE NOT NULL,
        avg_ms NUMERIC NOT NULL,
        p95_ms NUMERIC,
        p99_ms NUMERIC,
        err_pct NUMERIC DEFAULT 0,
        max_ms NUMERIC,
        category TEXT NOT NULL DEFAULT 'fast',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `).catch(() => {});

    const rows = await queryDb<any>(
      `SELECT id, endpoint as ep, 
              COALESCE(avg_ms, 0)::float as avg, 
              COALESCE(p95_ms, 0)::float as p95, 
              COALESCE(p99_ms, 0)::float as p99, 
              COALESCE(err_pct, 0)::float as err, 
              COALESCE(max_ms, 0)::float as max, 
              category 
       FROM perf_endpoints 
       ORDER BY id ASC`
    );

    if (rows && rows.length > 0) {
      const fast = rows.filter((r) => r.category === "fast");
      const slow = rows.filter((r) => r.category === "slow");
      return NextResponse.json({ ok: true, fast, slow });
    }

    // Auto-seed if empty
    for (const item of [...FALLBACK_FAST, ...FALLBACK_SLOW]) {
      await queryDb(
        `INSERT INTO perf_endpoints (endpoint, avg_ms, p95_ms, p99_ms, err_pct, max_ms, category)
         VALUES ('${item.ep.replace(/'/g, "''")}', ${item.avg}, ${item.p95}, ${item.p99}, ${item.err}, ${item.max}, '${item.category}')
         ON CONFLICT (endpoint) DO NOTHING`
      ).catch(() => {});
    }

    const seeded = await queryDb<any>(
      `SELECT id, endpoint as ep, 
              COALESCE(avg_ms, 0)::float as avg, 
              COALESCE(p95_ms, 0)::float as p95, 
              COALESCE(p99_ms, 0)::float as p99, 
              COALESCE(err_pct, 0)::float as err, 
              COALESCE(max_ms, 0)::float as max, 
              category 
       FROM perf_endpoints 
       ORDER BY id ASC`
    ).catch(() => [...FALLBACK_FAST, ...FALLBACK_SLOW]);

    const fast = seeded.filter((r) => r.category === "fast");
    const slow = seeded.filter((r) => r.category === "slow");
    return NextResponse.json({ ok: true, fast, slow });
  } catch (error: any) {
    console.error("GET /api/performance error:", error.message || error);
    return NextResponse.json({ ok: true, fast: FALLBACK_FAST, slow: FALLBACK_SLOW });
  }
}

export async function POST(req: Request) {
  try {
    const caller = await getCaller(req);
    if (!caller) {
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }
    const body = await req.json();
    const { ep, avg = 0, p95 = 0, p99 = 0, err = 0, max = 0, category = "fast" } = body || {};

    if (!ep || !ep.trim()) {
      return NextResponse.json({ error: "Endpoint name is required" }, { status: 400 });
    }

    const inserted = await queryDb<any>(
      `INSERT INTO perf_endpoints (endpoint, avg_ms, p95_ms, p99_ms, err_pct, max_ms, category)
       VALUES ('${ep.trim().replace(/'/g, "''")}', ${Number(avg) || 0}, ${Number(p95) || 0}, ${Number(p99) || 0}, ${Number(err) || 0}, ${Number(max) || 0}, '${category}')
       ON CONFLICT (endpoint) DO UPDATE SET
         avg_ms = EXCLUDED.avg_ms,
         p95_ms = EXCLUDED.p95_ms,
         p99_ms = EXCLUDED.p99_ms,
         err_pct = EXCLUDED.err_pct,
         max_ms = EXCLUDED.max_ms,
         category = EXCLUDED.category
       RETURNING id, endpoint as ep, avg_ms as avg, p95_ms as p95, p99_ms as p99, err_pct as err, max_ms as max, category`
    );

    return NextResponse.json({ ok: true, endpoint: inserted[0] }, { status: 201 });
  } catch (error: any) {
    console.error("POST /api/performance error:", error.message || error);
    return NextResponse.json({ error: error.message || "Failed to save performance record" }, { status: 500 });
  }
}
