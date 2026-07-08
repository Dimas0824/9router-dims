import { NextResponse } from "next/server";
import { getUsageAnalyticsRequests } from "@/lib/usageDb";

export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const page = parseInt(searchParams.get("page") || "1", 10);
    const pageSize = parseInt(searchParams.get("pageSize") || "50", 10);

    if (!Number.isFinite(page) || page < 1) {
      return NextResponse.json({ error: "Page must be >= 1" }, { status: 400 });
    }
    if (!Number.isFinite(pageSize) || pageSize < 1 || pageSize > 100) {
      return NextResponse.json({ error: "PageSize must be between 1 and 100" }, { status: 400 });
    }

    return NextResponse.json(await getUsageAnalyticsRequests({
      page,
      pageSize,
      provider: searchParams.get("provider") || "",
      model: searchParams.get("model") || "",
      connectionId: searchParams.get("connectionId") || "",
      status: searchParams.get("status") || "",
      startDate: searchParams.get("startDate") || "",
      endDate: searchParams.get("endDate") || "",
    }));
  } catch (error) {
    console.error("[API] Failed to get usage analytics requests:", error);
    return NextResponse.json({ error: "Failed to fetch usage analytics requests" }, { status: 500 });
  }
}
