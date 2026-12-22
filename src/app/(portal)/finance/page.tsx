"use client";
import { StudioSelect } from "@/components/workspace/view-controls";
import Link from "next/link";
import { useState, useEffect } from "react";
import { ArrowUpRight, ReceiptText } from "lucide-react";
import { useSession } from "@/components/session";
import {
  Button,
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
  readResponse,
  useFeedback,
} from "@/components/ui";
import { readWorkspaceJSON } from "@/components/workspace-read";
import { AccountingForms } from "@/features/accounting-forms";
import { hasCapability } from "@/server/auth/principal";
import type { CommercialMode } from "@/server/domain/finance/external-clearance";
import { formatBusinessDate, formatRupees } from "@/shared/config";
import styles from "./page.module.css";

interface FinancialReport {
  reportingBasis: string;
  currency: string;
  period: { startDate: string; endDate: string };
  invoicedAmountMinor: number;
  moneyReceivedMinor: number;
  directExpensesMinor: number;
  consultantFeesMinor: number;
  salariesMinor?: number;
  operatingProfitMinor?: number;
}

interface RecordBase {
  id: string;
  currency: string;
  project_name?: string;
  status: string;
}
interface Expense extends RecordBase {
  category: string;
  description: string;
  supplier_name?: string;
  amount_minor: number;
  incurred_date: string;
  submitter_name: string;
}
interface ConsultantBill extends RecordBase {
  consultant_name: string;
  bill_reference: string;
  discipline: string;
  amount_minor: number;
  bill_date: string;
}
interface PayrollRecord extends RecordBase {
  employee_name: string;
  period_month: string;
  gross_salary_minor: number;
}
type Entry = Expense | ConsultantBill | PayrollRecord;
const tabs = {
  reports: "Overview",
  expenses: "Expenses",
  consultants: "Consultant bills",
  payroll: "Payroll",
};
type Tab = keyof typeof tabs;
type Register = Exclude<Tab, "reports">;
const registerCopy = {
  expenses:
    "Group costs by expense heading. Each expense belongs to a project or to firm overhead.",
  consultants:
    "These are bills from consultants for their work on a project. Posting a bill records a cost. Payment is tracked separately.",
  payroll:
    "Only administrators can see individual salaries and payroll allocations.",
};
const fields = {
  expenses: "expenses",
  consultants: "bills",
  payroll: "payroll",
};

export default function FirmFinancePage() {
  const { principal } = useSession();
  if (!principal) return <LoadingState variant="chart" />;
  const admin = hasCapability(principal, "ADMIN");
  if (!admin && !hasCapability(principal, "OWNER"))
    return (
      <ErrorState message="Only administrators and owners can view the practice summary." />
    );
  return (
    <FinanceWorkspace
      key={principal.orgId + "/" + principal.id + "/" + admin}
      admin={admin}
    />
  );
}

function FinanceWorkspace({ admin }: { admin: boolean }) {
  const [tab, setTab] = useState<Tab>("reports");
  const [statement, setStatement] = useState<{
    report: FinancialReport;
    commercialMode: CommercialMode;
  }>();
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  function reload(message = "") {
    setNotice(message);
    setError("");
    setStatement(undefined);
    setRevision((n) => n + 1);
  }
  useEffect(() => {
    const controller = new AbortController();
    readWorkspaceJSON("/api/finance/reports", controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        if (
          !data?.report ||
          !["LEGACY_PORTAL", "EXTERNAL"].includes(data.commercialMode)
        )
          throw new Error(
            "The practice summary is unavailable. Please try again.",
          );
        setStatement(data);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      });
    return () => controller.abort();
  }, [revision]);
  const external = statement?.commercialMode === "EXTERNAL";
  return (
    <div className={styles.page}>
      <PageHeader
        title="Commercial history"
        description={
          admin
            ? "Practice finances and the records behind them."
            : "Practice summary for owners."
        }
      />
      {notice && (
        <p role="status" className={styles.notice}>
          {notice}
        </p>
      )}
      {error ? (
        <ErrorState message={error} retry={() => reload()} />
      ) : !statement ? (
        <LoadingState label="Loading practice summary…" variant="chart" />
      ) : (
        <>
          {admin && (
            <div
              className={styles.tabs}
              role="group"
              aria-label="Financial records"
            >
              {(Object.keys(tabs) as Tab[]).map((key) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={tab === key}
                  onClick={() => {
                    setNotice("");
                    setTab(key);
                  }}
                >
                  {tabs[key]}
                </button>
              ))}
            </div>
          )}
          {tab === "reports" ? (
            <>
              <Summary
                report={statement.report}
                admin={admin}
                external={external}
              />
              {admin && <AccountingForms section="reports" onSaved={reload} />}
            </>
          ) : (
            admin && (
              <RegisterView
                key={tab}
                tab={tab}
                external={external}
                onSaved={reload}
              />
            )
          )}
        </>
      )}
    </div>
  );
}

