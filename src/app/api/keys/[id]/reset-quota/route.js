import { NextResponse } from "next/server";
import { resetApiKeyQuota } from "@/lib/localDb";

export const dynamic = "force-dynamic";

export async function POST(request, { params }) {
  try {
    const { id } = await params;
    const key = await resetApiKeyQuota(id);
    if (!key) {
      return NextResponse.json({ error: "Key not found" }, { status: 404 });
    }

    return NextResponse.json({ key });
  } catch (error) {
    console.log("Error resetting key quota:", error);
    return NextResponse.json({ error: "Failed to reset key quota" }, { status: 500 });
  }
}
