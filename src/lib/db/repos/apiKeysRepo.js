import { v4 as uuidv4 } from "uuid";
import bcrypt from "bcryptjs";
import { getAdapter } from "../driver.js";
import { parseJson, stringifyJson } from "../helpers/jsonCol.js";

export const API_KEY_QUOTA_PERIODS = ["none", "daily", "weekly", "monthly"];

const QUOTA_PERIOD_SET = new Set(API_KEY_QUOTA_PERIODS);

function toIso(value) {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function toPositiveInteger(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  const int = Math.floor(n);
  return int > 0 ? int : null;
}

export function normalizeQuotaPeriod(value) {
  return QUOTA_PERIOD_SET.has(value) ? value : "none";
}

export function normalizeApiKeyQuotaInput(input = {}) {
  const quotaPeriod = normalizeQuotaPeriod(input.quotaPeriod);
  const quotaLimitTokens = quotaPeriod === "none" ? null : toPositiveInteger(input.quotaLimitTokens);
  const expiresAt = input.expiresAt === undefined ? undefined : toIso(input.expiresAt);

  return { quotaPeriod, quotaLimitTokens, expiresAt };
}

export function normalizeAllowedModels(value) {
  if (value === null || value === undefined) return null;
  if (!Array.isArray(value)) return null;

  return Array.from(new Set(
    value
      .filter((model) => typeof model === "string")
      .map((model) => model.trim())
      .filter(Boolean)
  ));
}

export function isApiKeyModelAllowed(apiKey, model) {
  if (!apiKey || apiKey.allowedModels === null) return true;
  const modelId = typeof model === "string" ? model.trim() : "";
  return Boolean(modelId && apiKey.allowedModels.includes(modelId));
}

export function getQuotaWindow(period, now = new Date()) {
  const quotaPeriod = normalizeQuotaPeriod(period);
  if (quotaPeriod === "none") {
    return { start: null, end: null };
  }

  const year = now.getFullYear();
  const month = now.getMonth();
  const date = now.getDate();
  let start;
  let end;

  if (quotaPeriod === "daily") {
    start = new Date(year, month, date, 0, 0, 0, 0);
    end = new Date(year, month, date + 1, 0, 0, 0, 0);
  } else if (quotaPeriod === "weekly") {
    const day = now.getDay();
    const daysSinceMonday = (day + 6) % 7;
    start = new Date(year, month, date - daysSinceMonday, 0, 0, 0, 0);
    end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 7, 0, 0, 0, 0);
  } else {
    start = new Date(year, month, 1, 0, 0, 0, 0);
    end = new Date(year, month + 1, 1, 0, 0, 0, 0);
  }

  return { start: start.toISOString(), end: end.toISOString() };
}

function normalizeQuotaState(row, now = new Date()) {
  const quotaPeriod = normalizeQuotaPeriod(row?.quotaPeriod);
  const quotaLimitTokens = quotaPeriod === "none" ? null : toPositiveInteger(row?.quotaLimitTokens);
  let quotaUsedTokens = Math.max(0, Number(row?.quotaUsedTokens || 0));
  let quotaPeriodStartedAt = row?.quotaPeriodStartedAt || null;
  let quotaPeriodEndsAt = row?.quotaPeriodEndsAt || null;
  let needsReset = false;

  if (quotaPeriod === "none") {
    quotaUsedTokens = 0;
    quotaPeriodStartedAt = null;
    quotaPeriodEndsAt = null;
  } else {
    const windowExpired = quotaPeriodEndsAt && new Date(quotaPeriodEndsAt).getTime() <= now.getTime();
    if (!quotaPeriodStartedAt || !quotaPeriodEndsAt || windowExpired) {
      const window = getQuotaWindow(quotaPeriod, now);
      quotaUsedTokens = 0;
      quotaPeriodStartedAt = window.start;
      quotaPeriodEndsAt = window.end;
      needsReset = true;
    }
  }

  return {
    quotaPeriod,
    quotaLimitTokens,
    quotaUsedTokens,
    quotaPeriodStartedAt,
    quotaPeriodEndsAt,
    needsReset,
  };
}

