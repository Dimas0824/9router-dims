import { getAdapter } from "../driver.js";
import { parseJson } from "../helpers/jsonCol.js";
import { getProviderConnections } from "./connectionsRepo.js";
import { getApiKeys } from "./apiKeysRepo.js";
import { getProviderNodes } from "./nodesRepo.js";

export const USAGE_PERIODS = new Set(["today", "24h", "7d", "30d", "60d", "all"]);
export const USAGE_METRICS = new Set(["tokens", "cost", "requests"]);
export const USAGE_BREAKDOWN_GROUPS = new Set(["provider", "model", "account", "apiKey", "endpoint", "status"]);

const PERIOD_DAYS = { "7d": 7, "30d": 30, "60d": 60 };
const SENSITIVE_KEY_RE = /(authorization|cookie|x-api-key|api-key|apikey|access[_-]?token|refresh[_-]?token|id[_-]?token|client[_-]?secret|secret|password|bearer|token)/i;

function clampInt(value, fallback, min, max) {
  const parsed = parseInt(value, 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

function maskApiKey(key) {
  if (!key || typeof key !== "string") return null;
  if (key.length <= 8) return `${key.charAt(0)}***`;
  return `${key.slice(0, 8)}***`;
}

function isOkStatus(status) {
  if (!status) return true;
  const s = String(status).toLowerCase();
  return s === "ok" || s === "success" || s === "completed" || s === "done";
}

function toIsoDateTime(value) {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function getDateKey(date) {
  const d = date instanceof Date ? date : new Date(date);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function getPeriodRange(period) {
  const now = new Date();
  if (period === "all") return { start: null, end: now };
  if (period === "today") {
    const start = new Date(now);
    start.setHours(0, 0, 0, 0);
    return { start, end: now };
  }
  if (period === "24h") {
    return { start: new Date(now.getTime() - 24 * 60 * 60 * 1000), end: now };
  }
  const days = PERIOD_DAYS[period] || 7;
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - days + 1);
  return { start, end: now };
}

function buildHistoryWhere(period) {
  const { start } = getPeriodRange(period);
  if (!start) return { where: "", params: [] };
  return { where: "WHERE timestamp >= ?", params: [start.toISOString()] };
}

function buildRequestWhere(filter) {
  const conds = [];
  const params = [];

  if (filter.provider) { conds.push("provider = ?"); params.push(filter.provider); }
  if (filter.model) { conds.push("model = ?"); params.push(filter.model); }
  if (filter.connectionId) { conds.push("connectionId = ?"); params.push(filter.connectionId); }
  if (filter.status) { conds.push("status = ?"); params.push(filter.status); }

  const start = toIsoDateTime(filter.startDate);
  const end = toIsoDateTime(filter.endDate);
  if (start) { conds.push("timestamp >= ?"); params.push(start); }
  if (end) { conds.push("timestamp <= ?"); params.push(end); }

  return { where: conds.length ? `WHERE ${conds.join(" AND ")}` : "", params };
}

async function getLookupMaps() {
  const [connectionsResult, keysResult, nodesResult] = await Promise.allSettled([
    getProviderConnections(),
    getApiKeys(),
    getProviderNodes(),
  ]);

  const accountNames = {};
  for (const c of connectionsResult.status === "fulfilled" ? connectionsResult.value : []) {
    accountNames[c.id] = c.name || c.email || c.id;
  }

  const apiKeys = {};
  for (const k of keysResult.status === "fulfilled" ? keysResult.value : []) {
    apiKeys[k.key] = { id: k.id, name: k.name || maskApiKey(k.key), createdAt: k.createdAt };
  }

  const providerNames = {};
  for (const n of nodesResult.status === "fulfilled" ? nodesResult.value : []) {
    if (n.id && n.name) providerNames[n.id] = n.name;
  }

  return { accountNames, apiKeys, providerNames };
}

function rowToUsage(row) {
  const tokens = parseJson(row.tokens, {}) || {};
  const promptTokens = row.promptTokens ?? tokens.prompt_tokens ?? tokens.input_tokens ?? 0;
  const completionTokens = row.completionTokens ?? tokens.completion_tokens ?? tokens.output_tokens ?? 0;
  const cachedTokens = tokens.cached_tokens || tokens.cache_read_input_tokens || 0;

  return {
    id: row.id,
    timestamp: row.timestamp,
    provider: row.provider || "unknown",
    model: row.model || "unknown",
    connectionId: row.connectionId || null,
    apiKey: row.apiKey || null,
    endpoint: row.endpoint || "Unknown",
    status: row.status || "ok",
    promptTokens,
    completionTokens,
    cachedTokens,
    totalTokens: promptTokens + completionTokens,
    cost: row.cost || 0,
    error: isOkStatus(row.status) ? 0 : 1,
  };
}

function addMetric(target, entry) {
  target.requests += 1;
  target.promptTokens += entry.promptTokens;
  target.completionTokens += entry.completionTokens;
  target.cachedTokens += entry.cachedTokens;
  target.totalTokens += entry.totalTokens;
  target.cost += entry.cost;
  target.errors += entry.error;
  if (!target.lastUsed || new Date(entry.timestamp) > new Date(target.lastUsed)) {
    target.lastUsed = entry.timestamp;
  }
}

function emptyMetric(seed = {}) {
  return {
    ...seed,
    requests: 0,
    promptTokens: 0,
    completionTokens: 0,
    cachedTokens: 0,
    totalTokens: 0,
    cost: 0,
    errors: 0,
    errorRate: 0,
    lastUsed: null,
  };
}

function finalizeMetric(item) {
  return {
    ...item,
    errorRate: item.requests > 0 ? item.errors / item.requests : 0,
  };
}

function getGroupIdentity(entry, groupBy, maps) {
  if (groupBy === "provider") {
    return {
      id: entry.provider,
      label: maps.providerNames[entry.provider] || entry.provider,
      provider: entry.provider,
      secondary: "Provider",
    };
  }

  if (groupBy === "model") {
    return {
      id: `${entry.provider}|${entry.model}`,
      label: entry.model,
      provider: entry.provider,
      model: entry.model,
      secondary: maps.providerNames[entry.provider] || entry.provider,
    };
  }

  if (groupBy === "account") {
    const accountName = entry.connectionId ? maps.accountNames[entry.connectionId] || entry.connectionId : "No account";
    return {
      id: entry.connectionId || "no-account",
      label: accountName,
      provider: entry.provider,
      accountName,
      connectionId: entry.connectionId,
      secondary: maps.providerNames[entry.provider] || entry.provider,
    };
  }

  if (groupBy === "apiKey") {
    const keyInfo = entry.apiKey ? maps.apiKeys[entry.apiKey] : null;
    const label = keyInfo?.name || maskApiKey(entry.apiKey) || "Local (No API Key)";
    return {
      id: entry.apiKey || "local-no-key",
      label,
      provider: entry.provider,
      apiKeyMasked: maskApiKey(entry.apiKey),
      keyName: label,
      secondary: entry.apiKey ? "API key" : "Local request",
    };
  }

  if (groupBy === "endpoint") {
    return {
      id: entry.endpoint,
      label: entry.endpoint,
      endpoint: entry.endpoint,
      secondary: "Endpoint",
    };
  }

  const status = entry.status || "ok";
  return {
    id: status,
    label: status,
    status,
    secondary: isOkStatus(status) ? "Successful" : "Failed",
  };
}

function buildBreakdown(entries, groupBy, maps) {
  const groups = new Map();

  for (const entry of entries) {
    const identity = getGroupIdentity(entry, groupBy, maps);
    if (!groups.has(identity.id)) {
      groups.set(identity.id, emptyMetric({ ...identity, groupBy }));
    }
    addMetric(groups.get(identity.id), entry);
  }

  return [...groups.values()]
    .map(finalizeMetric)
    .sort((a, b) => b.totalTokens - a.totalTokens || b.requests - a.requests || String(a.label).localeCompare(String(b.label)));
}

function buildSeries(entries, period, metric) {
  const metricKey = metric === "cost" ? "cost" : metric === "requests" ? "requests" : "totalTokens";

  if (period === "today" || period === "24h") {
    const { start } = getPeriodRange(period);
    const startMs = start.getTime();
    const buckets = Array.from({ length: 24 }, (_, index) => {
      const bucketStart = new Date(startMs + index * 60 * 60 * 1000);
      return emptyMetric({
        label: bucketStart.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: false }),
        timestamp: bucketStart.toISOString(),
      });
    });

    for (const entry of entries) {
      const idx = Math.floor((new Date(entry.timestamp).getTime() - startMs) / (60 * 60 * 1000));
      if (idx >= 0 && idx < buckets.length) addMetric(buckets[idx], entry);
    }

    return buckets.map((b) => ({ ...finalizeMetric(b), value: b[metricKey] || 0 }));
  }

  const dayMap = new Map();
  if (period === "all") {
    for (const entry of entries) {
      const key = getDateKey(entry.timestamp);
      if (!dayMap.has(key)) {
        dayMap.set(key, emptyMetric({ label: key, timestamp: new Date(`${key}T00:00:00`).toISOString() }));
      }
      addMetric(dayMap.get(key), entry);
    }
  } else {
    const days = PERIOD_DAYS[period] || 7;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(d.getDate() - i);
      const key = getDateKey(d);
      dayMap.set(key, emptyMetric({
        label: d.toLocaleDateString("en-US", { month: "short", day: "numeric" }),
        timestamp: d.toISOString(),
      }));
    }
    for (const entry of entries) {
      const key = getDateKey(entry.timestamp);
      if (dayMap.has(key)) addMetric(dayMap.get(key), entry);
    }
  }

  return [...dayMap.values()]
    .map((b) => ({ ...finalizeMetric(b), value: b[metricKey] || 0 }))
    .sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));
}

