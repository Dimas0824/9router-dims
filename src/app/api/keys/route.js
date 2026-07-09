import { NextResponse } from "next/server";
import {
  getApiKeys,
  createApiKey,
  normalizeAllowedModels,
  normalizeApiKeyQuotaInput,
} from "@/lib/localDb";
import { getConsistentMachineId } from "@/shared/utils/machineId";

export const dynamic = "force-dynamic";

function parseKeyInput(body) {
  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (!name) return { error: "Name is required" };

  const quota = normalizeApiKeyQuotaInput(body);
  if (quota.quotaPeriod !== "none" && !quota.quotaLimitTokens) {
    return { error: "Token limit is required for limited quota periods" };
  }

  if (body.modelAccess !== undefined && !["all", "restricted"].includes(body.modelAccess)) {
    return { error: "Model access must be all or restricted" };
  }
  const modelAccess = body.modelAccess === "restricted" ? "restricted" : "all";
  const allowedModels = modelAccess === "restricted"
    ? normalizeAllowedModels(body.allowedModels)
    : null;
  if (modelAccess === "restricted" && !allowedModels?.length) {
    return { error: "Select at least one allowed model" };
  }

  const usagePin = typeof body.usagePin === "string" ? body.usagePin : "";
  if (usagePin && (usagePin.length < 6 || usagePin.length > 128)) {
    return { error: "Usage PIN must be between 6 and 128 characters" };
  }

  return { value: { name, ...quota, allowedModels, usagePin: usagePin || undefined } };
}

// GET /api/keys - List API keys
export async function GET() {
  try {
    const keys = await getApiKeys();
    return NextResponse.json({ keys });
  } catch (error) {
    console.log("Error fetching keys:", error);
    return NextResponse.json({ error: "Failed to fetch keys" }, { status: 500 });
  }
}

// POST /api/keys - Create new API key
export async function POST(request) {
  try {
    const body = await request.json();
    const parsed = parseKeyInput(body || {});
    if (parsed.error) {
      return NextResponse.json({ error: parsed.error }, { status: 400 });
    }

    // Always get machineId from server
    const machineId = await getConsistentMachineId();
    const apiKey = await createApiKey(parsed.value.name, machineId, parsed.value);

    return NextResponse.json({
      key: apiKey.key,
      apiKey,
      name: apiKey.name,
      id: apiKey.id,
      machineId: apiKey.machineId,
    }, { status: 201 });
  } catch (error) {
    console.log("Error creating key:", error);
    return NextResponse.json({ error: "Failed to create key" }, { status: 500 });
  }
}
