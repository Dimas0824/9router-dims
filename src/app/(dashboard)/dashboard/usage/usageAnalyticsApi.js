export async function fetchUsageAnalytics({ period, metric }) {
  const params = new URLSearchParams({ period, metric });
  const res = await fetch(`/api/usage/analytics?${params}`);
  if (!res.ok) throw new Error(`Usage analytics failed: ${res.status}`);
  return res.json();
}

export async function fetchUsageBreakdown({ period, groupBy }) {
  const params = new URLSearchParams({ period, groupBy });
  const res = await fetch(`/api/usage/analytics/breakdown?${params}`);
  if (!res.ok) throw new Error(`Usage breakdown failed: ${res.status}`);
  return res.json();
}

export async function fetchUsageRequests(filters) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters || {})) {
    if (value !== undefined && value !== null && value !== "") params.set(key, String(value));
  }
  const res = await fetch(`/api/usage/analytics/requests?${params}`);
  if (!res.ok) throw new Error(`Usage requests failed: ${res.status}`);
  return res.json();
}

export function getUsageExportUrl({ period, format }) {
  return `/api/usage/analytics/export?${new URLSearchParams({ period, format })}`;
}
