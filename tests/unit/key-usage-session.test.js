import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let tempDir;
const originalDataDir = process.env.DATA_DIR;

beforeEach(() => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "9router-key-usage-session-"));
  process.env.DATA_DIR = tempDir;
  vi.resetModules();
});

afterEach(() => {
  if (tempDir) fs.rmSync(tempDir, { recursive: true, force: true });
  if (originalDataDir === undefined) delete process.env.DATA_DIR;
  else process.env.DATA_DIR = originalDataDir;
});

describe("key usage session isolation", () => {
  it("does not accept a key usage token as dashboard authentication", async () => {
    const {
      createKeyUsageAuthToken,
      getKeyUsageAuthSession,
      verifyDashboardAuthToken,
    } = await import("../../src/lib/auth/dashboardSession.js");

    const token = await createKeyUsageAuthToken("key-id");

    expect(await getKeyUsageAuthSession(token)).toMatchObject({
      scope: "key-usage",
      keyId: "key-id",
    });
    expect(await verifyDashboardAuthToken(token)).toBe(false);
  });
});
