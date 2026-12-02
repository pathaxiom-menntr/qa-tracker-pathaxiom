import { NextResponse } from "next/server";
import { queryDb } from "@/lib/db";
import { signJwt } from "@/lib/auth-check";
import bcrypt from "bcryptjs";

// POST /api/auth/register - Only Super Admin can register via public sign up (if none exists yet)
export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { name, email, password, role = "Super Admin" } = body;

    // Enforce rule: Only Super Admin can self-register
    if (role && role !== "Super Admin") {
      return NextResponse.json(
        {
          error:
            "Self-registration is restricted to Super Admin only. All other users (Admin, QA Manager, QA Lead, QA Engineer, Client) must be created by their respective authorities in User Management.",
        },
        { status: 403 }
      );
    }

    if (!name || !email || !password) {
      return NextResponse.json(
        { error: "Name, email, and password are required" },
        { status: 400 }
      );
    }

    if (String(password).length < 6) {
      return NextResponse.json(
        { error: "Password must be at least 6 characters" },
        { status: 400 }
      );
    }

    // Enforce single Super Admin: Check if a Super Admin is already registered
    const existingSuperAdmin = await queryDb<{ id: number }>(
      "SELECT id FROM users WHERE role = 'Super Admin' AND COALESCE(is_deleted, false) = false LIMIT 1"
    );
    if (existingSuperAdmin.length > 0) {
      return NextResponse.json(
        {
          error:
            "A Super Admin account already exists. Super Admin is a single, predefined system role for the QA Tracker.",
        },
        { status: 403 }
      );
    }

    const cleanName = String(name).trim().replace(/'/g, "''");
    const cleanEmail = String(email).trim().toLowerCase().replace(/'/g, "''");
    const passwordHash = await bcrypt.hash(String(password), 10);

    const inserted = await queryDb<any>(
      `INSERT INTO users (name, email, password_hash, role, status, permissions)
       VALUES ('${cleanName}', '${cleanEmail}', '${passwordHash}', 'Super Admin', 'active', '["*"]'::jsonb)
       RETURNING id, name, email, role, status, client_name, assigned_projects, permissions, created_at as "createdAt"`
    );

    const user = inserted[0];
    const token = signJwt({
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
    });

    return NextResponse.json({ ok: true, token, user }, { status: 201 });
  } catch (error: any) {
    console.error("POST /api/auth/register error:", error);
    return NextResponse.json(
      { error: error.message || "Failed to complete Super Admin registration" },
      { status: 500 }
    );
  }
}
