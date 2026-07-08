import { NextResponse } from "next/server";
import { getUsageAnalyticsExport, USAGE_PERIODS } from "@/lib/usageDb";

export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const period = searchParams.get("period") || "7d";
    const format = searchParams.get("format") || "json";

    if (!USAGE_PERIODS.has(period)) {
      return NextResponse.json({ error: "Invalid period" }, { status: 400 });
    }
    if (!["json", "csv"].includes(format)) {
      return NextResponse.json({ error: "Invalid format" }, { status: 400 });
    }

    const payload = await getUsageAnalyticsExport({ period, format });
    if (format === "csv") {
      return new NextResponse(payload, {
        headers: {
          "content-type": "text/csv; charset=utf-8",
          "content-disposition": `attachment; filename="9router-usage-${period}.csv"`,
        },
      });
    }

    return NextResponse.json(payload, {
      headers: {
        "content-disposition": `attachment; filename="9router-usage-${period}.json"`,
      },
    });
  } catch (error) {
    console.error("[API] Failed to export usage analytics:", error);
    return NextResponse.json({ error: "Failed to export usage analytics" }, { status: 500 });
  }
}