function statusForKey(row, quotaState, now = new Date()) {
  const isActive = row.isActive === 1 || row.isActive === true;
  const isExpired = Boolean(row.expiresAt && new Date(row.expiresAt).getTime() <= now.getTime());
  const isQuotaExceeded = Boolean(
    quotaState.quotaPeriod !== "none" &&
    quotaState.quotaLimitTokens !== null &&
    quotaState.quotaUsedTokens >= quotaState.quotaLimitTokens
  );

  if (!isActive) return { status: "paused", isExpired, isQuotaExceeded };
  if (isExpired) return { status: "expired", isExpired, isQuotaExceeded };
  if (isQuotaExceeded) return { status: "quota_exceeded", isExpired, isQuotaExceeded };
  return { status: "active", isExpired, isQuotaExceeded };
}

function applyQuotaReset(db, row, quotaState, now = new Date()) {
  if (!row?.id || !quotaState.needsReset) return;
  db.run(
    `UPDATE apiKeys
     SET quotaUsedTokens = 0, quotaPeriodStartedAt = ?, quotaPeriodEndsAt = ?, updatedAt = ?
     WHERE id = ?`,
    [quotaState.quotaPeriodStartedAt, quotaState.quotaPeriodEndsAt, now.toISOString(), row.id]
  );
}

function rowToKey(row, now = new Date()) {
  if (!row) return null;
  const quota = normalizeQuotaState(row, now);
  const status = statusForKey(row, quota, now);
  const quotaRemainingTokens = quota.quotaLimitTokens === null
    ? null
    : Math.max(0, quota.quotaLimitTokens - quota.quotaUsedTokens);
  const quotaPercentUsed = quota.quotaLimitTokens === null
    ? null
    : Math.min(100, Math.round((quota.quotaUsedTokens / quota.quotaLimitTokens) * 100));
  const allowedModels = normalizeAllowedModels(parseJson(row.allowedModels, null));

  return {
    id: row.id,
    key: row.key,
    name: row.name,
    machineId: row.machineId,
    isActive: row.isActive === 1 || row.isActive === true,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt || null,
    quotaLimitTokens: quota.quotaLimitTokens,
    quotaPeriod: quota.quotaPeriod,
    quotaUsedTokens: quota.quotaUsedTokens,
    quotaRemainingTokens,
    quotaPercentUsed,
    quotaPeriodStartedAt: quota.quotaPeriodStartedAt,
    quotaPeriodEndsAt: quota.quotaPeriodEndsAt,
    expiresAt: row.expiresAt || null,
    status: status.status,
    isExpired: status.isExpired,
    isQuotaExceeded: status.isQuotaExceeded,
    allowedModels,
    modelAccess: allowedModels === null ? "all" : "restricted",
    hasUsagePin: Boolean(row.usagePinHash),
    usagePinUpdatedAt: row.usagePinUpdatedAt || null,
  };
}

function rowToPublicUsage(row, now = new Date()) {
  const key = rowToKey(row, now);
  if (!key) return null;
  const { key: rawKey, machineId, ...safe } = key;
  return safe;
}

export async function getApiKeys() {
  const db = await getAdapter();
  const rows = db.all(`SELECT * FROM apiKeys ORDER BY createdAt ASC`);
  return rows.map((row) => rowToKey(row));
}

export async function getApiKeyById(id) {
  const db = await getAdapter();
  const row = db.get(`SELECT * FROM apiKeys WHERE id = ?`, [id]);
  return rowToKey(row);
}

