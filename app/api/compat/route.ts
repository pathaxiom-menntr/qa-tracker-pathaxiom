import { NextResponse } from "next/server";
import { queryDb, execDb } from "@/lib/db";
import { getCaller } from "@/lib/auth-check";
import { PlatformCompat } from "@/lib/types";

const FALLBACK_COMPAT: PlatformCompat[] = [
  { id: 1, platform: "Admin — Desktop Web", total: 33, working: 33 },
  { id: 2, platform: "Admin — Mobile Web", total: 33, working: 33 },
  { id: 3, platform: "Student — Desktop Web", total: 17, working: 17 },
  { id: 4, platform: "Student — Mobile Web", total: 17, working: 13 },
];

export async function GET(req: Request) {
  try {
    const caller = await getCaller(req);
    if (!caller) {
      return NextResponse.json({ error: "Unauthorized. Please log in." }, { status: 401 });
    }
    await execDb(`
      CREATE TABLE IF NOT EXISTS platform_compat (
        id SERIAL PRIMARY KEY,
        platform TEXT UNIQUE NOT NULL,
        total INT NOT NULL DEFAULT 0,
        working INT NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `).catch(() => {});

    const rows = await queryDb<PlatformCompat>(
      "SELECT id, platform, total, working FROM platform_compat ORDER BY id ASC"
    );

    if (rows && rows.length > 0) {
      return NextResponse.json({ ok: true, compat: rows });
    }

    // Auto-seed if empty
    for (const item of FALLBACK_COMPAT) {
      await queryDb(
        `INSERT INTO platform_compat (platform, total, working) VALUES ('${item.platform.replace(/'/g, "''")}', ${item.total}, ${item.working}) ON CONFLICT (platform) DO NOTHING`
      ).catch(() => {});
    }

    const seeded = await queryDb<PlatformCompat>(
      "SELECT id, platform, total, working FROM platform_compat ORDER BY id ASC"
    ).catch(() => FALLBACK_COMPAT);

    return NextResponse.json({ ok: true, compat: seeded });
  } catch (error: any) {
    console.error("GET /api/compat error:", error.message || error);
    // Graceful fallback to avoid breaking dashboard UI
    return NextResponse.json({ ok: true, compat: FALLBACK_COMPAT });
  }
}

export async function POST(req: Request) {
  try {
    const caller = await getCaller(req);
    if (!caller) {
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }
    const body = await req.json();
    const { platform, total = 0, working = 0 } = body || {};

    if (!platform || !platform.trim()) {
      return NextResponse.json({ error: "Platform name is required" }, { status: 400 });
    }

    const inserted = await queryDb<PlatformCompat>(
      `INSERT INTO platform_compat (platform, total, working)
       VALUES ('${platform.trim().replace(/'/g, "''")}', ${Number(total) || 0}, ${Number(working) || 0})
       ON CONFLICT (platform) DO UPDATE SET total = EXCLUDED.total, working = EXCLUDED.working
       RETURNING id, platform, total, working`
    );

    return NextResponse.json({ ok: true, item: inserted[0] }, { status: 201 });
  } catch (error: any) {
    console.error("POST /api/compat error:", error.message || error);
    return NextResponse.json({ error: error.message || "Failed to save compatibility record" }, { status: 500 });
  }
}
