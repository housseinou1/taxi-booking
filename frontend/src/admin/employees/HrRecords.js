import React, { useCallback, useEffect, useMemo, useState } from "react";

import { AdminShellPage } from "../layouts/AdminShell";
import { useToast } from "../components/library";
import { usePermissions } from "../permissions/PermissionContext";
import { idCardAdminUiEnabled } from "../../config/backendFeatureGates";
import { deriveEmployeeTier, fetchBulkCardsPdf, fetchCardRegister, verifyCardValue } from "./employeesApi";
import EmployeeCardPanel from "./EmployeeCardPanel";
import EmployeeIdCardDashboard from "./EmployeeIdCardDashboard";
import HrChrome, { useHrLang } from "./HrChrome";
import { ContractsBody, DocumentsBody } from "./HrPages";
import {
  Badge,
  Collapsible,
  EmployeePicker,
  HrTabs,
  Notice,
  PageHeader,
  Stat,
  Toolbar,
  openBlob,
  saveBlob,
  useAction,
  useEmployeeOptions,
  useFilteredRows,
  useUrlTab,
} from "./HrWidgets";
import "../beta/BetaDashboard.css";
import "./EmployeeManagementCenter.css";
import "./EmployeeIdCardDashboard.css";

/**
 * Employee Records & Identification — everything that proves who an employee is and what they
 * agreed to:  Contracts | Documents | ID cards ▾ (Cards, Bulk printing, Verification).
 *
 * Contract files, documents and ID cards are confidential. Viewing, downloading and printing are
 * authorised by the server on every request (HR Manager tier and above), and each one is written
 * to the audit log. The CEO's card signature is managed here and gates official printing.
 */

const TABS = ["contracts", "documents", "cards", "cardprint", "cardverify"];
const CARD_STATUSES = ["valid", "expired", "suspended", "damaged", "lost", "revoked", "replaced", "deactivated"];
const BLOCK_REASONS = { not_valid: "blockNotValid", no_photo: "blockNoPhoto" };

function cardTone(status) {
  if (status === "valid") return "ok";
  if (["expired", "revoked", "lost"].includes(status)) return "bad";
  if (["suspended", "damaged"].includes(status)) return "warn";
  return "";
}

function day(value) {
  return value ? String(value).slice(0, 10) : "—";
}

/** The server explains a refused PDF in JSON, but the request asked for a blob. */
function blobText(blob) {
  if (typeof blob.text === "function") return blob.text();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(blob);
  });
}

async function readBlobError(err) {
  const data = err?.response?.data;
  if (data instanceof Blob) {
    try {
      return JSON.parse(await blobText(data));
    } catch {
      return {};
    }
  }
  return data && typeof data === "object" ? data : {};
}

function useCardRegister(params) {
  const [rows, setRows] = useState([]);
  const [denied, setDenied] = useState(false);
  const [loading, setLoading] = useState(true);
  const { status = "", search = "" } = params;
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchCardRegister({ status, search });
      setRows(res.data?.results || []);
      setDenied(false);
    } catch (err) {
      setRows([]);
      setDenied(err?.response?.status === 403);
    } finally {
      setLoading(false);
    }
  }, [status, search]);
  useEffect(() => {
    load();
  }, [load]);
  return { rows, denied, loading, load };
}

/* ───────────────────────────── ID cards: register and management ───────────────────────────── */

