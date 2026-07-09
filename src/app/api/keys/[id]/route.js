import { NextResponse } from "next/server";
import {
  deleteApiKey,
  getApiKeyById,
  normalizeAllowedModels,
  normalizeApiKeyQuotaInput,
  updateApiKey,
} from "@/lib/localDb";

function parseUpdateInput(body) {
  const updateData = {};

  if (body.name !== undefined) {
    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (!name) return { error: "Name is required" };
    updateData.name = name;
  }

  if (body.isActive !== undefined) updateData.isActive = Boolean(body.isActive);

  const quotaFieldsPresent = ["quotaPeriod", "quotaLimitTokens", "expiresAt"].some((key) => body[key] !== undefined);
  if (quotaFieldsPresent) {
    const quota = normalizeApiKeyQuotaInput(body);
    if (quota.quotaPeriod !== "none" && !quota.quotaLimitTokens) {
      return { error: "Token limit is required for limited quota periods" };
    }
    Object.assign(updateData, quota);
  }

  const modelFieldsPresent = body.modelAccess !== undefined || body.allowedModels !== undefined;
  if (modelFieldsPresent) {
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
    updateData.allowedModels = allowedModels;
  }

  if (body.usagePin !== undefined) {
    if (typeof body.usagePin !== "string" || body.usagePin.length < 6 || body.usagePin.length > 128) {
      return { error: "Usage PIN must be between 6 and 128 characters" };
    }
    updateData.usagePin = body.usagePin;
  }

  return { value: updateData };
}

// GET /api/keys/[id] - Get single key
export async function GET(request, { params }) {
  try {
    const { id } = await params;
    const key = await getApiKeyById(id);
    if (!key) {
      return NextResponse.json({ error: "Key not found" }, { status: 404 });
    }
    return NextResponse.json({ key });
  } catch (error) {
    console.log("Error fetching key:", error);
    return NextResponse.json({ error: "Failed to fetch key" }, { status: 500 });
  }
}

// PUT /api/keys/[id] - Update key
export async function PUT(request, { params }) {
  try {
    const { id } = await params;
    const body = await request.json();
    const parsed = parseUpdateInput(body || {});
    if (parsed.error) {
      return NextResponse.json({ error: parsed.error }, { status: 400 });
    }

    const existing = await getApiKeyById(id);
    if (!existing) {
      return NextResponse.json({ error: "Key not found" }, { status: 404 });
    }

    const updated = await updateApiKey(id, parsed.value);

    return NextResponse.json({ key: updated });
  } catch (error) {
    console.log("Error updating key:", error);
    return NextResponse.json({ error: "Failed to update key" }, { status: 500 });
  }
}

// DELETE /api/keys/[id] - Delete API key
export async function DELETE(request, { params }) {
  try {
    const { id } = await params;

    const deleted = await deleteApiKey(id);
    if (!deleted) {
      return NextResponse.json({ error: "Key not found" }, { status: 404 });
    }

    return NextResponse.json({ message: "Key deleted successfully" });
  } catch (error) {
    console.log("Error deleting key:", error);
    return NextResponse.json({ error: "Failed to delete key" }, { status: 500 });
  }
}
