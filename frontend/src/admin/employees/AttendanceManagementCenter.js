import React, { useCallback, useEffect, useState } from "react";

import { AlertBanner, InlineError, TableSkeleton } from "../components/library";
import {
  SCHEDULE_TYPES,
  WORK_MODES,
  clockIn,
  clockInByQr,
  clockInByTablet,
  clockOut,
  endBreak,
  exportAttendance,
  fetchAttendanceStatus,
  fetchEmployeeLinkage,
  fetchCorrections,
  fetchDashboard,
  fetchIssues,
  fetchMyAttendance,
  fetchWorkSchedules,
  requestCorrection,
  reviewCorrection,
  saveWorkSchedule,
  startBreak,
} from "./attendanceApi";
import HrChrome, { useHrLang } from "./HrChrome";
/**
 * Employees & HR -> Attendance Management (office + remote).
 *
 * Employees clock in/out (portal, authorized office tablet, or ID-card QR) and manage breaks;
 * HR sees the daily/weekly/monthly dashboard, late arrivals, absences, overtime, department
 * breakdown, corrections, schedules and CSV/PDF exports. The CEO overview lives in the
 * CEO Command Center. No GPS, camera or facial recognition is used anywhere.
 */

const TABS = [
  { id: "dashboard", label: "attDashboard" },
  { id: "late", label: "lateArrivals" },
  { id: "absences", label: "absences" },
  { id: "overtime", label: "overtime" },
  { id: "corrections", label: "corrections" },
  { id: "schedules", label: "schedules" },
  { id: "exports", label: "reportsExports" },
];

const CITIES = ["", "Nouakchott", "Nouadhibou"];

function statusLabel(t, status) {
  const key = `at_st_${status}`;
  const text = t(key);
  return text === key ? status : text;
}

function optionLabel(t, options, value) {
  const found = options.find((item) => item.value === value);
  return found ? t(found.label) : value;
}

export function minutesToHours(minutes) {
  const value = Number(minutes) || 0;
  return `${Math.floor(value / 60)}h ${String(value % 60).padStart(2, "0")}m`;
}

export function clockTime(value) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "—"
    : date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function initialAttendanceTab() {
  if (typeof window === "undefined") return "dashboard";
  const requested = new URLSearchParams(window.location.search).get("tab");
  if (requested === "clock" || requested === "breaks") return "dashboard";
  if (requested === "leave") {
    // Leave requests and approvals live on their own page: Leave Management.
    window.location.replace("/admin/attendance?section=leave");
    return "dashboard";
  }
  return TABS.some((item) => item.id === requested) ? requested : "dashboard";
}

