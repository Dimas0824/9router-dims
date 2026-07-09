"use client";

import { useEffect, useMemo, useState } from "react";
import { Button, Input } from "@/shared/components";

const NUMBER_FORMAT = new Intl.NumberFormat("en-US");

const STATUS_STYLES = {
  active: "bg-green-500/10 text-green-600 dark:text-green-400",
  paused: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
  expired: "bg-red-500/10 text-red-600 dark:text-red-400",
  quota_exceeded: "bg-red-500/10 text-red-600 dark:text-red-400",
};

const STATUS_LABELS = {
  active: "Active",
  paused: "Paused",
  expired: "Expired",
  quota_exceeded: "Quota exceeded",
};

function formatTokens(value) {
  return value === null || value === undefined ? "Unlimited" : NUMBER_FORMAT.format(value);
}

function formatDate(value) {
  if (!value) return "Never";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Unknown";
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function CopyButton({ value, label }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(value);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-text-muted transition-colors hover:bg-surface-3 hover:text-primary"
      title={`Copy ${label}`}
      aria-label={`Copy ${label}`}
    >
      <span className="material-symbols-outlined text-[18px]">
        {copied ? "check" : "content_copy"}
      </span>
    </button>
  );
}

function CredentialRow({ label, value, secret = false, visible = true, onToggle }) {
  const displayedValue = secret && !visible
    ? `${value.slice(0, 10)}${"*".repeat(Math.min(28, Math.max(12, value.length - 10)))}`
    : value;

  return (
    <div className="border-b border-border-subtle py-3 last:border-b-0">
      <p className="mb-1 text-xs font-medium uppercase text-text-muted">{label}</p>
      <div className="flex items-center gap-2">
        <code className="min-w-0 flex-1 break-all text-sm text-text-main">{displayedValue}</code>
        {secret ? (
          <button
            type="button"
            onClick={onToggle}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-text-muted transition-colors hover:bg-surface-3 hover:text-primary"
            title={visible ? "Hide API key" : "Show API key"}
            aria-label={visible ? "Hide API key" : "Show API key"}
          >
            <span className="material-symbols-outlined text-[18px]">
              {visible ? "visibility_off" : "visibility"}
            </span>
          </button>
        ) : null}
        <CopyButton value={value} label={label} />
      </div>
    </div>
  );
}

