import React, { useCallback, useEffect, useMemo, useState } from "react";

import { AdminShellPage } from "../layouts/AdminShell";
import { usePermissions } from "../permissions/PermissionContext";
import {
  closeCandidate,
  createCandidate,
  decideCandidate,
  deriveEmployeeTier,
  fetchCandidates,
  fetchInterviews,
  fetchOnboarding,
  interviewAction,
  registerCandidate,
  scheduleInterview,
  submitCandidate,
  verifyCandidate,
} from "./employeesApi";
import EmployeeRegistrationForm from "./EmployeeRegistrationForm";
import HrChrome, { useHrLang } from "./HrChrome";
import { RecruitmentBody } from "./HrPages";
import {
  Badge,
  Collapsible,
  Field,
  Notice,
  PageHeader,
  Stat,
  Toolbar,
  useAction,
  useFilteredRows,
  useUrlTab,
  HrTabs,
} from "./HrWidgets";
import "../beta/BetaDashboard.css";
import "./EmployeeManagementCenter.css";

/**
 * Recruitment & Onboarding — the five steps from a first application to a working employee:
 *   applications -> verification -> interviews -> CEO approval -> registration & onboarding.
 * Every step is a human decision recorded in the audit log; nothing here hires, scores or
 * approves automatically, and only the CEO tier can approve a hire.
 */

const TABS = ["applications", "verification", "interviews", "ceo", "onboarding"];
const FLOW = ["applied", "verified", "interview", "pending_ceo", "ceo_approved", "registered"];
const CITIES = ["Nouakchott", "Nouadhibou"];
const CHECKS = ["identity_verified", "references_verified", "qualifications_verified"];
const CHECK_LABELS = {
  identity_verified: "checkIdentity",
  references_verified: "checkReferences",
  qualifications_verified: "checkQualifications",
};
const CHECKLIST = ["photo", "signature", "identity_document", "contract", "id_card"];
const CHECKLIST_LABELS = {
  photo: "stepPhoto",
  signature: "stepSignature",
  identity_document: "stepIdentity",
  contract: "stepContract",
  id_card: "stepIdCard",
};
const EMPTY_CANDIDATE = {
  full_name: "",
  phone: "",
  email: "",
  position: "",
  department: "",
  office_city: CITIES[0],
  source: "",
  notes: "",
};