export default function AttendanceManagementCenter() {
  const { t } = useHrLang();
  const [tab, setTab] = useState(initialAttendanceTab);

  useEffect(() => {
    const requested = new URLSearchParams(window.location.search).get("tab");
    const target = requested === "breaks" ? "hr-breaks" : requested === "clock" ? "hr-clock" : "";
    if (!target) return;
    document.getElementById(target)?.scrollIntoView({ block: "start" });
  }, []);
  const [city, setCity] = useState("");
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [view, setView] = useState("daily");

  const [status, setStatus] = useState(null);
  const [dashboard, setDashboard] = useState(null);
  const [, setMine] = useState(null);
  const [issues, setIssues] = useState(null);
  const [corrections, setCorrections] = useState([]);
  const [schedules, setSchedules] = useState([]);

  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [workMode, setWorkMode] = useState("office");
  const [workLocation, setWorkLocation] = useState("");
  const [scanValue, setScanValue] = useState("");
  const [tabletNumber, setTabletNumber] = useState("");
  const [correction, setCorrection] = useState({
    work_date: "",
    requested_clock_out: "",
    reason: "",
  });
  const [scheduleForm, setScheduleForm] = useState({
    employee_number: "",
    schedule_type: "full_time",
    work_mode: "office",
    arrangement: "",
    timezone: "Africa/Nouakchott",
  });

  const loadCore = useCallback(async () => {
    setLoading(true);
    setError("");
    // The two employee SELF-SERVICE endpoints below only work for an account that is linked
    // to an employee profile. An administrator is normally not an employee, so calling them
    // would always return 403 "No employee record is linked to this account." We probe the
    // caller's own linkage first and skip those calls entirely when there is none, so the
    // admin UI does not generate avoidable failed requests.
    const linkageRes = await fetchEmployeeLinkage().catch(() => null);
    const linked = Boolean(linkageRes?.data?.linked);
    const [statusRes, dashRes, mineRes] = await Promise.all([
      linked ? fetchAttendanceStatus().catch(() => null) : Promise.resolve(null),
      fetchDashboard({ date, city: city || undefined, view }).catch(() => null),
      linked ? fetchMyAttendance({}).catch(() => null) : Promise.resolve(null),
    ]);
    setStatus(statusRes?.data || null);
    setDashboard(dashRes?.data || null);
    setMine(mineRes?.data || null);
    setLoading(false);
  }, [city, date, view]);

  useEffect(() => {
    loadCore();
  }, [loadCore]);

  const loadTab = useCallback(async () => {
    try {
      if (["late", "absences", "overtime"].includes(tab)) {
        const response = await fetchIssues({ kind: tab, date, city: city || undefined });
        setIssues(response.data);
      } else if (tab === "corrections") {
        const response = await fetchCorrections({});
        setCorrections(response.data?.corrections || []);
      } else if (tab === "schedules") {
        const response = await fetchWorkSchedules({ city: city || undefined });
        setSchedules(response.data?.schedules || []);
      }
    } catch (err) {
      setError("Could not load this section.");
    }
  }, [city, date, tab]);

  useEffect(() => {
    loadTab();
  }, [loadTab]);

  const run = async (action, successMessage) => {
    setWorking(true);
    setError("");
    setNotice("");
    try {
      await action();
      setNotice(successMessage);
      await loadCore();
      await loadTab();
    } catch (err) {
      const detail = err?.response?.data?.detail;
      setError(
        typeof detail === "string"
          ? detail
          : err?.response?.status === 403
            ? t("notAuthorizedAction")
            : t("actionFailed")
      );
    } finally {
      setWorking(false);
    }
  };

  const clockedIn = Boolean(status?.clocked_in);
  const onBreak = Boolean(status?.on_break);

  return (
    <HrChrome>
    <section className="attendance">
      <header className="attendance__head">
        <div>
          <span>{t("group")}</span>
          <h2>{t("attendanceOnly")}</h2>
          <p>{t("attLead")}</p>
        </div>
        <div className="attendance__filters">
          <label>
            <span>{t("view")}</span>
            <select value={view} onChange={(event) => setView(event.target.value)}>
              <option value="daily">{t("daily")}</option>
              <option value="weekly">{t("weekly")}</option>
              <option value="monthly">{t("monthly")}</option>
            </select>
          </label>
          <label>
            <span>{t("dateWord")}</span>
            <input type="date" value={date} onChange={(event) => setDate(event.target.value)} />
          </label>
          <label>
            <span>{t("officeWord")}</span>
            <select value={city} onChange={(event) => setCity(event.target.value)}>
              {CITIES.map((item) => (
                <option key={item || "all"} value={item}>
                  {item || t("allOffices")}
                </option>
              ))}
            </select>
          </label>
        </div>
      </header>

      {error ? <InlineError message={error} /> : null}
      {notice ? <AlertBanner tone="success">{notice}</AlertBanner> : null}

      <div className="attendance__grid">
        <section className="attendance__card" id="hr-clock">
          <h3>{t("myClock")}</h3>
          {status?.employee_number ? (
            <p className="attendance__meta">
              {status.employee_number} · {status.city || "—"} ·{" "}
              {clockedIn ? (onBreak ? t("onBreak") : t("clockedInState")) : t("clockedOutState")}
            </p>
          ) : (
            <p className="attendance__meta">{t("noLinked")}</p>
          )}

          <div className="attendance__clock-row">
            <label>
              <span>{t("workMode")}</span>
              <select
                value={workMode}
                onChange={(event) => setWorkMode(event.target.value)}
                aria-label={t("workMode")}
              >
                {WORK_MODES.map((item) => (
                  <option key={item.value} value={item.value}>
                    {t(item.label)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>{t("workLocation")}</span>
              <input
                type="text"
                value={workLocation}
                placeholder="Nouakchott"
                onChange={(event) => setWorkLocation(event.target.value)}
                aria-label={t("workLocation")}
              />
            </label>
          </div>

          <div className="attendance__actions" id="hr-breaks">
            <button
              type="button"
              disabled={working || clockedIn}
              onClick={() =>
                run(
                  () => clockIn({ workMode, workLocation: workLocation || undefined }),
                  t("clockedInMsg")
                )
              }
            >
              {t("clockIn")}
            </button>
            <button
              type="button"
              disabled={working || !clockedIn}
              onClick={() => run(() => clockOut(), t("clockedOutMsg"))}
            >
              {t("clockOut")}
            </button>
            <button
              type="button"
              disabled={working || !clockedIn || onBreak}
              onClick={() => run(() => startBreak(), t("breakStarted"))}
            >
              {t("startBreak")}
            </button>
            <button
              type="button"
              disabled={working || !onBreak}
              onClick={() => run(() => endBreak(), t("breakEnded"))}
            >
              {t("endBreak")}
            </button>
          </div>

          {status?.record ? (
            <dl className="attendance__today">
              <div>
                <dt>{t("clockIn")}</dt>
                <dd>{clockTime(status.record.clock_in)}</dd>
              </div>
              <div>
                <dt>{t("clockOut")}</dt>
                <dd>{clockTime(status.record.clock_out)}</dd>
              </div>
              <div>
                <dt>{t("breakLabel")}</dt>
                <dd>{minutesToHours(status.record.break_minutes)}</dd>
              </div>
              <div>
                <dt>{t("worked")}</dt>
                <dd>{minutesToHours(status.record.worked_minutes)}</dd>
              </div>
              <div>
                <dt>{t("overtime")}</dt>
                <dd>{minutesToHours(status.record.overtime_minutes)}</dd>
              </div>
            </dl>
          ) : null}
        </section>

        <section className="attendance__card">
          <h3>{t("officeMethods")}</h3>
          <p className="attendance__meta">{t("qrNote")}</p>
          <label>
            <span>{t("tabletNumber")}</span>
            <input
              type="text"
              value={tabletNumber}
              placeholder="YAM110001LAR"
              onChange={(event) => setTabletNumber(event.target.value)}
              aria-label={t("tabletNumber")}
            />
          </label>
          <div className="attendance__actions">
            <button
              type="button"
              disabled={working || !tabletNumber}
              onClick={() =>
                run(
                  () => clockInByTablet(tabletNumber, { workMode: "office" }),
                  t("tabletDone")
                )
              }
            >
              {t("tabletClock")}
            </button>
          </div>
          <label>
            <span>{t("qrValue")}</span>
            <input
              type="text"
              value={scanValue}
              placeholder={t("at_qrPh")}
              onChange={(event) => setScanValue(event.target.value)}
              aria-label={t("qrValue")}
            />
          </label>
          <div className="attendance__actions">
            <button
              type="button"
              disabled={working || !scanValue}
              onClick={() => run(() => clockInByQr(scanValue), t("at_qrDone"))}
            >
              {t("at_qrClock")}
            </button>
          </div>
        </section>
      </div>

      <nav className="attendance__tabs">
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            className={tab === item.id ? "is-active" : undefined}
            onClick={() => setTab(item.id)}
          >
            {t(item.label)}
          </button>
        ))}
      </nav>

      {loading ? (
        <TableSkeleton rows={4} />
      ) : tab === "dashboard" && dashboard ? (
        <>
          <div className="attendance__stats">
            {[
              [t("at_totalEmployees"), dashboard.total_employees],
              [t("at_working"), dashboard.working],
              [t("at_officeWorking"), dashboard.office_working],
              [t("at_remoteWorking"), dashboard.remote_working],
              [t("at_onBreak"), dashboard.on_break],
              [t("at_late"), dashboard.late_arrivals],
              [t("at_absent"), dashboard.absent],
              [t("at_onLeave"), dashboard.on_approved_leave],
              [t("at_completed"), dashboard.completed_shifts],
              [t("at_missedOut"), dashboard.missed_clock_outs],
              [t("at_overtime"), minutesToHours(dashboard.overtime_minutes)],
            ].map(([label, value]) => (
              <article key={label}>
                <span>{label}</span>
                <b>{value}</b>
              </article>
            ))}
          </div>

          {dashboard.holiday ? (
            <p className="attendance__meta">
              {t("at_holiday")}: {dashboard.holiday.name} ({dashboard.holiday.date})
            </p>
          ) : null}

          <h3>{t("at_deptAttendance")}</h3>
          {dashboard.departments?.length ? (
            <table className="attendance__table">
              <thead>
                <tr>
                  <th>{t("at_department")}</th>
                  <th>{t("at_present")}</th>
                  <th>{t("at_lateShort")}</th>
                  <th>{t("at_remoteShort")}</th>
                  <th>{t("at_completedShort")}</th>
                  <th>{t("at_overtime")}</th>
                </tr>
              </thead>
              <tbody>
                {dashboard.departments.map((row) => (
                  <tr key={row.department}>
                    <td>{row.department}</td>
                    <td>{row.present}</td>
                    <td>{row.late}</td>
                    <td>{row.remote}</td>
                    <td>{row.completed}</td>
                    <td>{minutesToHours(row.overtime_minutes)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="attendance__meta">{t("at_noAttendance")}</p>
          )}

          {dashboard.period ? (
            <>
              <h3>{dashboard.view === "weekly" ? t("at_weeklyTotals") : t("at_monthlyTotals")}</h3>
              <p className="attendance__meta">
                {dashboard.period.start} → {dashboard.period.end} · {t("at_workedLc")}{" "}
                {minutesToHours(dashboard.period.totals.worked_minutes)} · {t("at_overtimeLc")}{" "}
                {dashboard.period.totals.overtime_hours}h · {t("at_breaksLc")}{" "}
                {minutesToHours(dashboard.period.totals.break_minutes)}
              </p>
            </>
          ) : null}
        </>
      ) : null}

      {tab === "corrections" ? (
        <>
          <h3>{t("at_reqCorrection")}</h3>
          <p className="attendance__meta">
            {t("at_corrNote")}
          </p>
          <div className="attendance__clock-row">
            <label>
              <span>{t("at_workDate")}</span>
              <input
                type="date"
                value={correction.work_date}
                onChange={(event) =>
                  setCorrection({ ...correction, work_date: event.target.value })
                }
                aria-label={t("at_workDate")}
              />
            </label>
            <label>
              <span>{t("at_corrOut")}</span>
              <input
                type="datetime-local"
                value={correction.requested_clock_out}
                onChange={(event) =>
                  setCorrection({ ...correction, requested_clock_out: event.target.value })
                }
                aria-label={t("at_corrOut")}
              />
            </label>
          </div>
          <label>
            <span>{t("at_reason")}</span>
            <input
              type="text"
              value={correction.reason}
              onChange={(event) => setCorrection({ ...correction, reason: event.target.value })}
              aria-label={t("at_reason")}
            />
          </label>
          <div className="attendance__actions">
            <button
              type="button"
              disabled={working || !correction.work_date || !correction.reason}
              onClick={() =>
                run(
                  () =>
                    requestCorrection({
                      work_date: correction.work_date,
                      requested_clock_out: correction.requested_clock_out
                        ? new Date(correction.requested_clock_out).toISOString()
                        : undefined,
                      reason: correction.reason,
                    }),
                  t("at_corrSubmitted")
                )
              }
            >
              {t("at_submit")}
            </button>
          </div>

          <h3>{t("at_corrRequests")}</h3>
          <table className="attendance__table">
            <thead>
              <tr>
                <th>{t("at_employee")}</th>
                <th>{t("at_date")}</th>
                <th>{t("at_reason")}</th>
                <th>{t("at_status")}</th>
                <th>{t("at_review")}</th>
              </tr>
            </thead>
            <tbody>
              {corrections.map((row) => (
                <tr key={row.id}>
                  <td>
                    {row.employee_name} ({row.employee_number})
                  </td>
                  <td>{row.work_date}</td>
                  <td>{row.reason}</td>
                  <td>{statusLabel(t, row.status)}</td>
                  <td>
                    {row.status === "pending" ? (
                      <>
                        <button
                          type="button"
                          disabled={working}
                          onClick={() =>
                            run(() => reviewCorrection(row.id, "approve"), t("at_corrApproved"))
                          }
                        >
                          {t("at_approve")}
                        </button>{" "}
                        <button
                          type="button"
                          disabled={working}
                          onClick={() =>
                            run(() => reviewCorrection(row.id, "reject"), t("at_corrRejected"))
                          }
                        >
                          {t("at_reject")}
                        </button>
                      </>
                    ) : (
                      "—"
                    )}
                  </td>
                </tr>
              ))}
              {corrections.length === 0 ? (
                <tr>
                  <td colSpan={5}>{t("at_noCorr")}</td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </>
      ) : null}

      {["late", "absences", "overtime"].includes(tab) ? (
        <>
          <h3>
            {tab === "late" ? t("lateArrivals") : tab === "absences" ? t("absences") : t("overtime")}
          </h3>
          {tab === "absences" ? (
            <>
              <h4>{t("at_onLeave")}</h4>
              <ul>
                {(issues?.on_leave || []).map((row) => (
                  <li key={row.employee_number}>
                    {row.employee_name} ({row.employee_number})
                  </li>
                ))}
                {(issues?.on_leave || []).length === 0 ? <li>{t("at_none")}</li> : null}
              </ul>
              <h4>{t("at_absent")}</h4>
              <ul>
                {(issues?.absent || []).map((row) => (
                  <li key={row.employee_number}>
                    {row.employee_name} ({row.employee_number})
                  </li>
                ))}
                {(issues?.absent || []).length === 0 ? <li>{t("at_none")}</li> : null}
              </ul>
            </>
          ) : (
            <table className="attendance__table">
              <thead>
                <tr>
                  <th>{t("at_employee")}</th>
                  <th>{tab === "late" ? t("at_lateCol") : t("at_overtime")}</th>
                  <th>{t("at_worked")}</th>
                </tr>
              </thead>
              <tbody>
                {(issues?.rows || []).map((row) => (
                  <tr key={row.employee_number}>
                    <td>
                      {row.employee_name} ({row.employee_number})
                    </td>
                    <td>
                      {minutesToHours(tab === "late" ? row.late_minutes : row.overtime_minutes)}
                    </td>
                    <td>{row.worked_minutes ? minutesToHours(row.worked_minutes) : "—"}</td>
                  </tr>
                ))}
                {(issues?.rows || []).length === 0 ? (
                  <tr>
                    <td colSpan={3}>{t("at_nothing")}</td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          )}
        </>
      ) : null}

      {tab === "schedules" ? (
        <>
          <h3>{t("at_assign")}</h3>
          <p className="attendance__meta">
            {t("at_scheduleNote")}
          </p>
          <div className="attendance__clock-row">
            <label>
              <span>{t("at_employeeNumber")}</span>
              <input
                type="text"
                value={scheduleForm.employee_number}
                onChange={(event) =>
                  setScheduleForm({ ...scheduleForm, employee_number: event.target.value })
                }
                aria-label={t("at_employeeNumber")}
              />
            </label>
            <label>
              <span>{t("at_schedule")}</span>
              <select
                value={scheduleForm.schedule_type}
                onChange={(event) =>
                  setScheduleForm({ ...scheduleForm, schedule_type: event.target.value })
                }
                aria-label={t("at_schedule")}
              >
                {SCHEDULE_TYPES.map((item) => (
                  <option key={item.value} value={item.value}>
                    {t(item.label)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>{t("at_workMode")}</span>
              <select
                value={scheduleForm.work_mode}
                onChange={(event) =>
                  setScheduleForm({ ...scheduleForm, work_mode: event.target.value })
                }
                aria-label={t("at_workMode")}
              >
                {WORK_MODES.map((item) => (
                  <option key={item.value} value={item.value}>
                    {t(item.label)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>{t("at_arrangement")}</span>
              <input
                type="text"
                value={scheduleForm.arrangement}
                placeholder={t("at_arrangementPh")}
                onChange={(event) =>
                  setScheduleForm({ ...scheduleForm, arrangement: event.target.value })
                }
                aria-label={t("at_arrangement")}
              />
            </label>
            <label>
              <span>{t("at_timezone")}</span>
              <input
                type="text"
                value={scheduleForm.timezone}
                onChange={(event) =>
                  setScheduleForm({ ...scheduleForm, timezone: event.target.value })
                }
                aria-label={t("at_timezone")}
              />
            </label>
          </div>
          <div className="attendance__actions">
            <button
              type="button"
              disabled={working || !scheduleForm.employee_number}
              onClick={() => run(() => saveWorkSchedule(scheduleForm), t("at_scheduleSaved"))}
            >
              {t("at_saveSchedule")}
            </button>
          </div>

          <h4>{t("at_assigned")}</h4>
          <table className="attendance__table">
            <thead>
              <tr>
                <th>{t("at_employee")}</th>
                <th>{t("at_department")}</th>
                <th>{t("at_office")}</th>
                <th>{t("at_schedule")}</th>
                <th>{t("at_workMode")}</th>
                <th>{t("at_tz")}</th>
              </tr>
            </thead>
            <tbody>
              {schedules.map((row) => (
                <tr key={row.employee_number}>
                  <td>
                    {row.employee_name} ({row.employee_number})
                  </td>
                  <td>{row.department || "—"}</td>
                  <td>{row.office}</td>
                  <td>{optionLabel(t, SCHEDULE_TYPES, row.schedule_type)}</td>
                  <td>{optionLabel(t, WORK_MODES, row.work_mode)}</td>
                  <td>{row.timezone}</td>
                </tr>
              ))}
              {schedules.length === 0 ? (
                <tr>
                  <td colSpan={6}>{t("at_noSchedules")}</td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </>
      ) : null}

     {tab === "exports" ? (
        <>
          <h3>{t("at_exportsTitle")}</h3>
          <p className="attendance__meta">
            {t("at_exportsNote")}
          </p>
          <div className="attendance__actions">
            {[
              [t("at_exDaily"), { format: "csv" }],
              [t("at_exDailyPdf"), { format: "pdf" }],
              [t("at_exDept"), { format: "csv", group: "department" }],
              [t("at_exMode"), { format: "csv", group: "work_mode" }],
              [t("at_exRemote"), { format: "csv", work_mode: "remote" }],
            ].map(([label, options]) => (
              <button
                key={label}
                type="button"
                disabled={working}
                onClick={() =>
                  run(
                    () =>
                      exportAttendance({
                        start: date,
                        end: date,
                        city: city || undefined,
                        ...options,
                      }),
                    `${label} — ${t("at_downloaded")}`
                  )
                }
              >
                {label}
              </button>
            ))}
          </div>
        </>
      ) : null}
    </section>
    </HrChrome>
  );
}
