import React, { useCallback, useEffect, useState } from "react";

import {
  DashboardSkeleton,
  DataTable,
  Drawer,
  FilterBar,
  InlineError,
  KPICard,
  RetryBlock,
  Select,
  StatusChip,
  useToast,
  formatTimestamp,
} from "../components/library";
import ProtectedActionButton from "../components/guards/ProtectedActionButton";
import { usePermissions } from "../permissions/PermissionContext";
import {
  CONTACT_STATUS_OPTIONS,
  CONTACT_TOPIC_OPTIONS,
  fetchContactMessage,
  fetchContactMessages,
  updateContactMessage,
} from "./supportCenterApi";
import "../finance/FinanceDashboard.css";
import { tr } from "../../i18nText";

/**
 * Website contact-form inbox, mounted at /admin/contact-messages.
 *
 * Anonymous submissions from https://www.yalataxi.live/contact land here via
 * POST /operations/contact/ — routed to a department by topic and guarded by
 * the "support" admin module on both the backend views and this page.
 */
export default function ContactMessagesPage() {
  const { canEdit } = usePermissions();
  const { push } = useToast();

  const [messages, setMessages] = useState([]);
  const [counts, setCounts] = useState({});
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState({ status: "", topic: "", department: "" });
  const [detail, setDetail] = useState(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [internalNote, setInternalNote] = useState("");
  const [saving, setSaving] = useState(false);

  const canManage = canEdit("support") || canEdit("operations");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetchContactMessages({
        page,
        page_size: pageSize,
        status: filters.status || undefined,
        topic: filters.topic || undefined,
        department: filters.department || undefined,
        search: search || undefined,
      });
      const data = response.data;
      setMessages(data.messages || []);
      setCounts(data.counts || {});
      setTotal(data.total ?? (data.messages || []).length);
    } catch (err) {
      setError(err?.response?.data?.detail || err?.message || tr("ui.failed_to_load_contact_messages", "Failed to load contact messages"));
    } finally {
      setLoading(false);
    }
  }, [filters, page, pageSize, search]);

  useEffect(() => {
    load();
  }, [load]);

  const openMessage = async (row) => {
    try {
      const response = await fetchContactMessage(row.id);
      setDetail(response.data);
      setDetailOpen(true);
      setInternalNote("");
    } catch (err) {
      push({ tone: "danger", title: "Load failed", message: err?.message });
    }
  };

  const update = async (payload, successLabel) => {
    if (!detail || saving) return;
    setSaving(true);
    try {
      const response = await updateContactMessage(detail.id, payload);
      setDetail(response.data);
      push({ tone: "success", title: "Saved", message: successLabel });
      await load();
    } catch (err) {
      push({ tone: "danger", title: "Action failed", message: err?.response?.data?.detail || err?.message });
    } finally {
      setSaving(false);
    }
  };

  const statusTone = (s) =>
    s === "new" ? "warning" : s === "spam" ? "danger" : s === "resolved" || s === "closed" ? "success" : "neutral";

  const columns = [
    { id: "reference", label: "Reference" },
    { id: "name", label: "Name" },
    { id: "email", label: "Email" },
    { id: "topic_display", label: "Topic" },
    { id: "department_display", label: "Department" },
    {
      id: "status",
      label: "Status",
      render: (row) => <StatusChip tone={statusTone(row.status)} label={row.status} />,
    },
    { id: "created_at", label: "Received", render: (row) => formatTimestamp(row.created_at) },
  ];

  const kpis = [
    { id: "new", label: "New", value: counts.new ?? 0, tone: "warning" },
    { id: "prog", label: "In progress", value: counts.in_progress ?? 0 },
    { id: "res", label: "Resolved", value: counts.resolved ?? 0, tone: "success" },
    { id: "closed", label: "Closed", value: counts.closed ?? 0 },
    { id: "spam", label: "Spam", value: counts.spam ?? 0, tone: "danger" },
  ];

  if (loading && !messages.length) {
    return (
      <div className="fin-dash">
        <DashboardSkeleton />
      </div>
    );
  }

  return (
    <div className="fin-dash">
      <header className="fin-dash__header">
        <div>
          <h1 className="fin-dash__title">Website Contact Messages</h1>
          <p className="fin-dash__subtitle">
            Public contact-form submissions from yalataxi.live/contact
          </p>
        </div>
        <div className="fin-dash__header-actions">
          <button type="button" className="admin-lib-btn admin-lib-btn--ghost" onClick={load}>
            Refresh
          </button>
        </div>
      </header>

      {error ? (
        <RetryBlock message={error} onRetry={load} />
      ) : (
        <>
          <section className="fin-dash__kpi-grid">
            {kpis.map((kpi) => (
              <KPICard key={kpi.id} label={kpi.label} value={kpi.value} tone={kpi.tone} />
            ))}
          </section>

          <section className="fin-dash__panel">
            <FilterBar
              onReset={() => {
                setFilters({ status: "", topic: "", department: "" });
                setSearch("");
                setPage(1);
              }}
            >
              <Select
                label="Status"
                value={filters.status}
                onChange={(v) => {
                  setFilters((f) => ({ ...f, status: v }));
                  setPage(1);
                }}
                options={[{ value: "", label: "All" }, ...CONTACT_STATUS_OPTIONS]}
              />
              <Select
                label="Topic"
                value={filters.topic}
                onChange={(v) => {
                  setFilters((f) => ({ ...f, topic: v }));
                  setPage(1);
                }}
                options={[{ value: "", label: "All" }, ...CONTACT_TOPIC_OPTIONS]}
              />
            </FilterBar>
          </section>

          <section className="fin-dash__panel">
            <DataTable
              title="Contact messages"
              columns={columns}
              rows={messages}
              loading={loading}
              error={error}
              serverMode
              page={page}
              pageSize={pageSize}
              total={total}
              onPageChange={setPage}
              onPageSizeChange={(size) => {
                setPageSize(size);
                setPage(1);
              }}
              searchValue={search}
              onSearchChange={(v) => {
                setSearch(v);
                setPage(1);
              }}
              onRefresh={load}
              rowActions={(row) => (
                <button type="button" className="admin-lib-btn admin-lib-btn--ghost" onClick={() => openMessage(row)}>
                  Open
                </button>
              )}
            />
          </section>
        </>
      )}

      <Drawer open={detailOpen} title={detail?.reference || "Message"} onClose={() => setDetailOpen(false)}>
        {!detail ? (
          <InlineError message="No message selected" />
        ) : (
          <div className="fin-dash__drawer">
            <p>
              <strong>{detail.topic_display}</strong> · <StatusChip tone={statusTone(detail.status)} label={detail.status} />
            </p>
            <p className="fin-dash__hint">
              {detail.name} · <a href={`mailto:${detail.email}`}>{detail.email}</a>
              {detail.phone ? ` · ${detail.phone}` : ""} · {detail.department_display}
              {detail.language ? ` · lang: ${detail.language}` : ""}
              {detail.created_at ? ` · ${formatTimestamp(detail.created_at)}` : ""}
            </p>
            <pre className="fin-dash__pre">{detail.message}</pre>

            <h3>Internal notes</h3>
            <pre className="fin-dash__pre">{detail.internal_notes || "—"}</pre>
            <textarea
              className="admin-lib-input"
              rows={2}
              value={internalNote}
              onChange={(e) => setInternalNote(e.target.value)}
              placeholder="Add an internal note…"
            />
            <ProtectedActionButton
              module="support"
              disabled={!canManage || !internalNote.trim() || saving}
              onClick={() => update({ internal_notes: internalNote }, "Note added")}
            >
              Add note
            </ProtectedActionButton>

            <h3>Status</h3>
            <div className="fin-dash__row-actions">
              <Select
                label="Message status"
                value={detail.status}
                onChange={(v) => update({ status: v }, "Status updated")}
                options={CONTACT_STATUS_OPTIONS}
              />
            </div>
            <p className="fin-dash__hint">
              Replies are sent by the support team via email to {detail.email}.
            </p>
          </div>
        )}
      </Drawer>
    </div>
  );
}
