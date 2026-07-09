import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  cookieGet: vi.fn(),
  getKeyUsageAuthSession: vi.fn(),
  getApiKeyById: vi.fn(),
  validateApiKeyStatus: vi.fn(),
  buildModelsList: vi.fn(),
  pingModelByKind: vi.fn(),
}));

vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => ({ get: mocks.cookieGet })),
}));

vi.mock("@/lib/auth/dashboardSession", () => ({
  KEY_USAGE_COOKIE: "key_usage_session",
  getKeyUsageAuthSession: mocks.getKeyUsageAuthSession,
}));

vi.mock("@/lib/localDb", () => ({
  getApiKeyById: mocks.getApiKeyById,
  validateApiKeyStatus: mocks.validateApiKeyStatus,
}));

vi.mock("@/app/api/v1/models/route", () => ({
  buildModelsList: mocks.buildModelsList,
}));

vi.mock("@/app/api/models/test/ping", () => ({
  pingModelByKind: mocks.pingModelByKind,
}));

vi.mock("next/server", () => ({
  NextResponse: {
    json(body, init = {}) {
      return new Response(JSON.stringify(body), {
        status: init.status || 200,
        headers: { "Content-Type": "application/json", ...(init.headers || {}) },
      });
    },
  },
}));

describe("key usage model test route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.cookieGet.mockReturnValue({ value: "session-token" });
    mocks.getKeyUsageAuthSession.mockResolvedValue({ keyId: "key-1" });
    mocks.getApiKeyById.mockResolvedValue({ id: "key-1", key: "sk-user" });
    mocks.validateApiKeyStatus.mockResolvedValue({ valid: true });
    mocks.buildModelsList.mockResolvedValue([
      { id: "openai/gpt-5", kind: "llm", owned_by: "openai" },
    ]);
    mocks.pingModelByKind.mockResolvedValue({ ok: true, latencyMs: 120, status: 200 });
  });

  it("tests an allowed model with the session API key and no admin CLI token", async () => {
    const { POST } = await import("../../src/app/api/key-usage/session/test/route.js");
    const request = new Request("http://localhost/api/key-usage/session/test", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: "openai/gpt-5" }),
    });

    const response = await POST(request);
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.ok).toBe(true);
    expect(mocks.pingModelByKind).toHaveBeenCalledWith(
      "openai/gpt-5",
      "llm",
      expect.stringMatching(/^http:\/\/127\.0\.0\.1:/),
      { apiKey: "sk-user", includeCliToken: false }
    );
  });

  it("rejects a model outside the key allowlist before pinging", async () => {
    mocks.validateApiKeyStatus.mockResolvedValue({
      valid: false,
      reason: "model_not_allowed",
      httpStatus: 403,
      message: "API key is not allowed to access model",
    });
    const { POST } = await import("../../src/app/api/key-usage/session/test/route.js");
    const request = new Request("http://localhost/api/key-usage/session/test", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: "secret/model" }),
    });

    const response = await POST(request);

    expect(response.status).toBe(403);
    expect(mocks.pingModelByKind).not.toHaveBeenCalled();
  });
});
