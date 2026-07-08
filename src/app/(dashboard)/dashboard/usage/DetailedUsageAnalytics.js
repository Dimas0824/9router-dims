"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import Card from "@/shared/components/Card";
import Button from "@/shared/components/Button";
import Drawer from "@/shared/components/Drawer";
import Pagination from "@/shared/components/Pagination";
import SegmentedControl from "@/shared/components/SegmentedControl";
import { cn } from "@/shared/utils/cn";
import {
  USAGE_BREAKDOWN_OPTIONS,
  USAGE_METRIC_OPTIONS,
  USAGE_PERIOD_OPTIONS,
} from "@/shared/types/usageAnalytics";
import {
  fetchUsageAnalytics,
  fetchUsageBreakdown,
  fetchUsageRequests,
  getUsageExportUrl,
} from "./usageAnalyticsApi";

const BREAKDOWN_LABEL = Object.fromEntries(USAGE_BREAKDOWN_OPTIONS.map((item) => [item.value, item.label]));
const METRIC_LABEL = Object.fromEntries(USAGE_METRIC_OPTIONS.map((item) => [item.value, item.label]));
const PROVIDER_COLORS = ["#6366f1", "#14b8a6", "#f59e0b", "#ef4444", "#8b5cf6", "#22c55e"];

function useStoredValue(key, initialValue) {
  const [value, setValue] = useState(initialValue);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(key);
      if (saved) setValue(JSON.parse(saved));
    } catch {}
  }, [key]);

  const setStoredValue = useCallback((nextValue) => {
    setValue(nextValue);
    try {
      window.localStorage.setItem(key, JSON.stringify(nextValue));
    } catch {}
  }, [key]);

  return [value, setStoredValue];
}

function formatCount(value) {
  return new Intl.NumberFormat("en-US").format(Math.round(value || 0));
}

function formatCompact(value) {
  return new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(value || 0);
}

function formatCost(value) {
  return `$${(value || 0).toFixed(value && value < 1 ? 4 : 2)}`;
}

function formatPercent(value) {
  return `${Math.round((value || 0) * 1000) / 10}%`;
}

function formatMetric(value, metric) {
  if (metric === "cost") return formatCost(value);
  if (metric === "requests") return formatCount(value);
  return `${formatCompact(value)} tokens`;
}

function formatTime(value) {
  if (!value) return "Never";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Never";
  return date.toLocaleString();
}

function SummaryCard({ label, value, sublabel, tone = "" }) {
  return (
    <Card padding="sm" className="min-w-0">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="truncate text-xs font-semibold uppercase tracking-wide text-text-muted">{label}</div>
          <div className={cn("mt-1 truncate text-2xl font-bold tabular-nums text-text-main", tone)}>{value}</div>
        </div>
        {sublabel && <div className="max-w-[120px] text-right text-xs text-text-muted">{sublabel}</div>}
      </div>
    </Card>
  );
}

