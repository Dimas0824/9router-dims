import { NextResponse } from "next/server";
import { getUsageAnalytics, USAGE_METRICS, USAGE_PERIODS } from "@/lib/usageDb";

export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const period = searchParams.get("period") || "7d";
    const metric = searchParams.get("metric") || "tokens";

    if (!USAGE_PERIODS.has(period)) {
      return NextResponse.json({ error: "Invalid period" }, { status: 400 });
    }
    if (!USAGE_METRICS.has(metric)) {
      return NextResponse.json({ error: "Invalid metric" }, { status: 400 });
    }

    return NextResponse.json(await getUsageAnalytics({ period, metric }));
  } catch (error) {
    console.error("[API] Failed to get usage analytics:", error);
    return NextResponse.json({ error: "Failed to fetch usage analytics" }, { status: 500 });
  }
}
