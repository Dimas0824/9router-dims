"use client";

import PropTypes from "prop-types";
import Card from "@/shared/components/Card";

const fmt = (n) => new Intl.NumberFormat().format(n || 0);
const fmtCost = (n) => `$${(n || 0).toFixed(2)}`;

function KpiCard({ label, value, tone = "text-text-main", helper }) {
  return (
    <Card padding="sm" className="flex min-h-[118px] min-w-0 flex-col justify-between">
      <div className="truncate text-xs font-semibold uppercase tracking-wide text-text-muted">{label}</div>
      <div className={`mt-2 whitespace-nowrap font-mono text-[1.55rem] font-bold leading-tight tabular-nums ${tone}`}>
        {value}
      </div>
      <div className="mt-2 min-h-[18px] text-xs leading-snug text-text-muted">{helper || null}</div>
    </Card>
  );
}

KpiCard.propTypes = {
  label: PropTypes.string.isRequired,
  value: PropTypes.string.isRequired,
  tone: PropTypes.string,
  helper: PropTypes.string,
};

export default function OverviewCards({ stats }) {
  const totalTokens = (stats.totalPromptTokens || 0) + (stats.totalCompletionTokens || 0);
  const avgTokens = stats.totalRequests ? Math.round(totalTokens / stats.totalRequests) : 0;

  return (
    <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
      <KpiCard label="Total Requests" value={fmt(stats.totalRequests)} />

      <KpiCard label="Total Input Tokens" value={fmt(stats.totalPromptTokens)} tone="text-primary" />

      {/* Temporarily hidden: Cached Tokens card
      <Card className="flex min-w-0 flex-col gap-1 px-4 py-3">
        <span className="text-text-muted text-sm uppercase font-semibold">Cached Tokens</span>
        <span className="truncate text-2xl font-bold text-info">{fmt(stats.totalCachedTokens)}</span>
      </Card>
      */}

      <KpiCard label="Output Tokens" value={fmt(stats.totalCompletionTokens)} tone="text-success" />

      <KpiCard
        label="Est. Cost"
        value={`~${fmtCost(stats.totalCost)}`}
        tone="text-warning"
        helper="Estimated, not actual billing"
      />

      <KpiCard label="Avg Tokens / Request" value={fmt(avgTokens)} />
    </div>
  );
}

OverviewCards.propTypes = {
  stats: PropTypes.object.isRequired,
};
