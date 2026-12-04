import { connection, NextResponse } from "next/server";
import { getHealthHttpStatus, getSystemHealth } from "@/services/health.service";

export async function GET() {
  // Opt into dynamic request-time execution under Next.js 16 Cache Components.
  await connection();

  const report = await getSystemHealth();
  const statusCode = getHealthHttpStatus(report);

  return NextResponse.json(report, {
    status: statusCode,
    headers: {
      "Cache-Control": "no-store, max-age=0",
    },
  });
}