function CardsTab() {
  const { t } = useHrLang();
  const { permissions } = usePermissions();
  const toast = useToast();
  const tier = useMemo(() => deriveEmployeeTier(permissions), [permissions]);
  const employees = useEmployeeOptions();
  const [status, setStatus] = useState("");
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [pick, setPick] = useState("");
  const [selected, setSelected] = useState(() => new URLSearchParams(window.location.search).get("employee") || "");
  const register = useCardRegister({ status, search });
  const visible = useFilteredRows(register.rows, (row) => `${row.card_number} ${row.employee_number} ${row.employee_name} ${row.department}`, query);
  const notify = useCallback(
    (toneOrEntry, message) => {
      if (typeof toneOrEntry === "object") toast.push(toneOrEntry);
      else toast.push({ tone: toneOrEntry, message });
      register.load();
    },
    // register.load changes only when the filters do.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [toast, status, search]
  );

  return (
    <>
      <PageHeader title={t("tabCards")} lead={t("idIntro")} />
      <Collapsible title={t("cardStatistics")}>
        <EmployeeIdCardDashboard
          canAdminister={tier.canAdminister}
          notify={notify}
          onOpenDirectory={() => {
            window.location.href = "/admin/employees?view=directory";
          }}
        />
      </Collapsible>

      <Collapsible title={t("cardRegister")}>
        <Notice>{t("cardRegisterNote")}</Notice>
        {register.denied ? <Notice tone="error">{t("notAuthorizedAction")}</Notice> : null}
        <Toolbar>
          <input type="search" value={query} placeholder={t("search")} aria-label={t("search")} onChange={(e) => setQuery(e.target.value)} />
          <form onSubmit={(event) => { event.preventDefault(); setSearch(query); }}>
            <button type="submit" className="yala-hr__btn yala-hr__btn--ghost yala-hr__btn--small">{t("searchRecords")}</button>
          </form>
          <select value={status} aria-label={t("status")} onChange={(e) => setStatus(e.target.value)}>
            <option value="">{t("allStatuses")}</option>
            {CARD_STATUSES.map((key) => <option key={key} value={key}>{t(`cardStatus_${key}`)}</option>)}
          </select>
        </Toolbar>
        <div className="yala-hr__table-wrap">
          <table className="yala-hr__table">
            <thead>
              <tr>
                <th scope="col">{t("cp_cardNumber")}</th>
                <th scope="col">{t("employeeNumber")}</th>
                <th scope="col">{t("department")}</th>
                <th scope="col">{t("status")}</th>
                <th scope="col">{t("cp_issueDate")}</th>
                <th scope="col">{t("cp_expirationDate")}</th>
                <th scope="col">{t("cardChain")}</th>
                <th scope="col" />
              </tr>
            </thead>
            <tbody>
              {register.loading ? <tr><td colSpan={8}>{t("loading")}</td></tr> : null}
              {!register.loading && visible.map((row) => (
                <tr key={row.id}>
                  <td>{row.card_number}</td>
                  <td>{row.employee_name ? `${row.employee_number} — ${row.employee_name}` : row.employee_number}</td>
                  <td>{row.department || t("unassigned")}</td>
                  <td>
                    <Badge tone={cardTone(row.status)}>{t(`cardStatus_${row.status}`)}</Badge>
                    {row.expires_soon ? <> <Badge tone="warn">{t("cardStatus_expiring")}</Badge></> : null}
                  </td>
                  <td>{day(row.issued_at)}</td>
                  <td>{day(row.expires_at)}</td>
                  <td>
                    {row.previous_card_number ? <div>{t("replacesCard")}: {row.previous_card_number}</div> : null}
                    {row.replaced_by_number ? <div>{t("replacedBy")}: {row.replaced_by_number}</div> : null}
                    {!row.previous_card_number && !row.replaced_by_number ? "—" : null}
                  </td>
                  <td className="yala-hr__row-actions">
                    <button type="button" className="yala-hr__btn yala-hr__btn--small" onClick={() => setSelected(row.employee_number)}>
                      {t("manageCard")}
                    </button>
                  </td>
                </tr>
              ))}
              {!register.loading && visible.length === 0 ? <tr><td colSpan={8}>{t("noCards")}</td></tr> : null}
            </tbody>
          </table>
        </div>
      </Collapsible>

      <Collapsible title={t("issueOrManage")}>
        <div className="yala-hr__form">
          <EmployeePicker id="card-employee" label={t("employeeNumber")} value={pick} onChange={setPick} options={employees} />
          <div className="yala-hr__actions">
            <button type="button" className="yala-hr__btn" disabled={!pick} onClick={() => setSelected(pick)}>{t("openCardPanel")}</button>
          </div>
        </div>
      </Collapsible>

      {selected ? (
        <Collapsible title={`${t("cardPanel")} — ${selected}`}>
          <div className="beta emp-center">
            <EmployeeCardPanel
              key={selected}
              employeeNumber={selected}
              canManage={tier.canManage}
              canAdminister={tier.canAdminister}
              canViewDob={tier.viewDob}
              notify={notify}
            />
          </div>
          <div className="yala-hr__actions">
            <button type="button" className="yala-hr__btn yala-hr__btn--ghost" onClick={() => setSelected("")}>{t("close")}</button>
          </div>
        </Collapsible>
      ) : null}
    </>
  );
}

/* ───────────────────────────── ID cards: bulk printing ───────────────────────────── */

const BULK_LIMIT = 50;

