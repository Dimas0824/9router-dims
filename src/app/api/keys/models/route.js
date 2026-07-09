import { NextResponse } from "next/server";
import { buildModelsList } from "@/app/api/v1/models/route";

const ALL_MODEL_KINDS = [
  "llm",
  "image",
  "tts",
  "stt",
  "embedding",
  "imageToText",
  "webSearch",
  "webFetch",
];

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const models = await buildModelsList(ALL_MODEL_KINDS);
    return NextResponse.json({ models });
  } catch (error) {
    console.log("Error fetching API key model catalog:", error);
    return NextResponse.json({ error: "Failed to fetch model catalog" }, { status: 500 });
  }
}
