import { NextResponse } from "next/server";
import { getUsageBreakdown, USAGE_BREAKDOWN_GROUPS, USAGE_PERIODS } from "@/lib/usageDb";

export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const period = searchParams.get("period") || "7d";
    const groupBy = searchParams.get("groupBy") || "provider";

    if (!USAGE_PERIODS.has(period)) {
      return NextResponse.json({ error: "Invalid period" }, { status: 400 });
    }
    if (!USAGE_BREAKDOWN_GROUPS.has(groupBy)) {
      return NextResponse.json({ error: "Invalid groupBy" }, { status: 400 });
    }

    return NextResponse.json(await getUsageBreakdown({ period, groupBy }));
  } catch (error) {
    console.error("[API] Failed to get usage breakdown:", error);
    return NextResponse.json({ error: "Failed to fetch usage breakdown" }, { status: 500 });
  }
}
