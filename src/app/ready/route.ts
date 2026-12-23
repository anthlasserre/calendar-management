import { NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { checkReadiness, NO_STORE_HEADERS } from "@/lib/health";

export const dynamic = "force-dynamic";

export async function GET() {
  const { httpStatus, body } = await checkReadiness({
    database: () => pool.query("SELECT 1"),
  });
  return NextResponse.json(body, {
    status: httpStatus,
    headers: NO_STORE_HEADERS,
  });
}
