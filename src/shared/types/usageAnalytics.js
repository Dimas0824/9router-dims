export const USAGE_PERIOD_OPTIONS = [
  { value: "today", label: "Today" },
  { value: "24h", label: "24h" },
  { value: "7d", label: "7D" },
  { value: "30d", label: "30D" },
  { value: "60d", label: "60D" },
  { value: "all", label: "All" },
];

export const USAGE_METRIC_OPTIONS = [
  { value: "tokens", label: "Tokens" },
  { value: "cost", label: "Cost" },
  { value: "requests", label: "Requests" },
];

export const USAGE_BREAKDOWN_OPTIONS = [
  { value: "provider", label: "Provider" },
  { value: "model", label: "Model" },
  { value: "account", label: "Account" },
  { value: "apiKey", label: "API Key" },
  { value: "endpoint", label: "Endpoint" },
  { value: "status", label: "Status" },
];

/**
 * @typedef {"today"|"24h"|"7d"|"30d"|"60d"|"all"} UsagePeriod
 * @typedef {"tokens"|"cost"|"requests"} UsageMetric
 * @typedef {"provider"|"model"|"account"|"apiKey"|"endpoint"|"status"} UsageBreakdownGroup
 *
 * @typedef {object} UsageAnalyticsSummary
 * @property {number} requests
 * @property {number} promptTokens
 * @property {number} completionTokens
 * @property {number} cachedTokens
 * @property {number} totalTokens
 * @property {number} cost
 * @property {number} errors
 * @property {number} errorRate
 * @property {number} avgTokensPerRequest
 *
 * @typedef {object} UsageSeriesPoint
 * @property {string} label
 * @property {string} timestamp
 * @property {number} value
 * @property {number} requests
 * @property {number} totalTokens
 * @property {number} cost
 *
 * @typedef {object} UsageBreakdownRow
 * @property {string} id
 * @property {string} label
 * @property {string} groupBy
 * @property {number} requests
 * @property {number} totalTokens
 * @property {number} cost
 * @property {number} errorRate
 *
 * @typedef {object} UsageRequestLogRow
 * @property {string} id
 * @property {string} timestamp
 * @property {string} provider
 * @property {string} model
 * @property {string} status
 * @property {number} totalTokens
 * @property {object} detail
 */
