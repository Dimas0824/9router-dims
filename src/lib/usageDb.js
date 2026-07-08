// Shim → re-export from new SQLite-based DB layer (src/lib/db/)
export {
  statsEmitter, trackPendingRequest, getActiveRequests,
  saveRequestUsage, getUsageHistory, getUsageStats, getChartData,
  appendRequestLog, getRecentLogs,
  saveRequestDetail, getRequestDetails, getRequestDetailById,
  USAGE_PERIODS, USAGE_METRICS, USAGE_BREAKDOWN_GROUPS,
  getUsageAnalytics, getUsageBreakdown,
  getUsageAnalyticsRequests, getUsageAnalyticsExport,
  redactRequestDetail,
} from "@/lib/db/index.js";
