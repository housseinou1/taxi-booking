import React, { useCallback, useEffect, useMemo, useState } from "react";

import {
  AlertBanner,
  ConfirmationDialog,
  DataTable,
  KPICard,
  StatusChip,
  WarningBanner,
} from "../components/library";
import { formatMoneyOrDash } from "../components/library/utils/formatters";
import { fetchMoosylOverview, setMoosylMethod } from "./moosylApi";

import "./MoosylPaymentPanel.css";
import { tr } from "../../i18nText";

const PROVIDERS = [
  { code: "bankily", label: "Bankily", withdrawal: "Separate YALA payout flow" },
  { code: "sedad", label: "Sedad", withdrawal: "Manual only" },
  { code: "masravi", label: "Masrvi", withdrawal: "Separate YALA payout flow" },
  { code: "bim_bank", label: "BimBank", withdrawal: "Not supported" },
  { code: "bci_pay", label: "BCI Pay", withdrawal: "Not supported" },
  { code: "amanty", label: "Amanty", withdrawal: "Not supported" },
];

const EMPTY_FIGURES = {
  successful: 0,
  pending: 0,
  failed: 0,
  refunded: 0,
  collected_mru: "0.00",
  processing_fees_mru: null,
};

const OUTCOME_LABELS = {
  settled: "Settled",
  duplicate: "Duplicate",
  ignored: "Ignored",
  rejected: "Rejected",
  error: "Processing error",
};

function environmentLabel(data) {
  const raw = String(data?.environment || data?.mode || "").toLowerCase();
  if (data?.sandbox === true || raw === "sandbox" || raw === "test" || raw === "simulated") return "Sandbox";
  if (data?.live === true || raw === "production" || raw === "live") return "Production";
  return "Unknown";
}

function isSandboxPanel(data) {
  return environmentLabel(data) === "Sandbox";
}

function eventIsSandbox(event, panelSandbox) {
  if (event?.sandbox === true) return true;
  const raw = String(event?.environment || "").trim().toLowerCase();
  if (["sandbox", "test", "simulated"].includes(raw)) return true;
  if (!raw && panelSandbox) return true;
  return false;
}

function merchantLabel(status) {
  if (status === "pending_confirmation") return tr("ui.awaiting_confirmation", "Awaiting confirmation");
  if (status === "approved" || status === "active") return "Approved";
  if (!status) return tr("ui.not_confirmed", "Not confirmed");
  return String(status).replaceAll("_", " ");
}

function transactionStatus(status, sandbox) {
  const key = String(status || "").trim().toLowerCase();
  if (!key) return "Unverified";
  if (key === "paid" || key === "completed" || key === "success" || key === "successful") {
    return sandbox ? "Completed · sandbox" : "Completed";
  }
  if (key === "pending" || key === "processing" || key === "created") return "Pending";
  if (key === "failed" || key === "cancelled" || key === "canceled" || key === "expired") return "Failed";
  if (key === "refunded") return "Refunded";
  return key.charAt(0).toUpperCase() + key.slice(1);
}

function statusTone(label) {
  if (label.startsWith("Completed") && !label.includes("sandbox")) return "success";
  if (label.includes("sandbox") || label === "Pending" || label === "Unverified") return "warning";
  if (label === "Failed") return "danger";
  if (label === "Refunded") return "info";
  return "neutral";
}

function outcomeTone(outcome) {
  if (outcome === "settled") return "success";
  if (outcome === "duplicate" || outcome === "ignored") return "warning";
  if (outcome === "rejected" || outcome === "error") return "danger";
  return "neutral";
}

function formatWhen(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value).replace("T", " ").slice(0, 16);
  return date.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function ProviderMark({ label }) {
  return (
    <span className="moosyl-mark">
      <span className="moosyl-mark__badge" aria-hidden="true">
        {label.slice(0, 1)}
      </span>
      <span className="moosyl-mark__name">{label}</span>
    </span>
  );
}

function recordedMoney(value) {
  if (value === null || value === undefined || value === "") return tr("ui.not_recorded", "Not recorded");
  return formatMoneyOrDash(value);
}