function redactSensitive(value, depth = 0) {
  if (depth > 12) return "[Max depth]";
  if (Array.isArray(value)) return value.map((item) => redactSensitive(item, depth + 1));
  if (!value || typeof value !== "object") return value;

  const out = {};
  for (const [key, nested] of Object.entries(value)) {
    out[key] = SENSITIVE_KEY_RE.test(key) ? "[REDACTED]" : redactSensitive(nested, depth + 1);
  }
  return out;
}

export function redactRequestDetail(detail) {
  return redactSensitive(detail || {});
}

export async function getUsageAnalytics({ period = "7d", metric = "tokens" } = {}) {
  if (!USAGE_PERIODS.has(period)) throw new Error("invalid_period");
  if (!USAGE_METRICS.has(metric)) throw new Error("invalid_metric");

  const db = await getAdapter();
  const maps = await getLookupMaps();
  const { where, params } = buildHistoryWhere(period);
  const rows = db.all(
    `SELECT id, timestamp, provider, model, connectionId, apiKey, endpoint, promptTokens, completionTokens, cost, status, tokens
     FROM usageHistory ${where} ORDER BY timestamp ASC`,
    params,
  );
  const entries = rows.map(rowToUsage);

  const summary = finalizeMetric(entries.reduce((acc, entry) => {
    addMetric(acc, entry);
    return acc;
  }, emptyMetric()));
  summary.avgTokensPerRequest = summary.requests > 0 ? summary.totalTokens / summary.requests : 0;
  summary.period = period;
  summary.metric = metric;

  const providerRows = buildBreakdown(entries, "provider", maps);
  const modelRows = buildBreakdown(entries, "model", maps);
  const accountRows = buildBreakdown(entries, "account", maps);

  return {
    summary,
    series: buildSeries(entries, period, metric),
    topProviders: providerRows.slice(0, 6),
    topModels: modelRows.slice(0, 8),
    topAccounts: accountRows.slice(0, 6),
    recentRequests: entries.slice(-20).reverse(),
  };
}

