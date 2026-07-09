import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import {
  authenticateApiKeyUsage,
  getApiKeyById,
} from "@/lib/localDb";
import {
  KEY_USAGE_COOKIE,
  clearKeyUsageAuthCookie,
  getKeyUsageAuthSession,
  setKeyUsageAuthCookie,
} from "@/lib/auth/dashboardSession";
import {
  checkLock,
  getClientIp,
  recordFail,
  recordSuccess,
} from "@/lib/auth/loginLimiter";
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
const NO_STORE_HEADERS = { "Cache-Control": "no-store" };

function getPublicOrigin(request) {
  const forwardedHost = request.headers.get("x-forwarded-host");
  const host = forwardedHost || request.headers.get("host");
  const forwardedProto = request.headers.get("x-forwarded-proto");
  const protocol = forwardedProto || new URL(request.url).protocol.replace(":", "");
  return host ? `${protocol}://${host}` : new URL(request.url).origin;
}

function publicKeyDetails(key) {
  return {
    id: key.id,
    name: key.name,
    apiKey: key.key,
    isActive: key.isActive,
    status: key.status,
    quotaLimitTokens: key.quotaLimitTokens,
    quotaUsedTokens: key.quotaUsedTokens,
    quotaRemainingTokens: key.quotaRemainingTokens,
    quotaPercentUsed: key.quotaPercentUsed,
    quotaPeriod: key.quotaPeriod,
    quotaPeriodStartedAt: key.quotaPeriodStartedAt,
    quotaPeriodEndsAt: key.quotaPeriodEndsAt,
    expiresAt: key.expiresAt,
    allowedModels: key.allowedModels,
    modelAccess: key.modelAccess,
  };
}

export async function POST(request) {
  try {
    const limiterKey = `key-usage:${getClientIp(request)}`;
    const lock = checkLock(limiterKey);
    if (lock.locked) {
      return NextResponse.json(
        { error: `Too many failed attempts. Try again in ${lock.retryAfter}s.`, retryAfter: lock.retryAfter },
        { status: 429, headers: { ...NO_STORE_HEADERS, "Retry-After": String(lock.retryAfter) } }
      );
    }

    const body = await request.json();
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const pin = typeof body.pin === "string" ? body.pin : "";
    if (!name || pin.length < 6 || pin.length > 128) {
      return NextResponse.json(
        { error: "Key name and a valid usage PIN are required" },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const key = await authenticateApiKeyUsage(name, pin);
    if (!key) {
      const { remainingBeforeLock } = recordFail(limiterKey);
      return NextResponse.json(
        { error: `Invalid key name or usage PIN. ${remainingBeforeLock} attempt(s) left before lockout.` },
        { status: 401, headers: NO_STORE_HEADERS }
      );
    }

    recordSuccess(limiterKey);
    const cookieStore = await cookies();
    await setKeyUsageAuthCookie(cookieStore, request, key.id);
    return NextResponse.json({ success: true }, { headers: NO_STORE_HEADERS });
  } catch (error) {
    console.log("Error creating key usage session:", error);
    return NextResponse.json({ error: "Failed to sign in" }, { status: 500, headers: NO_STORE_HEADERS });
  }
}

export async function GET(request) {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(KEY_USAGE_COOKIE)?.value;
    const session = await getKeyUsageAuthSession(token);
    if (!session) {
      return NextResponse.json({ error: "Usage session required" }, { status: 401, headers: NO_STORE_HEADERS });
    }

    const key = await getApiKeyById(session.keyId);
    if (!key) {
      clearKeyUsageAuthCookie(cookieStore);
      return NextResponse.json({ error: "API key no longer exists" }, { status: 401, headers: NO_STORE_HEADERS });
    }

    const allModels = await buildModelsList(ALL_MODEL_KINDS);
    const allowed = key.allowedModels === null ? null : new Set(key.allowedModels);
    const models = allowed === null
      ? allModels
      : allModels.filter((model) => allowed.has(model.id));

    return NextResponse.json({
      key: publicKeyDetails(key),
      baseUrl: `${getPublicOrigin(request)}/v1`,
      models,
    }, { headers: NO_STORE_HEADERS });
  } catch (error) {
    console.log("Error fetching key usage session:", error);
    return NextResponse.json({ error: "Failed to fetch key usage" }, { status: 500, headers: NO_STORE_HEADERS });
  }
}

export async function DELETE() {
  const cookieStore = await cookies();
  clearKeyUsageAuthCookie(cookieStore);
  return NextResponse.json({ success: true }, { headers: NO_STORE_HEADERS });
}
