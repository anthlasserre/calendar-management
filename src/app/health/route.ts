import { NextResponse } from "next/server";
import { NO_STORE_HEADERS } from "@/lib/health";

export const dynamic = "force-dynamic";

export function GET() {
  return NextResponse.json({ status: "ok" }, { headers: NO_STORE_HEADERS });
}
