import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let tempDir;
const originalDataDir = process.env.DATA_DIR;

beforeEach(() => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "9router-usage-analytics-"));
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

async function seedUsageRows() {
  const { getAdapter } = await import("../../src/lib/db/driver.js");
  const db = await getAdapter();
  const now = Date.now();
  const rows = [
    {
      timestamp: new Date(now - 2 * 60 * 60 * 1000).toISOString(),
      provider: "openai",
      model: "gpt-4.1",
      connectionId: "conn-openai",
      apiKey: "sk-test-123456789",
      endpoint: "/v1/chat/completions",
      promptTokens: 100,
      completionTokens: 50,
      cost: 0.25,
      status: "ok",
      tokens: { prompt_tokens: 100, completion_tokens: 50, cached_tokens: 20 },
    },
    {
      timestamp: new Date(now - 60 * 60 * 1000).toISOString(),
      provider: "openai",
      model: "gpt-4.1",
      connectionId: "conn-openai",
      apiKey: "sk-test-123456789",
      endpoint: "/v1/responses",
      promptTokens: 20,
      completionTokens: 10,
      cost: 0.05,
      status: "error",
      tokens: { prompt_tokens: 20, completion_tokens: 10 },
    },
    {
      timestamp: new Date(now - 9 * 24 * 60 * 60 * 1000).toISOString(),
      provider: "anthropic",
      model: "claude-old",
      connectionId: "conn-old",
      apiKey: null,
      endpoint: "/v1/messages",
      promptTokens: 999,
      completionTokens: 1,
      cost: 9,
      status: "ok",
      tokens: { prompt_tokens: 999, completion_tokens: 1 },
    },
  ];

  for (const row of rows) {
    db.run(
      `INSERT INTO usageHistory(timestamp, provider, model, connectionId, apiKey, endpoint, promptTokens, completionTokens, cost, status, tokens, meta)
       VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        row.timestamp,
        row.provider,
        row.model,
        row.connectionId,
        row.apiKey,
        row.endpoint,
        row.promptTokens,
        row.completionTokens,
        row.cost,
        row.status,
        JSON.stringify(row.tokens),
        "{}",
      ],
    );
  }

  db.run(
    `INSERT INTO requestDetails(id, timestamp, provider, model, connectionId, status, data)
     VALUES(?, ?, ?, ?, ?, ?, ?)`,
    [
      "detail-1",
      rows[0].timestamp,
      "openai",
      "gpt-4.1",
      "conn-openai",
      "ok",
      JSON.stringify({
        id: "detail-1",
        timestamp: rows[0].timestamp,
        provider: "openai",
        model: "gpt-4.1",
        connectionId: "conn-openai",
        status: "ok",
        tokens: rows[0].tokens,
        request: {
          headers: {
            authorization: "Bearer secret",
            "x-api-key": "top-secret",
            "content-type": "application/json",
          },
        },
      }),
    ],
  );
}

describe("usage analytics repository", () => {
  it("calculates period-scoped totals and error rate from usageHistory", async () => {
    await seedUsageRows();
    const { getUsageAnalytics } = await import("../../src/lib/db/repos/usageAnalyticsRepo.js");

    const result = await getUsageAnalytics({ period: "7d", metric: "tokens" });

    expect(result.summary.requests).toBe(2);
    expect(result.summary.promptTokens).toBe(120);
    expect(result.summary.completionTokens).toBe(60);
    expect(result.summary.cachedTokens).toBe(20);
    expect(result.summary.totalTokens).toBe(180);
    expect(result.summary.cost).toBeCloseTo(0.3);
    expect(result.summary.errorRate).toBeCloseTo(0.5);
    expect(result.topModels[0].label).toBe("gpt-4.1");
  });

  it("groups breakdown rows by endpoint", async () => {
    await seedUsageRows();
    const { getUsageBreakdown } = await import("../../src/lib/db/repos/usageAnalyticsRepo.js");

    const result = await getUsageBreakdown({ period: "7d", groupBy: "endpoint" });

    expect(result.rows.map((row) => row.label)).toEqual(expect.arrayContaining([
      "/v1/chat/completions",
      "/v1/responses",
    ]));
    expect(result.rows.reduce((sum, row) => sum + row.requests, 0)).toBe(2);
  });

  it("redacts sensitive keys in request drilldown payloads", async () => {
    await seedUsageRows();
    const { getUsageAnalyticsRequests } = await import("../../src/lib/db/repos/usageAnalyticsRepo.js");

    const result = await getUsageAnalyticsRequests({ page: 1, pageSize: 20 });
    const detail = result.details[0].detail;

    expect(detail.request.headers.authorization).toBe("[REDACTED]");
    expect(detail.request.headers["x-api-key"]).toBe("[REDACTED]");
    expect(detail.request.headers["content-type"]).toBe("application/json");
  });
});
