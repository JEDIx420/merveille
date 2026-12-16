"use client";
import { StudioDate } from "@/components/ui/studio-date";
import { StudioSelect } from "@/components/workspace/view-controls";
import { useEffect, useState } from "react";
import { useSession } from "@/components/session";
import { readWorkspaceJSON } from "@/components/workspace-read";
import { formatBusinessDate } from "@/shared/config";
import { hasCapability } from "@/server/auth/principal";
import {
  Button,
  Dialog,
  Field,
  ErrorState,
  ui,
  readResponse,
  useFeedback,
} from "@/components/ui";
const buttons = {
  expenses: ["expense", "Record expense"],
  consultants: ["consultant", "Record consultant bill"],
  payroll: ["payroll", "Record payroll"],
};
export function AccountingForms({
  section,
  headings = [],
  onSaved,
}: {
  section: keyof typeof buttons | "reports";
  headings?: string[];
  onSaved: (message: string) => void;
}) {
  const { principal } = useSession();
  const feedback = useFeedback();
  const [mode, setMode] = useState("");
  const [projects, setProjects] = useState<any[]>([]);
  const [people, setPeople] = useState<any[]>([]);
  const [participants, setParticipants] = useState<any[]>([]);
  const [periods, setPeriods] = useState<any[]>([]);
  const [values, setValues] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState("");
  const [revision, setRevision] = useState(0);
  const admin = hasCapability(principal, "ADMIN");
  function value(key: string) {
    return values[key] || "";
  }
  function set(key: string, val: string) {
    setValues((v) => ({ ...v, [key]: val }));
  }
  useEffect(() => {
    if (!mode || !admin) return;
    const controller = new AbortController();
    const { signal } = controller;
    setLoading(true);
    setFailed("");
    const read = async () => {
      if (mode === "close") {
        const data = await readWorkspaceJSON("/api/finance/periods", signal);
        if (!signal.aborted) setPeriods(data.periods || []);
      } else if (mode !== "period") {
        const [p, u] = await Promise.all([
          readWorkspaceJSON("/api/projects", signal),
          mode === "payroll" ? readWorkspaceJSON("/api/people", signal) : null,
        ]);
        if (!signal.aborted) {
          setProjects(p.projects || []);
          setPeople(u?.people || []);
        }
      }
    };
    read()
      .catch((e) => {
        if (!signal.aborted) setFailed(e.message);
      })
      .finally(() => {
        if (!signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [admin, mode, revision]);
  useEffect(() => {
    if (!admin || mode !== "consultant" || !values.projectId) return;
    const controller = new AbortController();
    const { signal } = controller;
    readWorkspaceJSON(`/api/projects/${values.projectId}/participants`, signal)
      .then((d) => {
        if (signal.aborted) return;
        const consultants = d.participants.filter((p: { roles?: string[] }) =>
          p.roles?.includes("CONSULTANT"),
        );
        setParticipants(consultants);
        if (!consultants.length)
          setError(
            "This project has no assigned consultants. Choose another project or check People & access.",
          );
      })
      .catch((e) => {
        if (!signal.aborted) setFailed(e.message);
      });
    return () => controller.abort();
  }, [admin, mode, values.projectId, revision]);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy || loading || failed || !admin) return;
    setBusy(true);
    setError("");
    try {
      let path = "",
        payload: any = {};
      const [whole, fraction = ""] = value("amount").split(".");
      const amount = Number(whole + fraction.padEnd(2, "0"));
      if (
        !["period", "close"].includes(mode) &&
        (!/^\d*\.?\d{0,2}$/.test(value("amount")) ||
          !Number.isSafeInteger(amount) ||
          amount <= 0)
      )
        throw new Error(
          "Enter a positive amount with up to two decimal places.",
        );
      if (mode === "expense") {
        if (!value("category").trim() || !value("description").trim())
          throw new Error("Enter an expense heading and a description.");
        path = "expenses";
        payload = {
          action: "SUBMIT",
          projectId: value("projectId") || undefined,
          description: value("description").trim(),
          category: value("category").trim(),
          supplierName: value("supplier").trim(),
          amountMinor: amount,
          incurredDate: value("date"),
        };
      }
      if (mode === "consultant") {
        if (!participants.some((p) => p.id === value("userId")))
          throw new Error("Choose a consultant assigned to this project.");
        if (!value("reference").trim() || !value("discipline").trim())
          throw new Error("Enter a bill reference and a discipline.");
        path = "consultants";
        payload = {
          action: "SUBMIT",
          projectId: value("projectId"),
          consultantUserId: value("userId"),
          billReference: value("reference").trim(),
          discipline: value("discipline").trim(),
          amountMinor: amount,
          billDate: value("date"),
        };
      }
      if (mode === "payroll") {
        path = "payroll";
        payload = {
          projectId: value("projectId") || undefined,
          userId: value("userId"),
          periodMonth: value("month"),
          grossSalaryMinor: amount,
        };
      }
      if (mode === "period") {
        if (!value("label").trim() || value("end") < value("start"))
          throw new Error(
            "Give the period a name and check that it ends on or after its start date.",
          );
        path = "periods";
        payload = {
          action: "CREATE",
          periodLabel: value("label").trim(),
          startDate: value("start"),
          endDate: value("end"),
        };
      }
      if (mode === "close") {
        const period = periods.find(
          (p) => p.id === value("periodId") && !p.is_closed,
        );
        if (!period) throw new Error("Choose an open period.");
        if (
          !(await feedback.confirm(
            `Close ${period.period_label} (${formatBusinessDate(period.start_date)} to ${formatBusinessDate(period.end_date)})? This blocks further postings in these dates. You cannot reopen it here.`,
          ))
        )
          return;
        path = "periods";
        payload = { action: "CLOSE", periodId: value("periodId") };
      }
      await readResponse(
        await fetch(`/api/finance/${path}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }),
      );
      setMode("");
      setValues({});
      onSaved(
        mode === "close"
          ? "Accounting period closed."
          : mode === "period"
            ? "Accounting period created."
            : mode === "payroll"
              ? "Payroll recorded."
              : "Record submitted for approval.",
      );
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  if (!admin) return null;
  function open(key: string) {
    setMode(key);
    setValues({});
    setParticipants([]);
    setPeriods([]);
    setError("");
    setFailed("");
  }
  const availablePeriods = periods.filter((p) => !p.is_closed);
  return (
    <>
      {section === "reports" ? (
        <details>
          <summary>Accounting periods</summary>
          <p>
            Create a period to name a range of dates, such as a quarter. After
            reviewing the records, close it to block further postings for those
            dates. Existing records stay visible.
          </p>
          <div className={ui.actions}>
            <Button secondary onClick={() => open("period")}>
              Create period
            </Button>
            <Button secondary onClick={() => open("close")}>
              Close period
            </Button>
          </div>
        </details>
      ) : (
        <Button onClick={() => open(buttons[section][0])}>
          {buttons[section][1]}
        </Button>
      )}
      {mode && (
        <Dialog
          title={
            {
              expense: "Record expense",
              consultant: "Record consultant bill",
              payroll: "Record payroll",
              period: "Create accounting period",
              close: "Close accounting period",
            }[mode] || "Accounting record"
          }
          onClose={() => !busy && setMode("")}
        >
          {failed && (
            <ErrorState
              message={failed}
              retry={() => setRevision((n) => n + 1)}
            />
          )}
          <form className={ui.form} onSubmit={submit}>
            {error && <ErrorState message={error} />}
            {loading && <p role="status">Loading choices…</p>}
            {["expense", "consultant", "payroll"].includes(mode) && (
              <Field
                label={mode === "consultant" ? "Project" : "Project (optional)"}
              >
                <StudioSelect
                  required={mode === "consultant"}
                  value={value("projectId")}
                  disabled={loading || busy}
                  onChange={(e) => {
                    setError("");
                    if (mode === "consultant") {
                      setFailed("");
                      setParticipants([]);
                      set("userId", "");
                    }
                    set("projectId", e.target.value);
                  }}
                >
                  <option value="">
                    {mode === "consultant" ? "Select project" : "Firm overhead"}
                  </option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </StudioSelect>
              </Field>
            )}
            {mode === "expense" && (
              <>
                <Field
                  label="Expense heading"
                  help="Choose a previous heading or type a new one. You can filter expenses by this name."
                >
                  <StudioSelect
                    required
                    editable
                    placeholder="e.g. Site travel"
                    value={value("category")}
                    onChange={(e) => set("category", e.target.value)}
                  >
                    {headings.map((name) => (
                      <option key={name}>{name}</option>
                    ))}
                  </StudioSelect>
                </Field>
                <Field label="Description">
                  <textarea
                    rows={3}
                    required
                    value={value("description")}
                    onChange={(e) => set("description", e.target.value)}
                  />
                </Field>
                <Field label="Supplier (optional)">
                  <input
                    value={value("supplier")}
                    onChange={(e) => set("supplier", e.target.value)}
                  />
                </Field>
              </>
            )}
            {mode === "consultant" && (
              <>
                <Field label="Consultant">
                  <StudioSelect
                    required
                    disabled={!participants.length}
                    value={value("userId")}
                    onChange={(e) => set("userId", e.target.value)}
                  >
                    <option value="">Select assigned consultant</option>
                    {participants.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </StudioSelect>
                </Field>
                <Field label="Bill reference">
                  <input
                    required
                    value={value("reference")}
                    onChange={(e) => set("reference", e.target.value)}
                  />
                </Field>
                <Field label="Discipline">
                  <input
                    required
                    value={value("discipline")}
                    onChange={(e) => set("discipline", e.target.value)}
                  />
                </Field>
              </>
            )}
            {mode === "payroll" && (
              <>
                <Field label="Team member">
                  <StudioSelect
                    required
                    value={value("userId")}
                    onChange={(e) => set("userId", e.target.value)}
                  >
                    <option value="">Select active team member</option>
                    {people
                      .filter(
                        (p) =>
                          p.status === "ACTIVE" &&
                          p.projects?.some((g: any) =>
                            ["TEAM_MEMBER", "STAFF", "MANAGER"].includes(
                              g.project_role,
                            ),
                          ),
                      )
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                  </StudioSelect>
                </Field>
                <Field label="Payroll month">
                  <StudioDate
                    type="month"
                    required
                    value={value("month")}
                    onValueChange={(dateValue) => set("month", dateValue)}
                  />
                </Field>
              </>
            )}
            {["expense", "consultant", "payroll"].includes(mode) && (
              <Field
                label={mode === "payroll" ? "Gross salary (₹)" : "Amount (₹)"}
              >
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  required
                  value={value("amount")}
                  onChange={(e) => set("amount", e.target.value)}
                />
              </Field>
            )}
            {["expense", "consultant"].includes(mode) && (
              <Field label="Record date">
                <StudioDate
                  type="date"
                  required
                  value={value("date")}
                  onValueChange={(dateValue) => set("date", dateValue)}
                />
              </Field>
            )}
            {mode === "period" && (
              <>
                <Field
                  label="Period name"
                  help="Use a name you can recognise when it is time to close the period."
                >
                  <input
                    required
                    value={value("label")}
                    onChange={(e) => set("label", e.target.value)}
                  />
                </Field>
                <Field label="Start date">
                  <StudioDate
                    required
                    type="date"
                    value={value("start")}
                    onValueChange={(dateValue) => set("start", dateValue)}
                  />
                </Field>
                <Field label="End date">
                  <StudioDate
                    required
                    type="date"
                    min={value("start")}
                    value={value("end")}
                    onValueChange={(dateValue) => set("end", dateValue)}
                  />
                </Field>
              </>
            )}
            {mode === "close" && (
              <Field
                label="Open accounting period"
                help={
                  !loading && !failed && !availablePeriods.length
                    ? "There are no open accounting periods."
                    : "Closing locks the selected dates for further postings. Review all pending records first."
                }
              >
                <StudioSelect
                  required
                  value={value("periodId")}
                  onChange={(e) => set("periodId", e.target.value)}
                >
                  <option value="">Select period</option>
                  {availablePeriods.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.period_label} · {p.start_date} to {p.end_date}
                    </option>
                  ))}
                </StudioSelect>
              </Field>
            )}
            <div className={ui.actions}>
              <Button
                type="submit"
                disabled={
                  busy ||
                  loading ||
                  !!failed ||
                  (mode === "close" && !availablePeriods.length) ||
                  (mode === "consultant" && !participants.length)
                }
              >
                {busy
                  ? "Saving…"
                  : mode === "close"
                    ? "Review period closure"
                    : "Save record"}
              </Button>
              <Button
                secondary
                disabled={busy}
                type="button"
                onClick={() => setMode("")}
              >
                Cancel
              </Button>
            </div>
          </form>
        </Dialog>
      )}
    </>
  );
}
