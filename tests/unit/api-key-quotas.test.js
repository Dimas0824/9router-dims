import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let tempDir;
const originalDataDir = process.env.DATA_DIR;

beforeEach(() => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "9router-api-key-quota-"));
  process.env.DATA_DIR = tempDir;
  delete global._dbAdapter;
  vi.resetModules();
});

afterEach(() => {
  try { global._dbAdapter?.instance?.close?.(); } catch {}
  delete global._dbAdapter;
  if (tempDir) fs.rmSync(tempDir, { recursive: true, force: true });
  if (originalDataDir === undefined) delete process.env.DATA_DIR;
  else process.env.DATA_DIR = originalDataDir;
});

async function createKey(options = {}) {
  const dbApi = await import("../../src/lib/db/index.js");
  return dbApi.createApiKey("Client key", "machine-test", options);
}

describe("API key quota and expiry", () => {
  it("keeps existing unlimited keys valid", async () => {
    const { validateApiKeyStatus } = await import("../../src/lib/db/index.js");
    const key = await createKey();

    const result = await validateApiKeyStatus(key.key);

    expect(result.valid).toBe(true);
    expect(result.key.quotaPeriod).toBe("none");
    expect(result.key.quotaLimitTokens).toBeNull();
  });

  it("rejects inactive keys with 403", async () => {
    const { updateApiKey, validateApiKeyStatus } = await import("../../src/lib/db/index.js");
    const key = await createKey();

    await updateApiKey(key.id, { isActive: false });
    const result = await validateApiKeyStatus(key.key);

    expect(result.valid).toBe(false);
    expect(result.reason).toBe("inactive");
    expect(result.httpStatus).toBe(403);
  });

  it("rejects expired keys with 403", async () => {
    const { updateApiKey, validateApiKeyStatus } = await import("../../src/lib/db/index.js");
    const key = await createKey();

    await updateApiKey(key.id, { expiresAt: new Date(Date.now() - 1000).toISOString() });
    const result = await validateApiKeyStatus(key.key);

    expect(result.valid).toBe(false);
    expect(result.reason).toBe("expired");
    expect(result.httpStatus).toBe(403);
  });

  it("rejects keys whose saved usage is already at quota", async () => {
    const { incrementApiKeyUsage, validateApiKeyStatus } = await import("../../src/lib/db/index.js");
    const key = await createKey({ quotaPeriod: "daily", quotaLimitTokens: 100 });

    await incrementApiKeyUsage(key.key, 100);
    const result = await validateApiKeyStatus(key.key);

    expect(result.valid).toBe(false);
    expect(result.reason).toBe("quota_exceeded");
    expect(result.httpStatus).toBe(429);
  });

  it("allows the request that crosses quota and blocks the next validation", async () => {
    const { incrementApiKeyUsage, validateApiKeyStatus } = await import("../../src/lib/db/index.js");
    const key = await createKey({ quotaPeriod: "daily", quotaLimitTokens: 100 });

    expect((await validateApiKeyStatus(key.key)).valid).toBe(true);
    await incrementApiKeyUsage(key.key, 125);

    const after = await validateApiKeyStatus(key.key);
    expect(after.valid).toBe(false);
    expect(after.reason).toBe("quota_exceeded");
    expect(after.key.quotaUsedTokens).toBe(125);
  });

  it("resets daily quota when the stored quota window has ended", async () => {
    const { getAdapter } = await import("../../src/lib/db/driver.js");
    const { validateApiKeyStatus } = await import("../../src/lib/db/index.js");
    const key = await createKey({ quotaPeriod: "daily", quotaLimitTokens: 50 });
    const db = await getAdapter();
    db.run(
      `UPDATE apiKeys
       SET quotaUsedTokens = 50, quotaPeriodStartedAt = ?, quotaPeriodEndsAt = ?
       WHERE id = ?`,
      ["2026-07-06T17:00:00.000Z", "2026-07-07T17:00:00.000Z", key.id],
    );

    const result = await validateApiKeyStatus(key.key, { now: new Date("2026-07-08T12:00:00.000Z") });

    expect(result.valid).toBe(true);
    expect(result.key.quotaUsedTokens).toBe(0);
    expect(result.key.quotaPeriodStartedAt).toBeTruthy();
    expect(result.key.quotaPeriodEndsAt).toBeTruthy();
  });

  it("increments quota from saved usage only once for duplicate usage rows", async () => {
    const { getApiKeyById, saveRequestUsage } = await import("../../src/lib/db/index.js");
    const key = await createKey({ quotaPeriod: "daily", quotaLimitTokens: 500 });
    const entry = {
      timestamp: "2026-07-08T10:00:00.000Z",
      provider: "openai",
      model: "gpt-5",
      connectionId: "conn-1",
      apiKey: key.key,
      tokens: { prompt_tokens: 80, completion_tokens: 20 },
      status: "ok",
    };

    await saveRequestUsage({ ...entry });
    await saveRequestUsage({ ...entry });

    const updated = await getApiKeyById(key.id);
    expect(updated.quotaUsedTokens).toBe(100);
  });

  it("returns read-only usage without exposing the raw key", async () => {
    const { getApiKeyUsageByKey, incrementApiKeyUsage } = await import("../../src/lib/db/index.js");
    const key = await createKey({ quotaPeriod: "monthly", quotaLimitTokens: 1000 });

    await incrementApiKeyUsage(key.key, 250);
    const usage = await getApiKeyUsageByKey(key.key);

    expect(usage.name).toBe("Client key");
    expect(usage.quotaUsedTokens).toBe(250);
    expect(usage.quotaRemainingTokens).toBe(750);
    expect(usage.key).toBeUndefined();
    expect(usage.machineId).toBeUndefined();
  });

  it("keeps existing keys unrestricted by default", async () => {
    const { validateApiKeyStatus } = await import("../../src/lib/db/index.js");
    const key = await createKey();

    const result = await validateApiKeyStatus(key.key, { model: "openai/gpt-5" });

    expect(result.valid).toBe(true);
    expect(result.key.allowedModels).toBeNull();
    expect(result.key.modelAccess).toBe("all");
  });

  it("allows only selected models for a restricted key", async () => {
    const { validateApiKeyStatus } = await import("../../src/lib/db/index.js");
    const key = await createKey({
      allowedModels: ["openai/gpt-5", "anthropic/claude-sonnet-4"],
    });

    const allowed = await validateApiKeyStatus(key.key, { model: "openai/gpt-5" });
    const denied = await validateApiKeyStatus(key.key, { model: "google/gemini-2.5-pro" });

    expect(allowed.valid).toBe(true);
    expect(denied.valid).toBe(false);
    expect(denied.reason).toBe("model_not_allowed");
    expect(denied.httpStatus).toBe(403);
  });

  it("normalizes duplicate and empty allowed model values", async () => {
    const { getApiKeyById } = await import("../../src/lib/db/index.js");
    const key = await createKey({
      allowedModels: [" openai/gpt-5 ", "", "openai/gpt-5", "anthropic/claude-sonnet-4"],
    });

    const saved = await getApiKeyById(key.id);

    expect(saved.allowedModels).toEqual(["openai/gpt-5", "anthropic/claude-sonnet-4"]);
  });

  it("can return a restricted key to unrestricted model access", async () => {
    const { updateApiKey, validateApiKeyStatus } = await import("../../src/lib/db/index.js");
    const key = await createKey({ allowedModels: ["openai/gpt-5"] });

    await updateApiKey(key.id, { allowedModels: null });
    const result = await validateApiKeyStatus(key.key, { model: "google/gemini-2.5-pro" });

    expect(result.valid).toBe(true);
    expect(result.key.allowedModels).toBeNull();
  });

  it("authenticates usage access with key name and a hashed PIN", async () => {
    const { authenticateApiKeyUsage, getApiKeyById } = await import("../../src/lib/db/index.js");
    const key = await createKey({ usagePin: "usage-1234" });

    const saved = await getApiKeyById(key.id);
    const authenticated = await authenticateApiKeyUsage("CLIENT KEY", "usage-1234");
    const rejected = await authenticateApiKeyUsage("Client key", "wrong-pin");

    expect(saved.hasUsagePin).toBe(true);
    expect(authenticated.id).toBe(key.id);
    expect(authenticated.key).toBe(key.key);
    expect(rejected).toBeNull();
  });

  it("can add or replace the usage PIN on an existing key", async () => {
    const { authenticateApiKeyUsage, updateApiKey } = await import("../../src/lib/db/index.js");
    const key = await createKey();

    expect(await authenticateApiKeyUsage("Client key", "usage-1234")).toBeNull();
    const updated = await updateApiKey(key.id, { usagePin: "usage-1234" });

    expect(updated.hasUsagePin).toBe(true);
    expect(await authenticateApiKeyUsage("Client key", "usage-1234")).toBeTruthy();
  });
});
