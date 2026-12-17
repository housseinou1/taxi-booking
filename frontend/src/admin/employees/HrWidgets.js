import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { fetchEmployees } from "./employeesApi";

export function countOrBlank(value, unavailable) {
  if (value === 0 || typeof value === "number") return value;
  return unavailable;
}

export function Stat({ label, value, alert = false }) {
  return (
    <article className={`yala-hr__card${alert ? " yala-hr__card--alert" : ""}`}>
      <strong>{value}</strong>
      <span>{label}</span>
    </article>
  );
}

export function CountTable({ title, rows, nameKey, nameLabel, countLabel, blankName, emptyMessage }) {
  const items = Array.isArray(rows) ? rows : [];
  const max = items.reduce((highest, row) => Math.max(highest, Number(row.count) || 0), 0);
  return (
    <section className="yala-hr__section">
      <h2>{title}</h2>
      {items.length === 0 ? <p>{emptyMessage}</p> : null}
      {items.length > 0 ? (
        <div className="yala-hr__table-wrap">
          <table className="yala-hr__table">
            <thead>
              <tr>
                <th scope="col">{nameLabel}</th>
                <th scope="col">{countLabel}</th>
                <th scope="col" aria-hidden="true" />
              </tr>
            </thead>
            <tbody>
              {items.map((row) => {
                const name = row[nameKey] || "";
                const count = Number(row.count) || 0;
                const width = max > 0 ? Math.round((count / max) * 100) : 0;
                return (
                  <tr key={name || "unassigned"}>
                    <td>{name || blankName}</td>
                    <td>{count}</td>
                    <td>
                      <div className="yala-hr__bar">
                        <span style={{ width: `${width}%` }} />
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}
    </section>
  );
}

/** Expandable section. Open by default so no content is hidden from keyboard users. */
export function Collapsible({ title, children, defaultOpen = true }) {
  return (
    <details className="yala-hr__section yala-hr__details" open={defaultOpen}>
      <summary>{title}</summary>
      <div className="yala-hr__details-body">{children}</div>
    </details>
  );
}

/** Shared page header: one unique title per HR page plus an optional lead line. */
export function PageHeader({ title, lead, children }) {
  return (
    <header className="yala-hr__header">
      <div>
        {/* The admin shell already shows the page title; keep one for assistive tech only. */}
        <h2 className="yala-hr__title">{title}</h2>
        {lead ? <p className="yala-hr__lead">{lead}</p> : null}
      </div>
      {children ? <div className="yala-hr__header-actions">{children}</div> : null}
    </header>
  );
}

export function Toolbar({ children }) {
  return <div className="yala-hr__toolbar">{children}</div>;
}

export function Notice({ tone = "info", children }) {
  if (!children) return null;
  return (
    <p className={`yala-hr__notice yala-hr__notice--${tone}`} role={tone === "error" ? "alert" : "status"}>
      {children}
    </p>
  );
}

/**
 * Employees that can be picked in a searchable dropdown. The browser filters the
 * list as the user types (employee number, name, department).
 */
export function useEmployeeOptions() {
  const [options, setOptions] = useState([]);
  useEffect(() => {
    let cancelled = false;
    fetchEmployees({ page_size: 200 })
      .then((res) => {
        if (cancelled) return;
        const data = res.data || {};
        const rows = Array.isArray(data) ? data : data.results || [];
        setOptions(
          rows.map((row) => ({
            number: row.employee_number,
            name: row.full_name,
            department: row.department || "",
          }))
        );
      })
      .catch(() => {
        if (!cancelled) setOptions([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);
  return options;
}

export function EmployeePicker({ id, label, value, onChange, options, required = false, placeholder }) {
  const listId = `${id}-list`;
  return (
    <label className="yala-hr__field" htmlFor={id}>
      <span>{label}</span>
      <input
        id={id}
        list={listId}
        value={value}
        required={required}
        autoComplete="off"
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value.split(" — ")[0].trim())}
      />
      <datalist id={listId}>
        {options.map((item) => (
          <option key={item.number} value={item.number}>
            {item.name}
            {item.department ? ` — ${item.department}` : ""}
          </option>
        ))}
      </datalist>
    </label>
  );
}

export function Field({ id, label, children }) {
  return (
    <label className="yala-hr__field" htmlFor={id}>
      <span>{label}</span>
      {children}
    </label>
  );
}

export function useFilteredRows(rows, getText, query) {
  return useMemo(() => {
    const needle = String(query || "").trim().toLowerCase();
    if (!needle) return rows;
    return rows.filter((row) => getText(row).toLowerCase().includes(needle));
    // getText is stable per call site.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, query]);
}

function csvCell(value) {
  const text = value === null || value === undefined ? "" : String(value);
  // Neutralise spreadsheet formula injection.
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function downloadCsv(filename, columns, rows) {
  const header = columns.map((column) => csvCell(column.label)).join(",");
  const body = rows.map((row) => columns.map((column) => csvCell(column.value(row))).join(","));
  const blob = new Blob([`\ufeff${[header, ...body].join("\r\n")}`], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

/** Save a blob the browser already holds (a PDF the server just generated) as a file. */
export function saveBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60000);
}

/** Open a generated PDF in a new tab so it can be printed from the browser's viewer. */
export function openBlob(blob) {
  const url = URL.createObjectURL(blob);
  window.open(url, "_blank", "noopener");
  window.setTimeout(() => URL.revokeObjectURL(url), 60000);
}

/** Status pill. `tone` is "ok", "bad", "warn" or "" (neutral). */
export function Badge({ tone = "", children }) {
  const suffix = tone === "ok" || tone === "bad" ? ` yala-hr__badge--${tone}` : tone === "warn" ? " yala-hr__badge--warn" : "";
  return <span className={`yala-hr__badge${suffix}`}>{children}</span>;
}

/**
 * Runs one action at a time and keeps the message/notice pair every HR form shows.
 * `reload` refreshes the list the action changed; `t` translates the success message.
 */
export function useAction(reload, t) {
  const [message, setMessage] = useState("");
  const [notice, setNotice] = useState("");
  const run = async (action, successKey) => {
    setMessage("");
    setNotice("");
    try {
      const result = await action();
      if (successKey) setNotice(t(successKey));
      if (reload) await reload();
      return result === undefined ? true : result;
    } catch (err) {
      setMessage(requestErrorText(err, t));
      return false;
    }
  };
  return { message, notice, run, setMessage, setNotice };
}

/** Message text from a failed request: the server's own explanation when it gives one. */
export function requestErrorText(err, t) {
  const detail = err?.response?.data?.detail;
  if (typeof detail === "string" && detail) return detail;
  if (err?.response?.status === 403) return t("notAuthorizedAction");
  return t("actionFailed");
}

/* ───────────────────────── Section tabs and dropdown menus ───────────────────────── */

export function readUrlTab(param, ids, fallback) {
  try {
    const value = new URLSearchParams(window.location.search).get(param);
    return ids.includes(value) ? value : fallback;
  } catch {
    return fallback;
  }
}

/** Active tab kept in the URL (?param=id) so a section can be bookmarked and old links still land. */
export function useUrlTab(param, ids, fallback, initial) {
  const key = ids.join("|");
  const [tab, setTab] = useState(() => initial || readUrlTab(param, ids, fallback));

  useEffect(() => {
    const sync = () => setTab(readUrlTab(param, key.split("|"), fallback));
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, [param, key, fallback]);

  const select = useCallback(
    (next) => {
      setTab(next);
      try {
        const url = new URL(window.location.href);
        url.searchParams.set(param, next);
        window.history.replaceState({}, "", url.pathname + url.search);
      } catch {
        // History is unavailable outside a browser; the tab still switches.
      }
    },
    [param]
  );

  return [tab, select];
}

/**
 * Tabs with optional dropdown menus. `entries` are `{ id, label }` or
 * `{ key, label, items: [{ id, label }] }`. On narrow screens the bar collapses
 * into one grouped drop-down list so nothing overflows.
 */
export function HrTabs({ label, entries, active, onChange }) {
  const [openMenu, setOpenMenu] = useState("");
  const wrapRef = useRef(null);

  useEffect(() => {
    if (!openMenu) return undefined;
    const close = (event) => {
      if (event.type === "keydown" && event.key !== "Escape") return;
      if (event.type === "mousedown" && wrapRef.current?.contains(event.target)) return;
      setOpenMenu("");
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [openMenu]);

  const choose = (id) => {
    setOpenMenu("");
    onChange(id);
  };

  return (
    <div className="yala-hr__tabs-wrap" ref={wrapRef}>
      <nav className="yala-hr__tabs" aria-label={label}>
        {entries.map((entry) => {
          if (!entry.items) {
            const isActive = entry.id === active;
            return (
              <button
                key={entry.id}
                type="button"
                className={`yala-hr__tab${isActive ? " yala-hr__tab--active" : ""}`}
                aria-current={isActive ? "page" : undefined}
                onClick={() => choose(entry.id)}
              >
                {entry.label}
              </button>
            );
          }
          const current = entry.items.find((item) => item.id === active);
          const isOpen = openMenu === entry.key;
          return (
            <div key={entry.key} className="yala-hr__menu">
              <button
                type="button"
                className={`yala-hr__tab yala-hr__tab--menu${current ? " yala-hr__tab--active" : ""}`}
                aria-haspopup="true"
                aria-expanded={isOpen}
                onClick={() => setOpenMenu(isOpen ? "" : entry.key)}
              >
                {current ? `${entry.label}: ${current.label}` : entry.label}
                <span aria-hidden="true"> ▾</span>
              </button>
              {isOpen ? (
                <ul className="yala-hr__menu-list">
                  {entry.items.map((item) => (
                    <li key={item.id}>
                      <button
                        type="button"
                        className={item.id === active ? "yala-hr__menu-item yala-hr__menu-item--active" : "yala-hr__menu-item"}
                        aria-current={item.id === active ? "page" : undefined}
                        onClick={() => choose(item.id)}
                      >
                        {item.label}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          );
        })}
      </nav>
      <select
        className="yala-hr__tabs-select"
        aria-label={label}
        value={active}
        onChange={(event) => choose(event.target.value)}
      >
        {entries.map((entry) =>
          entry.items ? (
            <optgroup key={entry.key} label={entry.label}>
              {entry.items.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </optgroup>
          ) : (
            <option key={entry.id} value={entry.id}>
              {entry.label}
            </option>
          )
        )}
      </select>
    </div>
  );
}