function BulkPrintTab() {
  const { t } = useHrLang();
  const { permissions } = usePermissions();
  const tier = useMemo(() => deriveEmployeeTier(permissions), [permissions]);
  const register = useCardRegister({ status: "valid" });
  const [query, setQuery] = useState("");
  const [chosen, setChosen] = useState([]);
  const [busy, setBusy] = useState("");
  const [blocked, setBlocked] = useState([]);
  const action = useAction(null, t);
  const printable = register.rows.filter((row) => row.printable);
  const visible = useFilteredRows(printable, (row) => `${row.card_number} ${row.employee_number} ${row.employee_name} ${row.department}`, query);
  const allVisible = visible.length > 0 && visible.every((row) => chosen.includes(row.id));

  const toggle = (id) => setChosen(chosen.includes(id) ? chosen.filter((item) => item !== id) : [...chosen, id]);
  const toggleAll = () => {
    if (allVisible) setChosen(chosen.filter((id) => !visible.some((row) => row.id === id)));
    else setChosen([...new Set([...chosen, ...visible.map((row) => row.id)])].slice(0, BULK_LIMIT));
  };

  async function generate(mode) {
    setBlocked([]);
    setBusy(mode);
    action.setMessage("");
    action.setNotice("");
    try {
      const res = await fetchBulkCardsPdf(chosen);
      if (mode === "print") openBlob(res.data);
      else saveBlob(res.data, `yala-id-cards-${new Date().toISOString().slice(0, 10)}.pdf`);
      action.setNotice(t("bulkDone"));
    } catch (err) {
      const body = await readBlobError(err);
      if (body.code === "ceo_signature_required") action.setMessage(t("ceoSignatureRequired"));
      else if (body.code === "cards_not_printable") {
        action.setMessage(t("cardsNotPrintable"));
        setBlocked(body.blocked || []);
      } else if (err?.response?.status === 403) action.setMessage(t("notAuthorizedAction"));
      else action.setMessage(body.detail || t("actionFailed"));
    } finally {
      setBusy("");
    }
  }

  return (
    <>
      <PageHeader title={t("tabCardPrint")} lead={t("bulkLead")} />
      {!tier.canManage ? <Notice>{t("hrManagerOnly")}</Notice> : null}
      <div className="yala-hr__grid">
        <Stat label={t("printableCards")} value={printable.length} />
        <Stat label={t("selectedCards")} value={chosen.length} />
      </div>
      <Notice>{t("bulkNote").replace("{max}", String(BULK_LIMIT))}</Notice>
      <Notice tone="error">{action.message}</Notice>
      <Notice>{action.notice}</Notice>
      {blocked.length > 0 ? (
        <ul className="yala-hr__alert-list">
          {blocked.map((item) => (
            <li key={item.card_number}><span>{item.card_number}: {t(BLOCK_REASONS[item.reason] || "blockNotValid")}</span></li>
          ))}
        </ul>
      ) : null}

      <Collapsible title={t("selectCards")}>
        <Toolbar>
          <input type="search" value={query} placeholder={t("search")} aria-label={t("search")} onChange={(e) => setQuery(e.target.value)} />
          <button type="button" className="yala-hr__btn yala-hr__btn--ghost yala-hr__btn--small" onClick={toggleAll} disabled={visible.length === 0}>
            {allVisible ? t("clearSelection") : t("selectAll")}
          </button>
        </Toolbar>
        <div className="yala-hr__actions">
          <button type="button" className="yala-hr__btn" disabled={!tier.canManage || chosen.length === 0 || Boolean(busy)} onClick={() => generate("download")}>
            {busy === "download" ? t("preparing") : t("downloadSelected")}
          </button>
          <button type="button" className="yala-hr__btn yala-hr__btn--ghost" disabled={!tier.canManage || chosen.length === 0 || Boolean(busy)} onClick={() => generate("print")}>
            {busy === "print" ? t("preparing") : t("printSelected")}
          </button>
        </div>
        <div className="yala-hr__table-wrap">
          <table className="yala-hr__table">
            <thead>
              <tr>
                <th scope="col" aria-label={t("selectedCards")} />
                <th scope="col">{t("cp_cardNumber")}</th>
                <th scope="col">{t("employeeNumber")}</th>
                <th scope="col">{t("department")}</th>
                <th scope="col">{t("cp_expirationDate")}</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((row) => (
                <tr key={row.id}>
                  <td>
                    <input
                      type="checkbox"
                      checked={chosen.includes(row.id)}
                      disabled={!chosen.includes(row.id) && chosen.length >= BULK_LIMIT}
                      aria-label={`${t("selectCard")} ${row.card_number}`}
                      onChange={() => toggle(row.id)}
                    />
                  </td>
                  <td>{row.card_number}</td>
                  <td>{row.employee_name ? `${row.employee_number} — ${row.employee_name}` : row.employee_number}</td>
                  <td>{row.department || t("unassigned")}</td>
                  <td>{day(row.expires_at)}</td>
                </tr>
              ))}
              {visible.length === 0 ? <tr><td colSpan={5}>{register.loading ? t("loading") : t("noPrintable")}</td></tr> : null}
            </tbody>
          </table>
        </div>
      </Collapsible>
    </>
  );
}