function Summary({
  report,
  admin,
  external,
}: {
  report: FinancialReport;
  admin: boolean;
  external: boolean;
}) {
  const cards: [string, number, string][] = [
    [
      "Issued invoices",
      report.invoicedAmountMinor,
      "Invoices due in this period",
    ],
    [
      "Money received",
      report.moneyReceivedMinor,
      "Confirmed receipts by payment date",
    ],
    ["Expenses", report.directExpensesMinor, "Posted costs by expense date"],
    [
      "Consultant fees",
      report.consultantFeesMinor,
      "Posted bills by bill date",
    ],
  ];
  if (admin && report.salariesMinor !== undefined)
    cards.push([
      "Salaries",
      report.salariesMinor,
      "Payroll for the months shown",
    ]);
  if (admin && report.operatingProfitMinor !== undefined)
    cards.push([
      "Operating profit",
      report.operatingProfitMinor,
      "Issued invoices less posted costs and salaries",
    ]);
  return (
    <>
      <section className={styles.guidance}>
        <ReceiptText size={20} aria-hidden />
        <div>
          <h2>Where do I record income?</h2>
          <p>
            {external
              ? "Record new income in the practice’s billing system. This history only includes records kept in the workspace."
              : "Billing is handled outside this workspace. This summary uses the invoices and receipts in each project."}{" "}
            Issuing an invoice records a charge. Only a confirmed receipt counts
            as money received.
          </p>
          <p>
            Open a project and choose <strong>More → Commercial history</strong>{" "}
            to review its records.
          </p>
        </div>
        <Link href="/projects">
          Projects <ArrowUpRight size={15} aria-hidden />
        </Link>
      </section>
      <section className={styles.summary} aria-label="Practice summary">
        <div className={styles.heading}>
          <h2>
            {formatBusinessDate(report.period.startDate)} –{" "}
            {formatBusinessDate(report.period.endDate)}
          </h2>
          <span>
            {report.currency} · {report.reportingBasis}
          </span>
        </div>
        <dl className={styles.metrics}>
          {cards.map(([label, value, hint]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>
                <strong data-receipts={label === "Money received"}>
                  {formatRupees(value)}
                </strong>
                <span>{hint}</span>
              </dd>
            </div>
          ))}
        </dl>
      </section>
    </>
  );
}

function formatAmount(row: Entry) {
  const minor =
    "gross_salary_minor" in row ? row.gross_salary_minor : row.amount_minor;
  return row.currency && row.currency !== "INR"
    ? row.currency + " " + (minor / 100).toFixed(2)
    : formatRupees(minor);
}