function useCandidates() {
  const [rows, setRows] = useState([]);
  const [counts, setCounts] = useState({});
  const [denied, setDenied] = useState(false);
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    try {
      const res = await fetchCandidates();
      setRows(res.data?.results || []);
      setCounts(res.data?.counts || {});
      setDenied(false);
    } catch (err) {
      setRows([]);
      setDenied(err?.response?.status === 403);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  return { rows, counts, denied, loading, load };
}

function stageTone(stage) {
  if (stage === "registered" || stage === "ceo_approved") return "ok";
  if (stage === "rejected" || stage === "withdrawn") return "bad";
  return "";
}

function Feedback({ action }) {
  return (
    <>
      <Notice tone="error">{action.message}</Notice>
      <Notice>{action.notice}</Notice>
    </>
  );
}

/* ───────────────────────────── 1. Candidate applications ───────────────────────────── */

function ApplicationsTab({ cand }) {
  const { t } = useHrLang();
  const { permissions } = usePermissions();
  const tier = useMemo(() => deriveEmployeeTier(permissions), [permissions]);
  const [form, setForm] = useState(EMPTY_CANDIDATE);
  const [query, setQuery] = useState("");
  const [stage, setStage] = useState("");
  const action = useAction(cand.load, t);
  const searched = useFilteredRows(
    cand.rows,
    (row) => `${row.reference} ${row.full_name} ${row.position} ${row.department} ${row.phone} ${row.email}`,
    query
  );
  const visible = stage ? searched.filter((row) => row.stage === stage) : searched;
  const set = (field) => (event) => setForm({ ...form, [field]: event.target.value });

  async function onSave(event) {
    event.preventDefault();
    if (await action.run(() => createCandidate(form), "candidateSaved")) setForm(EMPTY_CANDIDATE);
  }

  return (
    <>
      <PageHeader title={t("tabApplications")} lead={t("applicationsLead")} />
      <div className="yala-hr__grid">
        {FLOW.map((key) => (
          <Stat key={key} label={t(`candStage_${key}`)} value={cand.counts[key] ?? 0} />
        ))}
      </div>

      <Collapsible title={t("newApplication")}>
        <form className="yala-hr__form" onSubmit={onSave}>
          <Field id="cand-name" label={t("fullName")}>
            <input id="cand-name" value={form.full_name} onChange={set("full_name")} required />
          </Field>
          <Field id="cand-phone" label={t("phone")}>
            <input id="cand-phone" type="tel" value={form.phone} onChange={set("phone")} />
          </Field>
          <Field id="cand-email" label={t("email")}>
            <input id="cand-email" type="email" value={form.email} onChange={set("email")} />
          </Field>
          <Field id="cand-position" label={t("position")}>
            <input id="cand-position" value={form.position} onChange={set("position")} />
          </Field>
          <Field id="cand-department" label={t("department")}>
            <input id="cand-department" value={form.department} onChange={set("department")} />
          </Field>
          <Field id="cand-city" label={t("city")}>
            <select id="cand-city" value={form.office_city} onChange={set("office_city")}>
              {CITIES.map((city) => <option key={city} value={city}>{city}</option>)}
            </select>
          </Field>
          <Field id="cand-source" label={t("applicationSource")}>
            <input id="cand-source" value={form.source} onChange={set("source")} />
          </Field>
          <Field id="cand-notes" label={t("notes")}>
            <textarea id="cand-notes" value={form.notes} onChange={set("notes")} />
          </Field>
          <div className="yala-hr__actions">
            <button type="submit" className="yala-hr__btn">{t("save")}</button>
          </div>
        </form>
      </Collapsible>
      <Feedback action={action} />

      <Collapsible title={t("tabApplications")}>
        <Toolbar>
          <input type="search" value={query} placeholder={t("search")} aria-label={t("search")} onChange={(e) => setQuery(e.target.value)} />
          <select value={stage} aria-label={t("stage")} onChange={(e) => setStage(e.target.value)}>
            <option value="">{t("allStatuses")}</option>
            {[...FLOW, "rejected", "withdrawn"].map((key) => <option key={key} value={key}>{t(`candStage_${key}`)}</option>)}
          </select>
        </Toolbar>
        <div className="yala-hr__table-wrap">
          <table className="yala-hr__table">
            <thead>
              <tr>
                <th scope="col">{t("reference")}</th>
                <th scope="col">{t("fullName")}</th>
                <th scope="col">{t("position")}</th>
                <th scope="col">{t("department")}</th>
                <th scope="col">{t("applicationDate")}</th>
                <th scope="col">{t("stage")}</th>
                <th scope="col" />
              </tr>
            </thead>
            <tbody>
              {cand.loading ? <tr><td colSpan={7}>{t("loading")}</td></tr> : null}
              {!cand.loading && visible.map((row) => (
                <tr key={row.id}>
                  <td>{row.reference}</td>
                  <td>{row.full_name}</td>
                  <td>{row.position || "—"}</td>
                  <td>{row.department || "—"}</td>
                  <td>{row.applied_on}</td>
                  <td><Badge tone={stageTone(row.stage)}>{t(`candStage_${row.stage}`)}</Badge></td>
                  <td className="yala-hr__row-actions">
                    {["applied", "verified", "interview"].includes(row.stage) ? (
                      <button type="button" className="yala-hr__btn yala-hr__btn--ghost yala-hr__btn--small" onClick={() => action.run(() => closeCandidate(row.id, "withdraw"), "candidateClosed")}>
                        {t("withdraw")}
                      </button>
                    ) : null}
                    {tier.canManage && ["applied", "verified", "interview"].includes(row.stage) ? (
                      <button type="button" className="yala-hr__btn yala-hr__btn--danger yala-hr__btn--small" onClick={() => action.run(() => closeCandidate(row.id, "reject"), "candidateClosed")}>
                        {t("reject")}
                      </button>
                    ) : null}
                  </td>
                </tr>
              ))}
              {!cand.loading && visible.length === 0 ? <tr><td colSpan={7}>{t("noCandidates")}</td></tr> : null}
            </tbody>
          </table>
        </div>
      </Collapsible>
    </>
  );
}

/* ───────────────────────────── 2. Candidate verification ───────────────────────────── */

function VerifyRow({ row, canVerify, onSave }) {
  const { t } = useHrLang();
  const [checks, setChecks] = useState(() => Object.fromEntries(CHECKS.map((key) => [key, Boolean(row[key])])));
  const [notes, setNotes] = useState(row.verification_notes || "");
  return (
    <tr>
      <td>{row.reference}</td>
      <td>{row.full_name}<br /><small>{row.position}</small></td>
      <td>
        {CHECKS.map((key) => (
          <label key={key} className="yala-hr__check">
            <input
              type="checkbox"
              checked={checks[key]}
              disabled={!canVerify}
              onChange={(event) => setChecks({ ...checks, [key]: event.target.checked })}
            />
            {t(CHECK_LABELS[key])}
          </label>
        ))}
      </td>
      <td>
        <input
          value={notes}
          disabled={!canVerify}
          aria-label={`${t("notes")} ${row.reference}`}
          onChange={(event) => setNotes(event.target.value)}
        />
      </td>
      <td><Badge tone={stageTone(row.stage)}>{t(`candStage_${row.stage}`)}</Badge></td>
      <td className="yala-hr__row-actions">
        {canVerify ? (
          <button type="button" className="yala-hr__btn yala-hr__btn--small" onClick={() => onSave(row, { ...checks, verification_notes: notes })}>
            {t("saveChecks")}
          </button>
        ) : null}
      </td>
    </tr>
  );
}

function VerificationTab({ cand }) {
  const { t } = useHrLang();
  const { permissions } = usePermissions();
  const tier = useMemo(() => deriveEmployeeTier(permissions), [permissions]);
  const action = useAction(cand.load, t);
  const [query, setQuery] = useState("");
  const open = cand.rows.filter((row) => row.stage === "applied" || row.stage === "verified");
  const visible = useFilteredRows(open, (row) => `${row.reference} ${row.full_name} ${row.position}`, query);

  return (
    <>
      <PageHeader title={t("tabVerification")} lead={t("verificationLead")} />
      {!tier.canManage ? <Notice>{t("hrManagerOnly")}</Notice> : null}
      <Feedback action={action} />
      <Collapsible title={t("candidatesToVerify")}>
        <Toolbar>
          <input type="search" value={query} placeholder={t("search")} aria-label={t("search")} onChange={(e) => setQuery(e.target.value)} />
        </Toolbar>
        <div className="yala-hr__table-wrap">
          <table className="yala-hr__table">
            <thead>
              <tr>
                <th scope="col">{t("reference")}</th>
                <th scope="col">{t("fullName")}</th>
                <th scope="col">{t("verificationChecks")}</th>
                <th scope="col">{t("notes")}</th>
                <th scope="col">{t("stage")}</th>
                <th scope="col" />
              </tr>
            </thead>
            <tbody>
              {visible.map((row) => (
                <VerifyRow
                  key={`${row.id}-${row.verified_at || ""}`}
                  row={row}
                  canVerify={tier.canManage}
                  onSave={(item, body) => action.run(() => verifyCandidate(item.id, body), "checksSaved")}
                />
              ))}
              {visible.length === 0 ? <tr><td colSpan={6}>{t("noCandidates")}</td></tr> : null}
            </tbody>
          </table>
        </div>
      </Collapsible>
    </>
  );
}

/* ───────────────────────────── 3. Interviews ───────────────────────────── */

const EMPTY_INTERVIEW = { candidateId: "", scheduled_at: "", mode: "in_person", location: "", interviewer_name: "" };

function InterviewRow({ row, onAct }) {
  const { t } = useHrLang();
  const [completing, setCompleting] = useState(false);
  const [result, setResult] = useState({ score: "3", recommendation: "hold", notes: "" });
  const when = row.scheduled_at ? String(row.scheduled_at).replace("T", " ").slice(0, 16) : "—";
  return (
    <>
      <tr>
        <td>{row.candidate_reference}</td>
        <td>{row.candidate_name}</td>
        <td>{when}</td>
        <td>{t(`mode_${row.mode}`)}{row.location ? ` · ${row.location}` : ""}</td>
        <td>{row.interviewer_name || "—"}</td>
        <td>
          <Badge tone={row.status === "completed" ? "ok" : row.status === "scheduled" ? "" : "bad"}>{t(`interview_${row.status}`)}</Badge>
          {row.status === "completed" ? <small> {row.score}/5 · {t(`rec_${row.recommendation}`)}</small> : null}
        </td>
        <td className="yala-hr__row-actions">
          {row.status === "scheduled" ? (
            <>
              <button type="button" className="yala-hr__btn yala-hr__btn--small" onClick={() => setCompleting(!completing)}>{t("recordResult")}</button>
              <button type="button" className="yala-hr__btn yala-hr__btn--ghost yala-hr__btn--small" onClick={() => onAct(() => interviewAction(row.id, "cancel"), "interviewUpdated")}>{t("cancel")}</button>
              <button type="button" className="yala-hr__btn yala-hr__btn--danger yala-hr__btn--small" onClick={() => onAct(() => interviewAction(row.id, "no-show"), "interviewUpdated")}>{t("noShow")}</button>
            </>
          ) : null}
        </td>
      </tr>
      {completing ? (
        <tr>
          <td colSpan={7}>
            <form
              className="yala-hr__form"
              onSubmit={async (event) => {
                event.preventDefault();
                if (await onAct(() => interviewAction(row.id, "complete", result), "interviewUpdated")) setCompleting(false);
              }}
            >
              <Field id={`score-${row.id}`} label={t("interviewScore")}>
                <select id={`score-${row.id}`} value={result.score} onChange={(e) => setResult({ ...result, score: e.target.value })}>
                  {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
                </select>
              </Field>
              <Field id={`rec-${row.id}`} label={t("recommendation")}>
                <select id={`rec-${row.id}`} value={result.recommendation} onChange={(e) => setResult({ ...result, recommendation: e.target.value })}>
                  {["hire", "hold", "reject"].map((key) => <option key={key} value={key}>{t(`rec_${key}`)}</option>)}
                </select>
              </Field>
              <Field id={`inotes-${row.id}`} label={t("notes")}>
                <input id={`inotes-${row.id}`} value={result.notes} onChange={(e) => setResult({ ...result, notes: e.target.value })} />
              </Field>
              <div className="yala-hr__actions">
                <button type="submit" className="yala-hr__btn">{t("save")}</button>
              </div>
            </form>
          </td>
        </tr>
      ) : null}
    </>
  );
}

function InterviewsTab({ cand }) {
  const { t } = useHrLang();
  const { permissions } = usePermissions();
  const tier = useMemo(() => deriveEmployeeTier(permissions), [permissions]);
  const [interviews, setInterviews] = useState([]);
  const [form, setForm] = useState(EMPTY_INTERVIEW);
  const [query, setQuery] = useState("");
  const loadInterviews = useCallback(async () => {
    try {
      const res = await fetchInterviews();
      setInterviews(Array.isArray(res.data) ? res.data : []);
    } catch {
      setInterviews([]);
    }
  }, []);
  useEffect(() => {
    loadInterviews();
  }, [loadInterviews]);
  const reload = async () => {
    await Promise.all([loadInterviews(), cand.load()]);
  };
  const action = useAction(reload, t);
  const eligible = cand.rows.filter((row) => row.stage === "verified" || row.stage === "interview");
  const readyForCeo = cand.rows.filter((row) => row.stage === "interview");
  const visible = useFilteredRows(interviews, (row) => `${row.candidate_reference} ${row.candidate_name} ${row.interviewer_name}`, query);
  const set = (field) => (event) => setForm({ ...form, [field]: event.target.value });

  async function onSchedule(event) {
    event.preventDefault();
    const { candidateId, ...body } = form;
    if (await action.run(() => scheduleInterview(candidateId, body), "interviewScheduled")) setForm(EMPTY_INTERVIEW);
  }

  return (
    <>
      <PageHeader title={t("tabInterviews")} lead={t("interviewsLead")} />
      <Collapsible title={t("scheduleInterview")}>
        <form className="yala-hr__form" onSubmit={onSchedule}>
          <Field id="int-candidate" label={t("candidate")}>
            <select id="int-candidate" value={form.candidateId} onChange={set("candidateId")} required>
              <option value="" />
              {eligible.map((row) => <option key={row.id} value={row.id}>{`${row.reference} — ${row.full_name}`}</option>)}
            </select>
          </Field>
          <Field id="int-when" label={t("interviewDate")}>
            <input id="int-when" type="datetime-local" value={form.scheduled_at} onChange={set("scheduled_at")} required />
          </Field>
          <Field id="int-mode" label={t("interviewMode")}>
            <select id="int-mode" value={form.mode} onChange={set("mode")}>
              {["in_person", "phone", "video"].map((key) => <option key={key} value={key}>{t(`mode_${key}`)}</option>)}
            </select>
          </Field>
          <Field id="int-location" label={t("location")}>
            <input id="int-location" value={form.location} onChange={set("location")} />
          </Field>
          <Field id="int-interviewer" label={t("interviewer")}>
            <input id="int-interviewer" value={form.interviewer_name} onChange={set("interviewer_name")} />
          </Field>
          <div className="yala-hr__actions">
            <button type="submit" className="yala-hr__btn">{t("save")}</button>
          </div>
        </form>
      </Collapsible>
      <Feedback action={action} />

      <Collapsible title={t("interviewList")}>
        <Toolbar>
          <input type="search" value={query} placeholder={t("search")} aria-label={t("search")} onChange={(e) => setQuery(e.target.value)} />
        </Toolbar>
        <div className="yala-hr__table-wrap">
          <table className="yala-hr__table">
            <thead>
              <tr>
                <th scope="col">{t("reference")}</th>
                <th scope="col">{t("candidate")}</th>
                <th scope="col">{t("interviewDate")}</th>
                <th scope="col">{t("interviewMode")}</th>
                <th scope="col">{t("interviewer")}</th>
                <th scope="col">{t("status")}</th>
                <th scope="col" />
              </tr>
            </thead>
            <tbody>
              {visible.map((row) => <InterviewRow key={`${row.id}-${row.status}`} row={row} onAct={action.run} />)}
              {visible.length === 0 ? <tr><td colSpan={7}>{t("noInterviews")}</td></tr> : null}
            </tbody>
          </table>
        </div>
      </Collapsible>

      <Collapsible title={t("submitToCeo")}>
        <p className="yala-hr__empty">{t("submitNote")}</p>
        <div className="yala-hr__table-wrap">
          <table className="yala-hr__table">
            <thead>
              <tr>
                <th scope="col">{t("reference")}</th>
                <th scope="col">{t("candidate")}</th>
                <th scope="col">{t("position")}</th>
                <th scope="col" />
              </tr>
            </thead>
            <tbody>
              {readyForCeo.map((row) => (
                <tr key={row.id}>
                  <td>{row.reference}</td>
                  <td>{row.full_name}</td>
                  <td>{row.position || "—"}</td>
                  <td className="yala-hr__row-actions">
                    {tier.canManage ? (
                      <button type="button" className="yala-hr__btn yala-hr__btn--small" onClick={() => action.run(() => submitCandidate(row.id), "submittedToCeo")}>
                        {t("submitToCeo")}
                      </button>
                    ) : null}
                  </td>
                </tr>
              ))}
              {readyForCeo.length === 0 ? <tr><td colSpan={4}>{t("noCandidates")}</td></tr> : null}
            </tbody>
          </table>
        </div>
      </Collapsible>
    </>
  );
}

/* ───────────────────────────── 4. CEO approval ───────────────────────────── */

function CeoTab({ cand }) {
  const { t } = useHrLang();
  const { permissions } = usePermissions();
  const tier = useMemo(() => deriveEmployeeTier(permissions), [permissions]);
  const action = useAction(cand.load, t);
  const [notes, setNotes] = useState({});
  const pending = cand.rows.filter((row) => row.stage === "pending_ceo");
  const decided = cand.rows.filter((row) => row.decided_at);

  return (
    <>
      <PageHeader title={t("tabCeo")} lead={t("ceoLead")} />
      {!tier.canAdminister ? <Notice>{t("ceoOnlyNote")}</Notice> : null}
      <Feedback action={action} />
      <Collapsible title={t("awaitingCeo")}>
        <div className="yala-hr__table-wrap">
          <table className="yala-hr__table">
            <thead>
              <tr>
                <th scope="col">{t("reference")}</th>
                <th scope="col">{t("candidate")}</th>
                <th scope="col">{t("position")}</th>
                <th scope="col">{t("department")}</th>
                <th scope="col">{t("decisionNote")}</th>
                <th scope="col" />
              </tr>
            </thead>
            <tbody>
              {pending.map((row) => (
                <tr key={row.id}>
                  <td>{row.reference}</td>
                  <td>{row.full_name}</td>
                  <td>{row.position || "—"}</td>
                  <td>{row.department || "—"}</td>
                  <td>
                    <input
                      value={notes[row.id] || ""}
                      disabled={!tier.canAdminister}
                      aria-label={`${t("decisionNote")} ${row.reference}`}
                      onChange={(event) => setNotes({ ...notes, [row.id]: event.target.value })}
                    />
                  </td>
                  <td className="yala-hr__row-actions">
                    {tier.canAdminister ? (
                      <>
                        <button type="button" className="yala-hr__btn yala-hr__btn--small" onClick={() => action.run(() => decideCandidate(row.id, "approve", notes[row.id] || ""), "ceoApproved")}>
                          {t("ceoApprove")}
                        </button>
                        <button type="button" className="yala-hr__btn yala-hr__btn--danger yala-hr__btn--small" onClick={() => action.run(() => decideCandidate(row.id, "reject", notes[row.id] || ""), "rejectedMsg")}>
                          {t("reject")}
                        </button>
                      </>
                    ) : null}
                  </td>
                </tr>
              ))}
              {pending.length === 0 ? <tr><td colSpan={6}>{t("noCandidates")}</td></tr> : null}
            </tbody>
          </table>
        </div>
      </Collapsible>

      <Collapsible title={t("ceoDecisions")} defaultOpen={false}>
        <div className="yala-hr__table-wrap">
          <table className="yala-hr__table">
            <thead>
              <tr>
                <th scope="col">{t("reference")}</th>
                <th scope="col">{t("candidate")}</th>
                <th scope="col">{t("stage")}</th>
                <th scope="col">{t("decisionNote")}</th>
                <th scope="col">{t("decidedOn")}</th>
              </tr>
            </thead>
            <tbody>
              {decided.map((row) => (
                <tr key={row.id}>
                  <td>{row.reference}</td>
                  <td>{row.full_name}</td>
                  <td><Badge tone={stageTone(row.stage)}>{t(`candStage_${row.stage}`)}</Badge></td>
                  <td>{row.decision_note || "—"}</td>
                  <td>{String(row.decided_at).slice(0, 10)}</td>
                </tr>
              ))}
              {decided.length === 0 ? <tr><td colSpan={5}>{t("noCandidates")}</td></tr> : null}
            </tbody>
          </table>
        </div>
      </Collapsible>
    </>
  );
}

/* ───────────────────────── 5. Registration & onboarding ───────────────────────── */

function RegisterCandidateRow({ row, onRegister }) {
  const { t } = useHrLang();
  const [form, setForm] = useState({
    department: row.department || "",
    job_title: row.position || "",
    employment_start_date: "",
    date_of_birth: "",
  });
  const set = (field) => (event) => setForm({ ...form, [field]: event.target.value });
  return (
    <tr>
      <td>{row.reference}</td>
      <td>{row.full_name}</td>
      <td><input aria-label={`${t("department")} ${row.reference}`} value={form.department} onChange={set("department")} /></td>
      <td><input aria-label={`${t("jobTitle")} ${row.reference}`} value={form.job_title} onChange={set("job_title")} /></td>
      <td><input type="date" aria-label={`${t("startDate")} ${row.reference}`} value={form.employment_start_date} onChange={set("employment_start_date")} /></td>
      <td><input type="date" aria-label={`${t("dob")} ${row.reference}`} value={form.date_of_birth} onChange={set("date_of_birth")} /></td>
      <td className="yala-hr__row-actions">
        <button type="button" className="yala-hr__btn yala-hr__btn--small" onClick={() => onRegister(row, form)}>
          {t("registerEmployee")}
        </button>
      </td>
    </tr>
  );
}

function OnboardingTab({ cand }) {
  const { t } = useHrLang();
  const { permissions } = usePermissions();
  const tier = useMemo(() => deriveEmployeeTier(permissions), [permissions]);
  const [checklist, setChecklist] = useState([]);
  const [denied, setDenied] = useState(false);
  const [query, setQuery] = useState("");
  const loadChecklist = useCallback(async () => {
    try {
      const res = await fetchOnboarding();
      setChecklist(Array.isArray(res.data) ? res.data : []);
      setDenied(false);
    } catch (err) {
      setChecklist([]);
      setDenied(err?.response?.status === 403);
    }
  }, []);
  useEffect(() => {
    loadChecklist();
  }, [loadChecklist]);
  const action = useAction(async () => {
    await Promise.all([cand.load(), loadChecklist()]);
  }, t);
  const toRegister = cand.rows.filter((row) => row.stage === "ceo_approved");
  const visible = useFilteredRows(checklist, (row) => `${row.employee_number} ${row.full_name} ${row.department}`, query);
  const incomplete = checklist.filter((row) => !row.complete).length;

  return (
    <>
      <PageHeader title={t("tabOnboarding")} lead={t("onboardingLead")} />
      <Feedback action={action} />

      <Collapsible title={t("registerApproved")}>
        {!tier.canManage ? <Notice>{t("hrManagerOnly")}</Notice> : null}
        <div className="yala-hr__table-wrap">
          <table className="yala-hr__table">
            <thead>
              <tr>
                <th scope="col">{t("reference")}</th>
                <th scope="col">{t("candidate")}</th>
                <th scope="col">{t("department")}</th>
                <th scope="col">{t("jobTitle")}</th>
                <th scope="col">{t("startDate")}</th>
                <th scope="col">{t("dob")}</th>
                <th scope="col" />
              </tr>
            </thead>
            <tbody>
              {tier.canManage ? toRegister.map((row) => (
                <RegisterCandidateRow
                  key={row.id}
                  row={row}
                  onRegister={(item, body) => action.run(() => registerCandidate(item.id, body), "candidateRegistered")}
                />
              )) : null}
              {!tier.canManage || toRegister.length === 0 ? <tr><td colSpan={7}>{t("noCandidates")}</td></tr> : null}
            </tbody>
          </table>
        </div>
      </Collapsible>

      <Collapsible title={t("onboardingChecklist")}>
        <p className="yala-hr__empty">{t("onboardingNote")}</p>
        <div className="yala-hr__grid">
          <Stat label={t("onboardingTotal")} value={checklist.length} />
          <Stat label={t("onboardingIncomplete")} value={incomplete} alert={incomplete > 0} />
        </div>
        {denied ? <Notice tone="error">{t("notAuthorizedAction")}</Notice> : null}
        <Toolbar>
          <input type="search" value={query} placeholder={t("search")} aria-label={t("search")} onChange={(e) => setQuery(e.target.value)} />
        </Toolbar>
        <div className="yala-hr__table-wrap">
          <table className="yala-hr__table">
            <thead>
              <tr>
                <th scope="col">{t("employeeNumber")}</th>
                <th scope="col">{t("fullName")}</th>
                {CHECKLIST.map((key) => <th key={key} scope="col">{t(CHECKLIST_LABELS[key])}</th>)}
                <th scope="col" />
              </tr>
            </thead>
            <tbody>
              {visible.map((row) => (
                <tr key={row.employee_number}>
                  <td>{row.employee_number}</td>
                  <td>{row.full_name}</td>
                  {CHECKLIST.map((key) => (
                    <td key={key}><Badge tone={row.checklist[key] ? "ok" : "bad"}>{t(row.checklist[key] ? "done" : "missing")}</Badge></td>
                  ))}
                  <td className="yala-hr__row-actions">
                    <a className="yala-hr__btn yala-hr__btn--ghost yala-hr__btn--small" href={`/admin/employees?employee=${encodeURIComponent(row.employee_number)}`}>{t("openProfile")}</a>
                  </td>
                </tr>
              ))}
              {visible.length === 0 ? <tr><td colSpan={CHECKLIST.length + 3}>{t("empty")}</td></tr> : null}
            </tbody>
          </table>
        </div>
      </Collapsible>

      <Collapsible title={t("directRegistration")} defaultOpen={false}>
        <p className="yala-hr__empty">{t("directRegistrationNote")}</p>
        <div className="beta emp-center">
          <EmployeeRegistrationForm
            notify={() => {}}
            onRegistered={(number) => {
              window.location.href = `/admin/employees?employee=${encodeURIComponent(number)}`;
            }}
          />
        </div>
      </Collapsible>

      <Collapsible title={t("employeeApprovals")} defaultOpen={false}>
        <RecruitmentBody embedded />
      </Collapsible>
    </>
  );
}

/* ───────────────────────────── The page ───────────────────────────── */

export default function HrRecruitmentPage() {
  const { t } = useHrLang();
  const [tab, setTab] = useUrlTab("tab", TABS, "applications");
  const cand = useCandidates();
  const entries = [
    { id: "applications", label: t("tabApplications") },
    { id: "verification", label: t("tabVerification") },
    { id: "interviews", label: t("tabInterviews") },
    { id: "ceo", label: t("tabCeo") },
    { id: "onboarding", label: t("tabOnboarding") },
  ];
  return (
    <AdminShellPage pathname="/admin/hr/recruitment" title={t("hr-recruitment")}>
      <HrChrome>
        <HrTabs label={t("hr-recruitment")} entries={entries} active={tab} onChange={setTab} />
        {cand.denied ? <Notice tone="error">{t("notAuthorizedAction")}</Notice> : null}
        {tab === "applications" ? <ApplicationsTab cand={cand} /> : null}
        {tab === "verification" ? <VerificationTab cand={cand} /> : null}
        {tab === "interviews" ? <InterviewsTab cand={cand} /> : null}
        {tab === "ceo" ? <CeoTab cand={cand} /> : null}
        {tab === "onboarding" ? <OnboardingTab cand={cand} /> : null}
      </HrChrome>
    </AdminShellPage>
  );
}