export default function MoosylPaymentPanel() {
  const [data, setData] = useState(null);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState(null);
  const [eventScope, setEventScope] = useState("all");
  const [page, setPage] = useState(1);

  const load = useCallback(() => {
    let active = true;
    setLoading(true);
    fetchMoosylOverview()
      .then((response) => {
        if (!active) return;
        setData(response?.data ?? response);
        setLoadError("");
      })
      .catch((err) => {
        if (active) setLoadError(err?.response?.data?.error || err?.message || tr("ui.could_not_load_moosyl_status", "Could not load Moosyl status."));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => load(), [load]);

  const panelSandbox = isSandboxPanel(data);
  const figures = data?.statistics?.live || EMPTY_FIGURES;
  const liveEvents = data?.statistics
    ? data?.events || {}
    : panelSandbox
      ? { settled: 0, duplicate: 0, ignored: 0, rejected: 0, error: 0 }
      : data?.events || {};
  const settlement = data?.merchant_settlement || {};
  const environment = environmentLabel(data);
  const settlementOn = settlement.settlement_enabled === true;

  const methods = useMemo(() => {
    const reported = new Map((data?.methods || []).map((method) => [method.code, method]));
    return PROVIDERS.map((provider) => {
      const row = reported.get(provider.code);
      return {
        ...provider,
        active: row ? Boolean(row.active) : null,
      };
    });
  }, [data]);

  const eventRows = useMemo(() => {
    const recent = Array.isArray(data?.recent_events) ? data.recent_events : [];
    return recent
      .map((event, index) => {
        const sandbox = eventIsSandbox(event, panelSandbox);
        const statusLabel = transactionStatus(event.status, sandbox);
        return {
          id: `${event.transaction_id || "event"}-${index}`,
          when: formatWhen(event.created_at),
          provider: "Moosyl",
          reference: event.transaction_id || event.payment_reference || "—",
          amount: formatMoneyOrDash(event.amount),
          statusLabel,
          statusTone: statusTone(statusLabel),
          outcome: OUTCOME_LABELS[event.outcome] || event.outcome || "—",
          outcomeKey: event.outcome || "",
          sandbox,
          scope: sandbox ? "sandbox" : "live",
        };
      })
      .filter((row) => eventScope === "all" || row.scope === eventScope);
  }, [data, eventScope, panelSandbox]);

  const methodColumns = [
    {
      id: "label",
      label: "Payment provider",
      render: (row) => <ProviderMark label={row.label} />,
    },
    { id: "collection", label: "Collection", render: () => "Supported" },
    { id: "withdrawal", label: "Withdrawal" },
    {
      id: "active",
      label: "Status",
      render: (row) => (
        <StatusChip
          label={row.active === null ? "Not reported" : row.active ? "Active" : "Inactive"}
          tone={row.active ? "success" : "neutral"}
        />
      ),
    },
  ];

  const eventColumns = [
    { id: "when", label: "Date and time" },
    {
      id: "provider",
      label: "Payment provider",
      render: (row) => (
        <span className="moosyl-event-provider">
          Moosyl
          {row.sandbox ? <StatusChip label="Sandbox" tone="warning" /> : null}
        </span>
      ),
    },
    { id: "reference", label: "Transaction reference" },
    { id: "amount", label: "Amount", align: "right" },
    {
      id: "statusLabel",
      label: "Transaction status",
      render: (row) => <StatusChip label={row.statusLabel} tone={row.statusTone} />,
    },
    {
      id: "outcome",
      label: "Processing outcome",
      render: (row) => <StatusChip label={row.outcome} tone={outcomeTone(row.outcomeKey)} />,
    },
  ];

  const confirmToggle = async () => {
    if (!pending || busy) return;
    setBusy(true);
    setActionError("");
    try {
      await setMoosylMethod(pending.code, !pending.active);
      setPending(null);
      load();
    } catch (err) {
      setActionError(err?.response?.data?.error || err?.message || tr("ui.could_not_update_this_method", "Could not update this method."));
      setPending(null);
    } finally {
      setBusy(false);
    }
  };

  if (loading && !data) {
    return (
      <div className="moosyl-panel" data-testid="moosyl-panel">
        Loading Moosyl status…
      </div>
    );
  }

  if (loadError && !data) {
    return (
      <div className="moosyl-panel" data-testid="moosyl-panel">
        <AlertBanner tone="danger" title="Moosyl status unavailable">
          {loadError}
        </AlertBanner>
        <button type="button" className="admin-lib-btn" onClick={load}>
          Retry
        </button>
      </div>
    );
  }

  return (
    <section className="moosyl-panel" data-testid="moosyl-panel">
      <WarningBanner title="Live movement of money is disabled">
        Live payments, withdrawals and BPM settlement stay off until they are separately authorized.
        Moosyl does not pay drivers, couriers or ambassadors, and it has no refund API.
      </WarningBanner>

      {panelSandbox ? (
        <AlertBanner tone="warning" title="Sandbox">
          Sandbox and test events are excluded from the figures below.
        </AlertBanner>
      ) : null}

      {actionError ? (
        <AlertBanner tone="danger" title="Payment method was not changed">
          {actionError}
        </AlertBanner>
      ) : null}

      <section className="moosyl-panel__section" aria-labelledby="moosyl-overview-heading">
        <h2 className="moosyl-panel__title" id="moosyl-overview-heading">
          Payment overview
        </h2>
        <div className="moosyl-panel__kpis">
          <KPICard label="Payment environment" value={environment} tone={environment === "Production" ? "success" : "warning"} />
          <div data-testid="moosyl-environment" hidden>
            {environment}
          </div>
          <KPICard
            label="Merchant activation"
            value={merchantLabel(settlement.status)}
            tone={settlement.status === "approved" ? "success" : "warning"}
          />
          <KPICard label="Successful payments" value={Number(figures.successful || 0).toLocaleString()} tone="success" />
          <KPICard label="Pending payments" value={Number(figures.pending || 0).toLocaleString()} tone="warning" />
          <KPICard label="Failed payments" value={Number(figures.failed || 0).toLocaleString()} tone="danger" />
          <KPICard label="Refunded payments" value={Number(figures.refunded || 0).toLocaleString()} />
          <KPICard label="Total collected" value={recordedMoney(figures.collected_mru)} />
          <KPICard
            label="Processing fees"
            value={recordedMoney(figures.processing_fees_mru)}
            subtitle={data?.fee_percent ? `Configured rate ${data.fee_percent}%` : undefined}
          />
          <KPICard
            label="BPM settlement"
            value={settlementOn ? "Active" : merchantLabel(settlement.status)}
            tone={settlementOn ? "success" : "warning"}
          />
          <div data-testid="moosyl-settlement" hidden>
            {settlementOn ? "Active" : "Disabled"}
          </div>
        </div>
      </section>

      <section className="moosyl-panel__section" aria-labelledby="moosyl-methods-heading">
        <h2 className="moosyl-panel__title" id="moosyl-methods-heading">
          Electronic payment providers
        </h2>
        <div data-testid="moosyl-methods">
          <DataTable
            title="Collection methods"
            columns={methodColumns}
            rows={methods}
            rowKey="code"
            searchable
            searchPlaceholder="Search providers…"
            emptyMessage="No payment providers configured."
            pageSize={10}
            rowActions={(row) =>
              data?.can_manage_methods && row.active !== null ? (
                <button
                  type="button"
                  className="admin-lib-btn admin-lib-btn--primary"
                  onClick={() => setPending(row)}
                >
                  Manage
                </button>
              ) : (
                <StatusChip label="CEO only" tone="neutral" />
              )
            }
          />
        </div>
      </section>

      <section className="moosyl-panel__section" aria-labelledby="moosyl-bpm-heading">
        <h2 className="moosyl-panel__title" id="moosyl-bpm-heading">
          BPM corporate bank settlement
        </h2>
        <dl className="moosyl-settlement">
          <div>
            <dt>Bank</dt>
            <dd>BPM</dd>
          </div>
          <div>
            <dt>Merchant approval</dt>
            <dd>
              <StatusChip label={merchantLabel(settlement.status)} tone="warning" />
            </dd>
          </div>
          <div>
            <dt>Corporate account</dt>
            <dd>
              <StatusChip label={settlement.account_linked || data?.account_linked ? "Linked" : "Not linked"} tone="neutral" />
            </dd>
          </div>
          <div>
            <dt>Settlement activation</dt>
            <dd>
              <StatusChip label={settlementOn ? "Active" : "Disabled"} tone={settlementOn ? "success" : "danger"} />
            </dd>
          </div>
          <div>
            <dt>Total settled</dt>
            <dd>{recordedMoney(settlement.settled_mru ?? (settlementOn ? null : "0.00"))}</dd>
          </div>
          <div>
            <dt>Outstanding settlements</dt>
            <dd>{recordedMoney(settlement.outstanding_mru)}</dd>
          </div>
          <div>
            <dt>Last successful settlement</dt>
            <dd>{settlement.last_settlement_at ? formatWhen(settlement.last_settlement_at) : "None recorded"}</dd>
          </div>
        </dl>
      </section>

      <section className="moosyl-panel__section" aria-labelledby="moosyl-webhook-heading">
        <h2 className="moosyl-panel__title" id="moosyl-webhook-heading">
          Webhook monitoring
        </h2>
        <div className="moosyl-panel__kpis moosyl-panel__kpis--monitor" data-testid="moosyl-outcomes">
          <KPICard label="Successfully settled" value={Number(liveEvents.settled || 0).toLocaleString()} tone="success" />
          <KPICard label="Duplicate events" value={Number(liveEvents.duplicate || 0).toLocaleString()} tone="warning" />
          <KPICard label="Ignored events" value={Number(liveEvents.ignored || 0).toLocaleString()} />
          <KPICard label="Rejected events" value={Number(liveEvents.rejected || 0).toLocaleString()} tone="danger" />
          <KPICard label="Processing errors" value={Number(liveEvents.error || 0).toLocaleString()} tone="danger" />
        </div>
        <details className="moosyl-technical">
          <summary>Technical details</summary>
          <p>
            Webhook endpoint <span data-testid="moosyl-webhook-url">{data?.webhook_url || "—"}</span>
          </p>
        </details>
      </section>

      <section className="moosyl-panel__section" aria-labelledby="moosyl-events-heading">
        <h2 className="moosyl-panel__title" id="moosyl-events-heading">
          Recent transactions and events
        </h2>
        <DataTable
          title="Webhook events"
          columns={eventColumns}
          rows={eventRows}
          page={page}
          pageSize={8}
          onPageChange={setPage}
          searchPlaceholder="Search events…"
          emptyMessage={
            eventScope === "live"
              ? "No live events in the current records."
              : "No Moosyl webhooks received yet."
          }
          filters={
            <label className="moosyl-filter">
              <span>Events</span>
              <select
                className="admin-lib-select"
                value={eventScope}
                aria-label="Filter events"
                onChange={(event) => {
                  setEventScope(event.target.value);
                  setPage(1);
                }}
              >
                <option value="all">All events</option>
                <option value="live">Live only</option>
                <option value="sandbox">Sandbox only</option>
              </select>
            </label>
          }
        />
      </section>

      <ConfirmationDialog
        open={Boolean(pending)}
        title={pending?.active ? `Deactivate ${pending.label}` : `Activate ${pending?.label || "method"}`}
        message={
          pending
            ? `${pending.active ? "Deactivate" : "Activate"} ${pending.label} for customer collection? Live settlement and withdrawals stay disabled.`
            : ""
        }
        confirmLabel={busy ? "Saving…" : pending?.active ? "Deactivate" : "Activate"}
        tone={pending?.active ? "danger" : "primary"}
        onCancel={() => {
          if (!busy) setPending(null);
        }}
        onConfirm={confirmToggle}
      />
    </section>
  );
}