/* ───────────────────────────── ID cards: QR / number verification ───────────────────────────── */

function VerifyTab() {
  const { t } = useHrLang();
  const [value, setValue] = useState("");
  const [result, setResult] = useState(null);
  const [message, setMessage] = useState("");

  async function onVerify(event) {
    event.preventDefault();
    setMessage("");
    setResult(null);
    try {
      const res = await verifyCardValue(value.trim());
      setResult(res.data);
    } catch (err) {
      setMessage(err?.response?.status === 403 ? t("notAuthorizedAction") : err?.response?.data?.detail || t("actionFailed"));
    }
  }

  return (
    <>
      <PageHeader title={t("tabCardVerify")} lead={t("verifyLead")} />
      <Collapsible title={t("verifyCard")}>
        <form className="yala-hr__form" onSubmit={onVerify}>
          <label className="yala-hr__field" htmlFor="verify-value">
            <span>{t("verifyInput")}</span>
            <input id="verify-value" value={value} onChange={(e) => setValue(e.target.value)} autoComplete="off" required />
          </label>
          <div className="yala-hr__actions">
            <button type="submit" className="yala-hr__btn">{t("verify")}</button>
          </div>
        </form>
        <Notice tone="error">{message}</Notice>
        {result ? (
          <section className="yala-hr__section" aria-live="polite">
            {result.found ? (
              <>
                <h3>
                  <Badge tone={result.is_valid ? "ok" : "bad"}>
                    {result.is_valid ? t("cardIsValid") : t(`cardStatus_${result.result}`)}
                  </Badge>
                </h3>
                <dl className="yala-hr__facts">
                  <dt>{t("cp_cardNumber")}</dt><dd>{result.card_number}</dd>
                  <dt>{t("employeeNumber")}</dt><dd>{result.employee_number}</dd>
                  <dt>{t("fullName")}</dt><dd>{result.employee_name}</dd>
                  <dt>{t("department")}</dt><dd>{result.department || "—"}</dd>
                  <dt>{t("jobTitle")}</dt><dd>{result.job_title || "—"}</dd>
                  <dt>{t("cp_expirationDate")}</dt><dd>{day(result.expires_at)}</dd>
                </dl>
              </>
            ) : (
              <p className="yala-hr__empty">{t("cardNotFound")}</p>
            )}
          </section>
        ) : null}
      </Collapsible>
    </>
  );
}

/* ───────────────────────────── The page ───────────────────────────── */

export default function HrRecordsPage() {
  const { t } = useHrLang();
  const [tab, setTab] = useUrlTab(
    "tab",
    TABS,
    "contracts",
    new URLSearchParams(window.location.search).get("employee") ? "cards" : undefined
  );
  const cardsOn = idCardAdminUiEnabled();
  const entries = [
    { id: "contracts", label: t("hr-contracts") },
    { id: "documents", label: t("hr-documents") },
    ...(cardsOn
      ? [{
          key: "idcards",
          label: t("menu_idcards"),
          items: [
            { id: "cards", label: t("tabCards") },
            { id: "cardprint", label: t("tabCardPrint") },
            { id: "cardverify", label: t("tabCardVerify") },
          ],
        }]
      : []),
  ];
  return (
    <AdminShellPage pathname="/admin/hr/records" title={t("hr-records")}>
      <HrChrome>
        <HrTabs label={t("hr-records")} entries={entries} active={tab} onChange={setTab} />
        {tab === "contracts" ? <ContractsBody /> : null}
        {tab === "documents" ? <DocumentsBody /> : null}
        {cardsOn && tab === "cards" ? <CardsTab /> : null}
        {cardsOn && tab === "cardprint" ? <BulkPrintTab /> : null}
        {cardsOn && tab === "cardverify" ? <VerifyTab /> : null}
      </HrChrome>
    </AdminShellPage>
  );
}