function RegisterView({
  tab,
  external,
  onSaved,
}: {
  tab: Register;
  external: boolean;
  onSaved: (message: string) => void;
}) {
  const [rows, setRows] = useState<Entry[]>();
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const [heading, setHeading] = useState("");
  const [busy, setBusy] = useState(false);
  const feedback = useFeedback();
  useEffect(() => {
    const controller = new AbortController();
    setError("");
    readWorkspaceJSON("/api/finance/" + tab, controller.signal)
      .then((data) => {
        if (!Array.isArray(data?.[fields[tab]]))
          throw new Error("These records could not be loaded.");
        if (!controller.signal.aborted) setRows(data[fields[tab]]);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      });
    return () => controller.abort();
  }, [tab, revision]);

  async function review(row: Expense | ConsultantBill) {
    if (busy) return;
    const post = row.status === "APPROVED";
    const what = "category" in row ? row.description : row.bill_reference;
    if (
      !(await feedback.confirm(
        (post ? "Post " : "Approve ") +
          what +
          " for " +
          formatAmount(row) +
          "?" +
          (post
            ? " This adds the cost to the ledger."
            : " Posting is a separate step."),
      ))
    )
      return;
    setBusy(true);
    try {
      await readResponse(
        await fetch("/api/finance/" + tab, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: post ? "POST" : "APPROVE",
            ["category" in row ? "expenseId" : "billId"]: row.id,
          }),
        }),
      );
      onSaved(post ? "Record posted." : "Record approved.");
    } catch (e) {
      feedback.notify(
        e instanceof Error ? e.message : "Could not save this change.",
      );
    } finally {
      setBusy(false);
    }
  }

  if (error)
    return (
      <ErrorState message={error} retry={() => setRevision((n) => n + 1)} />
    );
  if (!rows)
    return <LoadingState label={"Loading " + tabs[tab].toLowerCase() + "…"} />;
  const headings = Array.from(
    new Set(
      rows.flatMap((r) =>
        "category" in r && r.category?.trim() ? [r.category.trim()] : [],
      ),
    ),
  ).sort((a, b) => a.localeCompare(b));
  const visible = rows.filter(
    (r) => !heading || ("category" in r && r.category.trim() === heading),
  );
  return (
    <section className={styles.register} aria-label={tabs[tab]}>
      <div className={styles.heading}>
        <div>
          <h2>{tabs[tab]} · All dates</h2>
          <p>{registerCopy[tab]}</p>
          {external && (
            <p>New entries are handled in the practice’s external system.</p>
          )}
        </div>
        {!external && (
          <AccountingForms
            section={tab}
            headings={headings}
            onSaved={onSaved}
          />
        )}
      </div>
      {tab === "expenses" && !!headings.length && (
        <div className={styles.filter}>
          <label htmlFor="heading-filter">Filter by expense heading</label>
          <StudioSelect
            id="heading-filter"
            value={heading}
            onChange={(e) => setHeading(e.target.value)}
          >
            <option value="">All headings</option>
            {headings.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </StudioSelect>
          <span role="status">
            {visible.length} {visible.length === 1 ? "expense" : "expenses"}
          </span>
        </div>
      )}
      {!visible.length && (
        <EmptyState
          title="No records yet"
          description="There are no entries in this register."
        />
      )}
      {visible.map((row) => (
        <article key={row.id} className={styles.row}>
          <div>
            {"category" in row ? (
              <>
                <span>
                  {row.category} · {formatBusinessDate(row.incurred_date)}
                </span>
                <h3>{row.description}</h3>
                <p>
                  {[
                    row.project_name || "Firm overhead",
                    row.supplier_name,
                    "Submitted by " + row.submitter_name,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </>
            ) : "bill_reference" in row ? (
              <>
                <span>
                  {row.discipline} · {row.bill_reference}
                </span>
                <h3>{row.consultant_name}</h3>
                <p>
                  {row.project_name} · {formatBusinessDate(row.bill_date)}
                </p>
              </>
            ) : (
              <>
                <span>{row.period_month}</span>
                <h3>{row.employee_name}</h3>
                <p>{row.project_name || "Firm overhead"}</p>
              </>
            )}
          </div>
          <div className={styles.actions}>
            <strong>{formatAmount(row)}</strong>
            <span data-status={row.status}>
              {row.status.toLowerCase().replaceAll("_", " ")}
            </span>
            {!("gross_salary_minor" in row) &&
              ["SUBMITTED", "APPROVED"].includes(row.status) && (
                <Button secondary disabled={busy} onClick={() => review(row)}>
                  {row.status === "SUBMITTED" ? "Approve" : "Post to ledger"}
                </Button>
              )}
          </div>
        </article>
      ))}
    </section>
  );
}
