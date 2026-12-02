import crypto from "crypto";
import { queryDb } from "./db";

const JWT_SECRET = process.env.JWT_SECRET || "dev-secret-change-in-production";

export interface CallerIdentity {
  id: number;
  name: string;
  email: string;
  role: string;
  client_name?: string | null;
}

export function signJwt(payload: { id: number; name: string; email: string; role: string }): string {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const body = Buffer.from(
    JSON.stringify({
      id: payload.id,
      name: payload.name,
      email: payload.email,
      role: payload.role,
      iat: now,
      exp: now + 7 * 24 * 60 * 60, // 7 days
    })
  ).toString("base64url");
  const signature = crypto.createHmac("sha256", JWT_SECRET).update(`${header}.${body}`).digest("base64url");
  return `${header}.${body}.${signature}`;
}

export function parseTokenFromHeader(header: string | null): string | null {
  if (!header) return null;
  if (header.startsWith("Bearer ")) {
    return header.slice(7).trim();
  }
  return header.trim();
}

export function verifyJwt(token: string): CallerIdentity | null {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const [headerB64, bodyB64, sigB64] = parts;
    const expectedSig = crypto
      .createHmac("sha256", JWT_SECRET)
      .update(`${headerB64}.${bodyB64}`)
      .digest("base64url");
    if (expectedSig !== sigB64) return null;
    const payload = JSON.parse(Buffer.from(bodyB64, "base64url").toString());
    if (payload.exp && payload.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return payload as CallerIdentity;
  } catch {
    return null;
  }
}

export async function getCaller(req: Request): Promise<CallerIdentity | null> {
  const authHeader = req.headers.get("authorization");
  const token = parseTokenFromHeader(authHeader);
  if (!token) return null;

  const verified = verifyJwt(token);
  if (!verified) return null;

  try {
    const users = await queryDb<CallerIdentity>(
      `SELECT id, name, email, role, client_name
       FROM users
       WHERE id = ${Number(verified.id)}
         AND COALESCE(is_deleted, false) = false
         AND COALESCE(status, 'active') != 'deactivated'
       LIMIT 1`
    );
    return users[0] || null;
  } catch {
    return null;
  }
}