export async function createApiKey(name, machineId, options = {}) {
  if (!machineId) throw new Error("machineId is required");
  const db = await getAdapter();
  const { generateApiKeyWithMachine } = await import("@/shared/utils/apiKey");
  const result = generateApiKeyWithMachine(machineId);
  const now = new Date();
  const quota = normalizeApiKeyQuotaInput(options);
  const allowedModels = normalizeAllowedModels(options.allowedModels);
  const usagePinHash = options.usagePin ? await bcrypt.hash(options.usagePin, 12) : null;
  const window = getQuotaWindow(quota.quotaPeriod, now);
  const apiKey = {
    id: uuidv4(),
    name,
    key: result.key,
    machineId,
    isActive: true,
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
    quotaLimitTokens: quota.quotaLimitTokens,
    quotaPeriod: quota.quotaPeriod,
    quotaUsedTokens: 0,
    quotaPeriodStartedAt: window.start,
    quotaPeriodEndsAt: window.end,
    expiresAt: quota.expiresAt ?? null,
    allowedModels,
    modelAccess: allowedModels === null ? "all" : "restricted",
    hasUsagePin: Boolean(usagePinHash),
    usagePinUpdatedAt: usagePinHash ? now.toISOString() : null,
  };
  db.run(
    `INSERT INTO apiKeys(
      id, key, name, machineId, isActive, createdAt, updatedAt,
      quotaLimitTokens, quotaPeriod, quotaUsedTokens, quotaPeriodStartedAt, quotaPeriodEndsAt, expiresAt,
      allowedModels, usagePinHash, usagePinUpdatedAt
    ) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      apiKey.id, apiKey.key, apiKey.name, apiKey.machineId, 1, apiKey.createdAt, apiKey.updatedAt,
      apiKey.quotaLimitTokens, apiKey.quotaPeriod, apiKey.quotaUsedTokens,
      apiKey.quotaPeriodStartedAt, apiKey.quotaPeriodEndsAt, apiKey.expiresAt,
      apiKey.allowedModels === null ? null : stringifyJson(apiKey.allowedModels),
      usagePinHash,
      apiKey.usagePinUpdatedAt,
    ]
  );
  return apiKey;
}

export async function updateApiKey(id, data) {
  const db = await getAdapter();
  const nextUsagePinHash = typeof data.usagePin === "string" && data.usagePin
    ? await bcrypt.hash(data.usagePin, 12)
    : undefined;
  let result = null;
  db.transaction(() => {
    const row = db.get(`SELECT * FROM apiKeys WHERE id = ?`, [id]);
    if (!row) return;

    const now = new Date();
    const nextPeriod = data.quotaPeriod !== undefined ? normalizeQuotaPeriod(data.quotaPeriod) : normalizeQuotaPeriod(row.quotaPeriod);
    const nextLimit = data.quotaLimitTokens !== undefined
      ? (nextPeriod === "none" ? null : toPositiveInteger(data.quotaLimitTokens))
      : (nextPeriod === "none" ? null : toPositiveInteger(row.quotaLimitTokens));
    const periodChanged = nextPeriod !== normalizeQuotaPeriod(row.quotaPeriod);
    const window = periodChanged || nextPeriod === "none"
      ? getQuotaWindow(nextPeriod, now)
      : {
          start: row.quotaPeriodStartedAt || getQuotaWindow(nextPeriod, now).start,
          end: row.quotaPeriodEndsAt || getQuotaWindow(nextPeriod, now).end,
        };
    const nextExpiresAt = data.expiresAt !== undefined ? toIso(data.expiresAt) : row.expiresAt;
    const nextAllowedModels = data.allowedModels !== undefined
      ? normalizeAllowedModels(data.allowedModels)
      : normalizeAllowedModels(parseJson(row.allowedModels, null));
    const quotaUsedTokens = nextPeriod === "none" ? 0 : Math.max(0, Number(row.quotaUsedTokens || 0));
    const usagePinHash = data.usagePin === null
      ? null
      : (nextUsagePinHash === undefined ? row.usagePinHash : nextUsagePinHash);
    const usagePinUpdatedAt = data.usagePin === undefined
      ? row.usagePinUpdatedAt
      : (usagePinHash ? now.toISOString() : null);

    db.run(
      `UPDATE apiKeys SET
        key = ?, name = ?, machineId = ?, isActive = ?, updatedAt = ?,
        quotaLimitTokens = ?, quotaPeriod = ?, quotaUsedTokens = ?,
        quotaPeriodStartedAt = ?, quotaPeriodEndsAt = ?, expiresAt = ?, allowedModels = ?,
        usagePinHash = ?, usagePinUpdatedAt = ?
       WHERE id = ?`,
      [
        data.key ?? row.key,
        data.name ?? row.name,
        data.machineId ?? row.machineId,
        data.isActive === undefined ? row.isActive : (data.isActive ? 1 : 0),
        now.toISOString(),
        nextLimit,
        nextPeriod,
        quotaUsedTokens,
        window.start,
        window.end,
        nextExpiresAt,
        nextAllowedModels === null ? null : stringifyJson(nextAllowedModels),
        usagePinHash,
        usagePinUpdatedAt,
        id,
      ]
    );
    result = rowToKey(db.get(`SELECT * FROM apiKeys WHERE id = ?`, [id]), now);
  });
  return result;
}

export async function resetApiKeyQuota(id) {
  const db = await getAdapter();
  let result = null;
  db.transaction(() => {
    const row = db.get(`SELECT * FROM apiKeys WHERE id = ?`, [id]);
    if (!row) return;
    const now = new Date();
    const period = normalizeQuotaPeriod(row.quotaPeriod);
    const window = getQuotaWindow(period, now);
    db.run(
      `UPDATE apiKeys
       SET quotaUsedTokens = 0, quotaPeriodStartedAt = ?, quotaPeriodEndsAt = ?, updatedAt = ?
       WHERE id = ?`,
      [window.start, window.end, now.toISOString(), id]
    );
    result = rowToKey(db.get(`SELECT * FROM apiKeys WHERE id = ?`, [id]), now);
  });
  return result;
}

export async function deleteApiKey(id) {
  const db = await getAdapter();
  const res = db.run(`DELETE FROM apiKeys WHERE id = ?`, [id]);
  return (res?.changes ?? 0) > 0;
}

export async function validateApiKeyStatus(key, options = {}) {
  if (!key) {
    return { valid: false, reason: "missing", httpStatus: 401, message: "Missing API key" };
  }

  const db = await getAdapter();
  const now = options.now || new Date();
  const row = db.get(`SELECT * FROM apiKeys WHERE key = ?`, [key]);
  if (!row) {
    return { valid: false, reason: "invalid", httpStatus: 401, message: "Invalid API key" };
  }

  const quota = normalizeQuotaState(row, now);
  if (options.resetExpiredPeriod !== false) {
    applyQuotaReset(db, row, quota, now);
  }
  const normalizedRow = quota.needsReset ? db.get(`SELECT * FROM apiKeys WHERE key = ?`, [key]) : row;
  const apiKey = rowToKey(normalizedRow, now);

  if (!apiKey.isActive) {
    return { valid: false, reason: "inactive", httpStatus: 403, message: "API key is inactive", key: apiKey };
  }
  if (apiKey.isExpired) {
    return { valid: false, reason: "expired", httpStatus: 403, message: "API key has expired", key: apiKey };
  }
  if (apiKey.isQuotaExceeded) {
    return { valid: false, reason: "quota_exceeded", httpStatus: 429, message: "API key quota exceeded", key: apiKey };
  }
  if (options.model && !isApiKeyModelAllowed(apiKey, options.model)) {
    return {
      valid: false,
      reason: "model_not_allowed",
      httpStatus: 403,
      message: `API key is not allowed to access model: ${options.model}`,
      key: apiKey,
    };
  }

  return { valid: true, reason: "ok", httpStatus: 200, message: "OK", key: apiKey };
}

export async function validateApiKey(key) {
  const result = await validateApiKeyStatus(key);
  return result.valid;
}

export async function incrementApiKeyUsage(apiKey, tokenCount, options = {}) {
  const amount = Math.max(0, Math.floor(Number(tokenCount || 0)));
  if (!apiKey || amount <= 0) return null;

  const db = await getAdapter();
  let result = null;
  db.transaction(() => {
    const row = db.get(`SELECT * FROM apiKeys WHERE key = ?`, [apiKey]);
    if (!row) return;

    const now = options.now || new Date();
    const quota = normalizeQuotaState(row, now);
    const nextUsed = quota.quotaPeriod === "none" ? 0 : quota.quotaUsedTokens + amount;

    db.run(
      `UPDATE apiKeys
       SET quotaUsedTokens = ?, quotaPeriodStartedAt = ?, quotaPeriodEndsAt = ?, updatedAt = ?
       WHERE id = ?`,
      [nextUsed, quota.quotaPeriodStartedAt, quota.quotaPeriodEndsAt, now.toISOString(), row.id]
    );

    result = rowToKey(db.get(`SELECT * FROM apiKeys WHERE id = ?`, [row.id]), now);
  });
  return result;
}

export async function getApiKeyUsageByKey(apiKey) {
  if (!apiKey) return null;
  const db = await getAdapter();
  const now = new Date();
  const row = db.get(`SELECT * FROM apiKeys WHERE key = ?`, [apiKey]);
  if (!row) return null;
  const quota = normalizeQuotaState(row, now);
  applyQuotaReset(db, row, quota, now);
  const normalizedRow = quota.needsReset ? db.get(`SELECT * FROM apiKeys WHERE key = ?`, [apiKey]) : row;
  return rowToPublicUsage(normalizedRow, now);
}

export async function authenticateApiKeyUsage(name, pin) {
  if (typeof name !== "string" || typeof pin !== "string" || !name.trim() || !pin) return null;
  const db = await getAdapter();
  const rows = db.all(
    `SELECT * FROM apiKeys
     WHERE name = ? COLLATE NOCASE AND usagePinHash IS NOT NULL
     ORDER BY createdAt ASC`,
    [name.trim()]
  );

  for (const row of rows) {
    if (await bcrypt.compare(pin, row.usagePinHash)) {
      return rowToKey(row);
    }
  }
  return null;
}
