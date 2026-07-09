import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getApiKeyById, validateApiKeyStatus } from "@/lib/localDb";
import {
  KEY_USAGE_COOKIE,
  getKeyUsageAuthSession,
} from "@/lib/auth/dashboardSession";
import { buildModelsList } from "@/app/api/v1/models/route";
import { pingModelByKind } from "@/app/api/models/test/ping";
import { UPDATER_CONFIG } from "@/shared/constants/config";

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
const activeTests = new Set();
const NO_STORE_HEADERS = { "Cache-Control": "no-store" };

export async function POST(request) {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(KEY_USAGE_COOKIE)?.value;
    const session = await getKeyUsageAuthSession(token);
    if (!session) {
      return NextResponse.json({ error: "Usage session required" }, { status: 401, headers: NO_STORE_HEADERS });
    }

    const body = await request.json();
    const modelId = typeof body.model === "string" ? body.model.trim() : "";
    if (!modelId) {
      return NextResponse.json({ error: "Model required" }, { status: 400, headers: NO_STORE_HEADERS });
    }

    const key = await getApiKeyById(session.keyId);
    if (!key) {
      return NextResponse.json({ error: "API key no longer exists" }, { status: 401, headers: NO_STORE_HEADERS });
    }

    const validation = await validateApiKeyStatus(key.key, { model: modelId });
    if (!validation.valid) {
      return NextResponse.json(
        { ok: false, error: validation.message, reason: validation.reason },
        { status: validation.httpStatus, headers: NO_STORE_HEADERS }
      );
    }

    const models = await buildModelsList(ALL_MODEL_KINDS);
    const model = models.find((entry) => entry.id === modelId);
    if (!model) {
      return NextResponse.json({ ok: false, error: "Model is not available" }, { status: 404, headers: NO_STORE_HEADERS });
    }

    if (activeTests.has(key.id)) {
      return NextResponse.json(
        { ok: false, error: "Another model test is still running" },
        { status: 429, headers: NO_STORE_HEADERS }
      );
    }

    activeTests.add(key.id);
    try {
      const baseUrl = `http://127.0.0.1:${process.env.PORT || UPDATER_CONFIG.appPort}`;
      const result = await pingModelByKind(model.id, model.kind || "llm", baseUrl, {
        apiKey: key.key,
        includeCliToken: false,
      });
      return NextResponse.json(result, { headers: NO_STORE_HEADERS });
    } finally {
      activeTests.delete(key.id);
    }
  } catch (error) {
    console.log("Error testing key usage model:", error);
    return NextResponse.json(
      { ok: false, error: "Model test failed" },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
