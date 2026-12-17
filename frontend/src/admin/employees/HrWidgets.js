import React, { useEffect, useMemo, useState } from "react";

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
