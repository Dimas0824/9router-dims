"use client";

import PropTypes from "prop-types";
import Card from "@/shared/components/Card";

const fmt = (n) => new Intl.NumberFormat().format(n || 0);
const fmtCost = (n) => `$${(n || 0).toFixed(2)}`;

export default function OverviewCards({ stats }) {
  const totalTokens = (stats.totalPromptTokens || 0) + (stats.totalCompletionTokens || 0);
  const avgTokens = stats.totalRequests ? Math.round(totalTokens / stats.totalRequests) : 0;

  return (
    <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
      <Card padding="sm" className="min-w-0">
        <div className="flex min-w-0 items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="truncate text-xs font-semibold uppercase tracking-wide text-text-muted">Total Requests</div>
            <div className="mt-1 break-words text-2xl font-bold tabular-nums text-text-main">{fmt(stats.totalRequests)}</div>
          </div>
        </div>
      </Card>

      <Card padding="sm" className="min-w-0">
        <div className="flex min-w-0 items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="truncate text-xs font-semibold uppercase tracking-wide text-text-muted">Total Input Tokens</div>
            <div className="mt-1 break-words text-2xl font-bold tabular-nums text-primary">{fmt(stats.totalPromptTokens)}</div>
          </div>
        </div>
      </Card>

      {/* Temporarily hidden: Cached Tokens card
      <Card className="flex min-w-0 flex-col gap-1 px-4 py-3">
        <span className="text-text-muted text-sm uppercase font-semibold">Cached Tokens</span>
        <span className="truncate text-2xl font-bold text-info">{fmt(stats.totalCachedTokens)}</span>
      </Card>
      */}

      <Card padding="sm" className="min-w-0">
        <div className="flex min-w-0 items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="truncate text-xs font-semibold uppercase tracking-wide text-text-muted">Output Tokens</div>
            <div className="mt-1 break-words text-2xl font-bold tabular-nums text-success">{fmt(stats.totalCompletionTokens)}</div>
          </div>
        </div>
      </Card>

      <Card padding="sm" className="min-w-0">
        <div className="flex min-w-0 items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="truncate text-xs font-semibold uppercase tracking-wide text-text-muted">Est. Cost</div>
            <div className="mt-1 break-words text-2xl font-bold tabular-nums text-warning">~{fmtCost(stats.totalCost)}</div>
          </div>
          <div className="max-w-[120px] text-right text-xs text-text-muted">Estimated, not actual billing</div>
        </div>
      </Card>

      <Card padding="sm" className="min-w-0">
        <div className="flex min-w-0 items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="truncate text-xs font-semibold uppercase tracking-wide text-text-muted">Avg Tokens / Request</div>
            <div className="mt-1 break-words text-2xl font-bold tabular-nums text-text-main">{fmt(avgTokens)}</div>
          </div>
        </div>
      </Card>
    </div>
  );
}

OverviewCards.propTypes = {
  stats: PropTypes.object.isRequired,
};