function TrafficStrip({ rows = [] }) {
  const total = rows.reduce((sum, row) => sum + (row.totalTokens || 0), 0);
  if (!total) return null;

  return (
    <div className="overflow-hidden rounded-lg border border-border bg-bg-subtle">
      <div className="flex h-3 w-full">
        {rows.slice(0, 6).map((row, index) => (
          <div
            key={row.id || row.label}
            title={`${row.label}: ${formatCompact(row.totalTokens)} tokens`}
            style={{ width: `${Math.max(4, (row.totalTokens / total) * 100)}%`, backgroundColor: PROVIDER_COLORS[index % PROVIDER_COLORS.length] }}
          />
        ))}
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 px-3 py-2 text-xs text-text-muted">
        {rows.slice(0, 4).map((row, index) => (
          <span key={row.id || row.label} className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: PROVIDER_COLORS[index % PROVIDER_COLORS.length] }} />
            <span className="max-w-[180px] truncate">{row.label}</span>
            <span className="font-mono">{formatPercent(row.totalTokens / total)}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

function AnalyticsChart({ data = [], metric }) {
  const hasData = data.some((point) => point.value > 0);

  return (
    <Card padding="sm" className="min-w-0">
      <div className="mb-3 flex items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold text-text-main">Usage trend</h2>
          <p className="text-sm text-text-muted">Grouped by the selected period and metric.</p>
        </div>
      </div>
      {!hasData ? (
        <div className="flex h-[260px] items-center justify-center text-sm text-text-muted">No usage recorded for this period.</div>
      ) : (
        <ResponsiveContainer width="100%" height={260}>
          <AreaChart data={data} margin={{ top: 6, right: 12, left: 0, bottom: 0 }}>
            <defs>
              <linearGradient id="usageAnalyticsFill" x1="0" x2="0" y1="0" y2="1">
                <stop offset="5%" stopColor="#6366f1" stopOpacity={0.28} />
                <stop offset="95%" stopColor="#6366f1" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.12} />
            <XAxis dataKey="label" tick={{ fontSize: 11, fill: "currentColor", fillOpacity: 0.55 }} tickLine={false} axisLine={false} />
            <YAxis tick={{ fontSize: 11, fill: "currentColor", fillOpacity: 0.55 }} tickFormatter={(value) => formatMetric(value, metric)} tickLine={false} axisLine={false} width={76} />
            <Tooltip
              contentStyle={{
                backgroundColor: "var(--color-bg)",
                border: "1px solid var(--color-border)",
                borderRadius: "8px",
                fontSize: "12px",
              }}
              formatter={(value) => [formatMetric(value, metric), METRIC_LABEL[metric] || metric]}
              labelFormatter={(label) => `Bucket: ${label}`}
            />
            <Area type="monotone" dataKey="value" stroke="#6366f1" strokeWidth={2} fill="url(#usageAnalyticsFill)" dot={false} activeDot={{ r: 4 }} />
          </AreaChart>
        </ResponsiveContainer>
      )}
    </Card>
  );
}

function sortRows(rows, sort) {
  return [...(rows || [])].sort((a, b) => {
    const aVal = a[sort.field];
    const bVal = b[sort.field];
    if (typeof aVal === "string" || typeof bVal === "string") {
      return sort.direction === "asc"
        ? String(aVal || "").localeCompare(String(bVal || ""))
        : String(bVal || "").localeCompare(String(aVal || ""));
    }
    return sort.direction === "asc" ? (aVal || 0) - (bVal || 0) : (bVal || 0) - (aVal || 0);
  });
}

function BreakdownTable({ groupBy, rows, sort, onSort }) {
  const sortedRows = useMemo(() => sortRows(rows, sort), [rows, sort]);
  const headers = [
    ["label", BREAKDOWN_LABEL[groupBy] || "Group"],
    ["secondary", "Context"],
    ["requests", "Requests"],
    ["totalTokens", "Tokens"],
    ["cost", "Cost"],
    ["errorRate", "Errors"],
    ["lastUsed", "Last used"],
  ];

  return (
    <Card padding="none" className="overflow-hidden">
      <div className="flex items-center justify-between border-b border-border px-4 py-3">
        <div>
          <h2 className="font-semibold text-text-main">Breakdown</h2>
          <p className="text-sm text-text-muted">Sort by token, cost, request, status, or last activity.</p>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[920px] text-left text-sm">
          <thead className="bg-bg-subtle/60 text-xs uppercase text-text-muted">
            <tr>
              {headers.map(([field, label]) => (
                <th key={field} className="px-4 py-3">
                  <button
                    type="button"
                    onClick={() => onSort(field)}
                    className="inline-flex items-center gap-1 font-semibold"
                  >
                    {label}
                    <span className={cn("material-symbols-outlined text-[16px]", sort.field === field ? "opacity-100" : "opacity-20")}>
                      {sort.field === field && sort.direction === "asc" ? "arrow_upward" : "arrow_downward"}
                    </span>
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {sortedRows.length === 0 ? (
              <tr>
                <td colSpan={headers.length} className="px-4 py-8 text-center text-text-muted">No breakdown data for this period.</td>
              </tr>
            ) : sortedRows.map((row) => (
              <tr key={row.id} className="hover:bg-bg-subtle/40">
                <td className="max-w-[280px] truncate px-4 py-3 font-medium text-text-main" title={row.label}>{row.label}</td>
                <td className="max-w-[220px] truncate px-4 py-3 text-text-muted" title={row.secondary || row.provider || ""}>{row.secondary || row.provider || "-"}</td>
                <td className="px-4 py-3 font-mono tabular-nums">{formatCount(row.requests)}</td>
                <td className="px-4 py-3 font-mono tabular-nums">{formatCompact(row.totalTokens)}</td>
                <td className="px-4 py-3 font-mono tabular-nums text-warning">{formatCost(row.cost)}</td>
                <td className={cn("px-4 py-3 font-mono tabular-nums", row.errorRate > 0 ? "text-error" : "text-text-muted")}>{formatPercent(row.errorRate)}</td>
                <td className="whitespace-nowrap px-4 py-3 text-text-muted">{formatTime(row.lastUsed)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function RequestDrawer({ request, open, onClose }) {
  return (
    <Drawer isOpen={open} onClose={onClose} title="Request detail" width="lg">
      {!request ? null : (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
            <div><span className="text-text-muted">ID:</span> <span className="break-all font-mono">{request.id}</span></div>
            <div><span className="text-text-muted">Time:</span> {formatTime(request.timestamp)}</div>
            <div><span className="text-text-muted">Provider:</span> {request.provider}</div>
            <div><span className="text-text-muted">Model:</span> <span className="font-mono">{request.model}</span></div>
            <div><span className="text-text-muted">Status:</span> {request.status}</div>
            <div><span className="text-text-muted">Tokens:</span> {formatCount(request.totalTokens)}</div>
          </div>
          <pre className="max-h-[70vh] overflow-auto rounded-lg border border-border bg-bg-subtle p-4 text-xs text-text-main">
            {JSON.stringify(request.detail, null, 2)}
          </pre>
        </div>
      )}
    </Drawer>
  );
}

function RequestLog({ requests, pagination, filters, setFilters, onPageChange, onPageSizeChange, onOpen, loading }) {
  return (
    <Card padding="none" className="overflow-hidden">
      <div className="border-b border-border p-4">
        <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-semibold text-text-main">Request drilldown</h2>
            <p className="text-sm text-text-muted">Only available when observability request details are enabled.</p>
          </div>
          <Button
            variant="ghost"
            onClick={() => setFilters({ provider: "", model: "", status: "", startDate: "", endDate: "" })}
          >
            Clear filters
          </Button>
        </div>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-5">
          {["provider", "model", "status"].map((field) => (
            <input
              key={field}
              value={filters[field]}
              onChange={(event) => setFilters({ ...filters, [field]: event.target.value })}
              placeholder={field === "apiKey" ? "API key" : field.charAt(0).toUpperCase() + field.slice(1)}
              className="h-9 rounded-lg border border-border bg-surface px-3 text-sm text-text-main outline-none focus:ring-2 focus:ring-primary/30"
            />
          ))}
          <input
            type="datetime-local"
            value={filters.startDate}
            onChange={(event) => setFilters({ ...filters, startDate: event.target.value })}
            className="h-9 rounded-lg border border-border bg-surface px-3 text-sm text-text-main outline-none focus:ring-2 focus:ring-primary/30"
          />
          <input
            type="datetime-local"
            value={filters.endDate}
            onChange={(event) => setFilters({ ...filters, endDate: event.target.value })}
            className="h-9 rounded-lg border border-border bg-surface px-3 text-sm text-text-main outline-none focus:ring-2 focus:ring-primary/30"
          />
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[920px] text-left text-sm">
          <thead className="bg-bg-subtle/60 text-xs uppercase text-text-muted">
            <tr>
              <th className="px-4 py-3">Time</th>
              <th className="px-4 py-3">Provider</th>
              <th className="px-4 py-3">Model</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Input</th>
              <th className="px-4 py-3 text-right">Cached</th>
              <th className="px-4 py-3 text-right">Output</th>
              <th className="px-4 py-3 text-center">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {loading ? (
              <tr>
                <td colSpan={8} className="px-4 py-8 text-center text-text-muted">Loading request details...</td>
              </tr>
            ) : !requests.length ? (
              <tr>
                <td colSpan={8} className="px-4 py-8 text-center text-text-muted">No request details found. Aggregated usage above still comes from usage history.</td>
              </tr>
            ) : requests.map((request) => (
              <tr key={request.id} className="hover:bg-bg-subtle/40">
                <td className="whitespace-nowrap px-4 py-3 text-text-muted">{formatTime(request.timestamp)}</td>
                <td className="max-w-[160px] truncate px-4 py-3">{request.provider}</td>
                <td className="max-w-[260px] truncate px-4 py-3 font-mono">{request.model}</td>
                <td className={cn("px-4 py-3", request.status === "ok" || request.status === "success" ? "text-success" : "text-error")}>{request.status}</td>
                <td className="px-4 py-3 text-right font-mono">{formatCount(request.promptTokens)}</td>
                <td className="px-4 py-3 text-right font-mono">{request.cachedTokens ? formatCount(request.cachedTokens) : "-"}</td>
                <td className="px-4 py-3 text-right font-mono">{formatCount(request.completionTokens)}</td>
                <td className="px-4 py-3 text-center">
                  <Button variant="outline" size="sm" onClick={() => onOpen(request)}>Detail</Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {pagination.totalItems > 0 && (
        <div className="border-t border-border">
          <Pagination
            currentPage={pagination.page}
            pageSize={pagination.pageSize}
            totalItems={pagination.totalItems}
            onPageChange={onPageChange}
            onPageSizeChange={onPageSizeChange}
          />
        </div>
      )}
    </Card>
  );
}

export default function DetailedUsageAnalytics() {
  const [period, setPeriod] = useStoredValue("usage-analytics:period", "7d");
  const [metric, setMetric] = useStoredValue("usage-analytics:metric", "tokens");
  const [groupBy, setGroupBy] = useStoredValue("usage-analytics:groupBy", "provider");
  const [sort, setSort] = useStoredValue("usage-analytics:sort", { field: "totalTokens", direction: "desc" });
  const [pageSize, setPageSize] = useStoredValue("usage-analytics:pageSize", 50);
  const [analytics, setAnalytics] = useState(null);
  const [breakdown, setBreakdown] = useState({ rows: [] });
  const [requests, setRequests] = useState({ details: [], pagination: { page: 1, pageSize, totalItems: 0, totalPages: 0 } });
  const [filters, setFilters] = useState({ provider: "", model: "", status: "", startDate: "", endDate: "" });
  const [requestsPage, setRequestsPage] = useState(1);
  const [selectedRequest, setSelectedRequest] = useState(null);
  const [loading, setLoading] = useState(true);
  const [requestLoading, setRequestLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError("");
    Promise.all([
      fetchUsageAnalytics({ period, metric }),
      fetchUsageBreakdown({ period, groupBy }),
    ]).then(([analyticsData, breakdownData]) => {
      if (cancelled) return;
      setAnalytics(analyticsData);
      setBreakdown(breakdownData);
    }).catch((err) => {
      if (!cancelled) setError(err.message || "Failed to load usage analytics.");
    }).finally(() => {
      if (!cancelled) setLoading(false);
    });
    return () => { cancelled = true; };
  }, [period, metric, groupBy]);

  useEffect(() => {
    let cancelled = false;
    setRequestLoading(true);
    fetchUsageRequests({ ...filters, page: requestsPage, pageSize })
      .then((data) => {
        if (!cancelled) setRequests(data);
      })
      .catch(() => {
        if (!cancelled) setRequests({ details: [], pagination: { page: 1, pageSize, totalItems: 0, totalPages: 0 } });
      })
      .finally(() => {
        if (!cancelled) setRequestLoading(false);
      });
    return () => { cancelled = true; };
  }, [filters, requestsPage, pageSize]);

  const summary = analytics?.summary || {};
  const toggleSort = useCallback((field) => {
    setSort(sort.field === field
      ? { field, direction: sort.direction === "asc" ? "desc" : "asc" }
      : { field, direction: "desc" });
  }, [setSort, sort]);

  const changePageSize = useCallback((nextPageSize) => {
    setPageSize(nextPageSize);
    setRequestsPage(1);
  }, [setPageSize]);

  return (
    <div className="flex min-w-0 flex-col gap-5">
      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h1 className="text-2xl font-semibold text-text-main">Usage analytics</h1>
            <p className="text-sm text-text-muted">Router-level usage by provider, model, account, API key, endpoint, and request detail.</p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <SegmentedControl options={USAGE_PERIOD_OPTIONS} value={period} onChange={setPeriod} size="sm" className="w-full sm:w-auto" />
            <SegmentedControl options={USAGE_METRIC_OPTIONS} value={metric} onChange={setMetric} size="sm" className="w-full sm:w-auto" />
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => { window.location.href = getUsageExportUrl({ period, format: "csv" }); }}>CSV</Button>
              <Button variant="ghost" onClick={() => { window.location.href = getUsageExportUrl({ period, format: "json" }); }}>JSON</Button>
            </div>
          </div>
        </div>
        <TrafficStrip rows={analytics?.topProviders || []} />
      </div>

      {error && <Card padding="sm" className="border-error/30 text-error">{error}</Card>}

      <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <SummaryCard label="Requests" value={loading ? "..." : formatCount(summary.requests)} sublabel={`${formatPercent(summary.errorRate)} errors`} />
        <SummaryCard label="Input tokens" value={loading ? "..." : formatCompact(summary.promptTokens)} tone="text-primary" />
        <SummaryCard label="Output tokens" value={loading ? "..." : formatCompact(summary.completionTokens)} tone="text-success" />
        <SummaryCard label="Estimated cost" value={loading ? "..." : formatCost(summary.cost)} sublabel="Not billing exact" tone="text-warning" />
        <SummaryCard label="Avg tokens/request" value={loading ? "..." : formatCompact(summary.avgTokensPerRequest)} />
      </div>

      <AnalyticsChart data={analytics?.series || []} metric={metric} />

      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <select
            value={groupBy}
            onChange={(event) => setGroupBy(event.target.value)}
            className="h-9 rounded-lg border border-border bg-surface px-3 text-sm font-medium text-text-main outline-none focus:ring-2 focus:ring-primary/30"
            style={{ colorScheme: "auto" }}
          >
            {USAGE_BREAKDOWN_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>Breakdown by {option.label}</option>
            ))}
          </select>
          {loading && <span className="text-sm text-text-muted">Loading analytics...</span>}
        </div>
        <BreakdownTable groupBy={groupBy} rows={breakdown.rows || []} sort={sort} onSort={toggleSort} />
      </div>

      <RequestLog
        requests={requests.details || []}
        pagination={requests.pagination || { page: 1, pageSize, totalItems: 0, totalPages: 0 }}
        filters={filters}
        setFilters={(next) => { setFilters(next); setRequestsPage(1); }}
        onPageChange={setRequestsPage}
        onPageSizeChange={changePageSize}
        onOpen={setSelectedRequest}
        loading={requestLoading}
      />

      {requestLoading && <div className="text-sm text-text-muted">Refreshing request details...</div>}

      <RequestDrawer
        request={selectedRequest}
        open={Boolean(selectedRequest)}
        onClose={() => setSelectedRequest(null)}
      />
    </div>
  );
}