export default function KeyUsageClient() {
  const [name, setName] = useState("");
  const [pin, setPin] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [retryAfter, setRetryAfter] = useState(0);
  const [details, setDetails] = useState(null);
  const [modelSearch, setModelSearch] = useState("");
  const [selectedModel, setSelectedModel] = useState("");
  const [showApiKey, setShowApiKey] = useState(true);
  const [modelTests, setModelTests] = useState({});
  const [testingModelId, setTestingModelId] = useState("");

  const loadSession = async () => {
    const response = await fetch("/api/key-usage/session", {
      cache: "no-store",
      credentials: "same-origin",
    });
    if (!response.ok) {
      setDetails(null);
      return false;
    }
    const data = await response.json();
    setDetails(data);
    setSelectedModel((current) => (
      data.models.some((model) => model.id === current) ? current : (data.models[0]?.id || "")
    ));
    return true;
  };

  useEffect(() => {
    loadSession().finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (retryAfter <= 0) return;
    const timer = window.setInterval(() => {
      setRetryAfter((current) => Math.max(0, current - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [retryAfter]);

  const filteredModels = useMemo(() => {
    if (!details?.models) return [];
    const query = modelSearch.trim().toLowerCase();
    if (!query) return details.models;
    return details.models.filter((model) =>
      model.id.toLowerCase().includes(query)
      || String(model.owned_by || "").toLowerCase().includes(query)
      || String(model.kind || "").toLowerCase().includes(query)
    );
  }, [details, modelSearch]);

  const handleLogin = async (event) => {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      const response = await fetch("/api/key-usage/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ name: name.trim(), pin }),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data.error || "Unable to sign in");
        setRetryAfter(Number(data.retryAfter || 0));
        return;
      }
      setPin("");
      await loadSession();
    } catch {
      setError("Unable to connect to 9Router");
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogout = async () => {
    await fetch("/api/key-usage/session", {
      method: "DELETE",
      credentials: "same-origin",
    });
    setDetails(null);
    setName("");
    setPin("");
    setModelSearch("");
    setModelTests({});
  };

  const handleTestModel = async (model) => {
    if (testingModelId) return;
    setTestingModelId(model.id);
    setModelTests((current) => ({
      ...current,
      [model.id]: { state: "testing" },
    }));

    try {
      const response = await fetch("/api/key-usage/session/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ model: model.id }),
      });
      const result = await response.json();
      setModelTests((current) => ({
        ...current,
        [model.id]: result.ok
          ? { state: "available", latencyMs: result.latencyMs }
          : { state: "error", error: result.error || "Model test failed" },
      }));
    } catch {
      setModelTests((current) => ({
        ...current,
        [model.id]: { state: "error", error: "Unable to reach model test endpoint" },
      }));
    } finally {
      setTestingModelId("");
    }
  };

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-bg">
        <span className="material-symbols-outlined animate-spin text-3xl text-primary">progress_activity</span>
      </main>
    );
  }

  if (!details) {
    return (
      <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-bg p-4">
        <div className="landing-grid absolute inset-0 pointer-events-none" aria-hidden="true" />
        <div className="relative z-10 w-full max-w-md">
          <header className="mb-7 text-center">
            <p className="mb-1 text-2xl font-bold text-primary">9Router</p>
            <h1 className="text-xl font-semibold text-text-main">API Key Usage</h1>
          </header>

          <form
            onSubmit={handleLogin}
            className="rounded-lg border border-border-subtle bg-surface p-5 shadow-[var(--shadow-soft)]"
          >
            <div className="flex flex-col gap-4">
              <Input
                label="Key Name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Client key name"
                required
                autoFocus
                autoComplete="username"
              />
              <Input
                label="Usage PIN"
                type="password"
                value={pin}
                onChange={(event) => setPin(event.target.value)}
                placeholder="Enter usage PIN"
                minLength={6}
                maxLength={128}
                required
                autoComplete="current-password"
                error={error}
              />
              {retryAfter > 0 ? (
                <p className="text-xs text-amber-600 dark:text-amber-400">
                  Try again in {retryAfter}s.
                </p>
              ) : null}
              <Button
                type="submit"
                fullWidth
                loading={submitting}
                disabled={!name.trim() || pin.length < 6 || retryAfter > 0}
              >
                View usage
              </Button>
            </div>
          </form>
        </div>
      </main>
    );
  }

  const { key, baseUrl, models } = details;
  const quotaLimited = key.quotaLimitTokens !== null;
  const quotaPercent = quotaLimited ? Math.min(100, Math.max(0, key.quotaPercentUsed || 0)) : 0;
  const statusClass = STATUS_STYLES[key.status] || STATUS_STYLES.paused;
  const hermesConfig = `# ~/.hermes/config.yaml
model:
  default: "${selectedModel}"
  provider: "custom"
  base_url: "${baseUrl}"

# ~/.hermes/.env
OPENAI_API_KEY=${key.apiKey}`;
  const genericConfig = `OPENAI_BASE_URL=${baseUrl}
OPENAI_API_KEY=${key.apiKey}
OPENAI_MODEL=${selectedModel}`;

  return (
    <main className="min-h-screen bg-bg">
      <div className="border-b border-border-subtle bg-surface">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <div>
            <p className="text-lg font-bold text-primary">9Router</p>
            <p className="text-sm text-text-muted">API Key Usage</p>
          </div>
          <Button type="button" variant="ghost" icon="logout" onClick={handleLogout}>
            Sign out
          </Button>
        </div>
      </div>

      <div className="mx-auto flex max-w-5xl flex-col gap-5 px-4 py-6 sm:px-6">
        <section className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold text-text-main">{key.name}</h1>
            <p className="mt-1 text-sm text-text-muted">{models.length} available models</p>
          </div>
          <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${statusClass}`}>
            {STATUS_LABELS[key.status] || key.status}
          </span>
        </section>

        <section className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-lg border border-border-subtle bg-surface p-4">
            <p className="text-xs font-medium uppercase text-text-muted">Tokens remaining</p>
            <p className="mt-2 text-2xl font-semibold text-text-main">
              {formatTokens(key.quotaRemainingTokens)}
            </p>
            <p className="mt-1 text-xs text-text-muted">
              {quotaLimited ? `${formatTokens(key.quotaUsedTokens)} used` : "No token limit"}
            </p>
          </div>
          <div className="rounded-lg border border-border-subtle bg-surface p-4">
            <p className="text-xs font-medium uppercase text-text-muted">Quota period</p>
            <p className="mt-2 text-lg font-semibold capitalize text-text-main">{key.quotaPeriod}</p>
            <p className="mt-1 text-xs text-text-muted">
              {key.quotaPeriodEndsAt ? `Resets ${formatDate(key.quotaPeriodEndsAt)}` : "No reset window"}
            </p>
          </div>
          <div className="rounded-lg border border-border-subtle bg-surface p-4">
            <p className="text-xs font-medium uppercase text-text-muted">Expires</p>
            <p className="mt-2 text-lg font-semibold text-text-main">{formatDate(key.expiresAt)}</p>
            <p className="mt-1 text-xs text-text-muted">
              {key.expiresAt ? "Key validity deadline" : "No expiry date"}
            </p>
          </div>
        </section>

        {quotaLimited ? (
          <div className="h-2 overflow-hidden rounded-full bg-surface-3">
            <div
              className={`h-full rounded-full ${quotaPercent >= 100 ? "bg-red-500" : "bg-primary"}`}
              style={{ width: `${quotaPercent}%` }}
            />
          </div>
        ) : null}

        <section className="rounded-lg border border-border-subtle bg-surface px-4">
          <CredentialRow
            label="API Key"
            value={key.apiKey}
            secret
            visible={showApiKey}
            onToggle={() => setShowApiKey((current) => !current)}
          />
          <CredentialRow label="Base URL" value={baseUrl} />
        </section>

        <section className="rounded-lg border border-border-subtle bg-surface">
          <div className="flex flex-col gap-3 border-b border-border-subtle p-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-semibold text-text-main">Available Models</h2>
              <p className="text-xs text-text-muted">{models.length} models permitted for this key</p>
            </div>
            <div className="relative w-full sm:w-72">
              <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-[18px] text-text-muted">
                search
              </span>
              <input
                type="search"
                value={modelSearch}
                onChange={(event) => setModelSearch(event.target.value)}
                placeholder="Search models"
                className="h-9 w-full rounded-md border border-border bg-surface-2 pl-9 pr-3 text-sm text-text-main outline-none focus:border-primary"
              />
            </div>
          </div>
          <div className="max-h-72 overflow-y-auto p-2">
            {filteredModels.length === 0 ? (
              <p className="p-6 text-center text-sm text-text-muted">No matching models</p>
            ) : (
              filteredModels.map((model) => {
                const test = modelTests[model.id];
                return (
                  <div
                    key={model.id}
                    className={`flex items-center gap-2 rounded-md pr-2 transition-colors ${
                      selectedModel === model.id ? "bg-primary/10" : "hover:bg-surface-2"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedModel(model.id)}
                      className="flex min-w-0 flex-1 items-center justify-between gap-3 px-3 py-2 text-left"
                    >
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium text-text-main">{model.id}</span>
                        <span className="block text-xs text-text-muted">
                          {model.owned_by || "custom"}{model.kind ? ` / ${model.kind}` : ""}
                        </span>
                        {test?.state === "available" ? (
                          <span className="block text-xs text-green-600 dark:text-green-400">
                            Available · {test.latencyMs} ms
                          </span>
                        ) : test?.state === "error" ? (
                          <span className="block truncate text-xs text-red-500" title={test.error}>
                            {test.error}
                          </span>
                        ) : null}
                      </span>
                      {selectedModel === model.id ? (
                        <span className="material-symbols-outlined text-[18px] text-primary">check_circle</span>
                      ) : null}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleTestModel(model)}
                      disabled={Boolean(testingModelId)}
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-md transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                        test?.state === "available"
                          ? "text-green-600 hover:bg-green-500/10 dark:text-green-400"
                          : test?.state === "error"
                            ? "text-red-500 hover:bg-red-500/10"
                            : "text-text-muted hover:bg-surface-3 hover:text-primary"
                      }`}
                      title={test?.state === "error" ? test.error : `Test ${model.id}`}
                      aria-label={`Test ${model.id}`}
                    >
                      <span className={`material-symbols-outlined text-[18px] ${test?.state === "testing" ? "animate-spin" : ""}`}>
                        {test?.state === "testing"
                          ? "progress_activity"
                          : test?.state === "available"
                            ? "check_circle"
                            : test?.state === "error"
                              ? "error"
                              : "science"}
                      </span>
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </section>

        <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="rounded-lg border border-border-subtle bg-surface p-4">
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 className="font-semibold text-text-main">Hermes Agent</h2>
              <CopyButton value={hermesConfig} label="Hermes configuration" />
            </div>
            <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-all rounded-md bg-bg p-3 text-xs text-text-main">
              {hermesConfig}
            </pre>
          </div>
          <div className="rounded-lg border border-border-subtle bg-surface p-4">
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 className="font-semibold text-text-main">Other OpenAI-compatible agents</h2>
              <CopyButton value={genericConfig} label="agent environment configuration" />
            </div>
            <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-all rounded-md bg-bg p-3 text-xs text-text-main">
              {genericConfig}
            </pre>
          </div>
        </section>
      </div>
    </main>
  );
}