export async function getUsageBreakdown({ period = "7d", groupBy = "provider" } = {}) {
  if (!USAGE_PERIODS.has(period)) throw new Error("invalid_period");
  if (!USAGE_BREAKDOWN_GROUPS.has(groupBy)) throw new Error("invalid_group");

  const db = await getAdapter();
  const maps = await getLookupMaps();
  const { where, params } = buildHistoryWhere(period);
  const rows = db.all(
    `SELECT id, timestamp, provider, model, connectionId, apiKey, endpoint, promptTokens, completionTokens, cost, status, tokens
     FROM usageHistory ${where} ORDER BY timestamp ASC`,
    params,
  );
  return { period, groupBy, rows: buildBreakdown(rows.map(rowToUsage), groupBy, maps) };
}

export async function getUsageAnalyticsRequests(filter = {}) {
  const page = clampInt(filter.page, 1, 1, 1000000);
  const pageSize = clampInt(filter.pageSize, 50, 1, 100);
  const db = await getAdapter();
  const { where, params } = buildRequestWhere(filter);
  const totalItems = db.get(`SELECT COUNT(*) AS c FROM requestDetails ${where}`, params)?.c || 0;
  const offset = (page - 1) * pageSize;
  const rows = db.all(
    `SELECT id, timestamp, provider, model, connectionId, status, data
     FROM requestDetails ${where}
     ORDER BY timestamp DESC LIMIT ? OFFSET ?`,
    [...params, pageSize, offset],
  );

  const details = rows.map((row) => {
    const data = redactRequestDetail(parseJson(row.data, {}));
    const tokens = data.tokens || {};
    const promptTokens = tokens.prompt_tokens || tokens.input_tokens || 0;
    const completionTokens = tokens.completion_tokens || tokens.output_tokens || 0;
    const cachedTokens = tokens.cached_tokens || tokens.cache_read_input_tokens || 0;
    return {
      id: row.id,
      timestamp: row.timestamp,
      provider: row.provider || data.provider || "unknown",
      model: row.model || data.model || "unknown",
      connectionId: row.connectionId || data.connectionId || null,
      status: row.status || data.status || "ok",
      promptTokens,
      completionTokens,
      cachedTokens,
      totalTokens: promptTokens + completionTokens,
      latency: data.latency || {},
      detail: data,
    };
  });

  const totalPages = Math.ceil(totalItems / pageSize);
  return {
    details,
    pagination: {
      page,
      pageSize,
      totalItems,
      totalPages,
      hasNext: page < totalPages,
      hasPrev: page > 1,
    },
  };
}

function csvCell(value) {
  const str = value == null ? "" : String(value);
  return /[",\n\r]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
}

export async function getUsageAnalyticsExport({ period = "7d", format = "json" } = {}) {
  const analytics = await getUsageAnalytics({ period, metric: "tokens" });
  const breakdowns = {};
  for (const groupBy of USAGE_BREAKDOWN_GROUPS) {
    breakdowns[groupBy] = (await getUsageBreakdown({ period, groupBy })).rows;
  }

  if (format === "json") return { analytics, breakdowns };
  if (format !== "csv") throw new Error("invalid_format");

  const headers = ["groupBy", "label", "secondary", "requests", "promptTokens", "completionTokens", "cachedTokens", "totalTokens", "cost", "errors", "errorRate", "lastUsed"];
  const lines = [headers.join(",")];
  for (const [groupBy, rows] of Object.entries(breakdowns)) {
    for (const row of rows) {
      lines.push(headers.map((key) => csvCell(key === "groupBy" ? groupBy : row[key])).join(","));
    }
  }
  return lines.join("\n");
}
