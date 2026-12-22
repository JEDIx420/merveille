"use client";
import { directDelivery } from "@/shared/studio-delivery";
import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Circle,
  Download,
  FileText,
  Images,
  ClipboardCheck,
  MapPin,
  Palette,
  Workflow,
  Scan,
  Wrench,
} from "lucide-react";
import { useSession } from "@/components/session";
import { useProject } from "@/components/project-context";
import { Dialog, ErrorState, LoadingState } from "@/components/ui";
import {
  canAcceptContractualDecisions,
  canViewFinancials,
  hasCapability,
} from "@/server/auth/policy";
import type { ClientOverviewData } from "@/server/domain/dashboard/service";
import { formatBusinessDate, formatRupees } from "@/shared/config";
import { stageLabel } from "./client-projects";
import styles from "./client.module.css";

type Stage = {
  id: string;
  name: string;
  status: string;
  planned_completion_date?: string;
  actual_completion_date?: string;
};
type Update = ClientOverviewData["publishedUpdates"][number];
type Photo = Update["attachments"][number] & {
  title: string;
  date: number | null;
};
type Permit = {
  milestoneId: string;
  milestoneType: string;
  hasPublishedRecord: boolean;
  statusText?: string;
  decisionDate?: string;
};
const fileLink = (id: string) =>
  `/api/files/${encodeURIComponent(id)}/download`;
function date(value?: string | number | null) {
  return value != null && Number.isFinite(new Date(value).getTime())
    ? formatBusinessDate(value)
    : "";
}
function useProjectRead<T>(url: string) {
  const { readWorkspace } = useSession();
  const [state, setState] = useState<{ value?: T; error?: string }>({});
  const [attempt, retry] = useState(0);
  useEffect(() => {
    const c = new AbortController();
    setState({});
    readWorkspace(url, c.signal)
      .then((value) => {
        if (!c.signal.aborted) setState({ value });
      })
      .catch((error) => {
        if (!c.signal.aborted) setState({ error: error.message });
      });
    return () => c.abort();
  }, [url, readWorkspace, attempt]);
  return { ...state, retry: () => retry((n) => n + 1) };
}

function Permits({ base }: { base: string }) {
  const { value, error, retry } = useProjectRead<{ permits: Permit[] }>(
    "/api" + base + "/permits",
  );
  const shared = value?.permits?.filter((p) => p.hasPublishedRecord) ?? [];
  return (
    <section className={styles.section}>
      <h2>Approval records</h2>
      {error ? (
        <ErrorState message="Approval records could not load." retry={retry} />
      ) : !value ? (
        <LoadingState label="Loading approvals…" />
      ) : shared.length ? (
        <>
          {shared.map((p) => (
            <Link
              key={p.milestoneId}
              href={base + "/permits"}
              className={styles.row}
            >
              <ClipboardCheck size={18} />
              <span>
                <strong>
                  {p.milestoneType === "SANCTION"
                    ? "Initial approval"
                    : "Final approval"}
                </strong>
                <small>
                  {p.statusText}
                  {p.decisionDate && " · " + date(p.decisionDate)}
                </small>
              </span>
              <ChevronRight size={16} />
            </Link>
          ))}
          <p className={styles.hint}>
            Your project team records these updates manually. Open a record to
            see its evidence.
          </p>
        </>
      ) : (
        <p className={styles.hint}>
          Your team will share approval updates here when available.
        </p>
      )}
    </section>
  );
}

function ProjectPhoto({ photo }: { photo: Photo }) {
  const [broken, setBroken] = useState(false);
  return broken ? (
    <span className={styles.noPhoto}>
      <Camera aria-hidden />
      Preview unavailable
    </span>
  ) : (
    <img
      loading="lazy"
      alt={photo.title}
      src={fileLink(photo.fileId) + "?preview=true"}
      onError={() => setBroken(true)}
    />
  );
}
function PhotoJournal({ photos }: { photos: Photo[] }) {
  const [active, setActive] = useState<number | null>(null);
  if (!photos.length) return null;
  const photo = active === null ? null : photos[active];
  const move = (delta: number) =>
    setActive((n) =>
      n === null ? null : (n + photos.length + delta) % photos.length,
    );
  return (
    <section className={styles.section}>
      <div className={styles.split}>
        <h2>Project photos</h2>
        <button onClick={() => setActive(0)}>
          <Images size={16} />
          View all ({photos.length})
        </button>
      </div>
      <div className={styles.photos}>
        {photos.slice(0, 4).map((p, i) => (
          <button
            type="button"
            key={p.fileId}
            aria-label={`View photo ${i + 1} from ${p.title}`}
            onClick={() => setActive(i)}
          >
            <ProjectPhoto photo={p} />
            <span className={styles.zoom}>
              <Scan size={18} />
            </span>
          </button>
        ))}
      </div>
      {photo && active !== null && (
        <Dialog title="Project photos" onClose={() => setActive(null)}>
          <div
            className={styles.viewer}
            onKeyDown={(e) => {
              if (e.key === "ArrowLeft") move(-1);
              if (e.key === "ArrowRight") move(1);
            }}
          >
            <ProjectPhoto key={photo.fileId} photo={photo} />
            <div aria-live="polite">
              <strong>{photo.title}</strong>
              <p>
                {date(photo.date)} · {active + 1} of {photos.length}
              </p>
            </div>
            <div className={styles.split}>
              <a href={fileLink(photo.fileId)}>
                <Download size={16} />
                Download photo
              </a>
              {photos.length > 1 && (
                <div className={styles.pager}>
                  <button
                    autoFocus
                    aria-label="Previous photo"
                    onClick={() => move(-1)}
                  >
                    <ChevronLeft />
                  </button>
                  <button aria-label="Next photo" onClick={() => move(1)}>
                    <ChevronRight />
                  </button>
                </div>
              )}
            </div>
          </div>
        </Dialog>
      )}
    </section>
  );
}

function Milestones({
  stages,
  next,
}: {
  stages: Stage[];
  next: ClientOverviewData["project"]["nextMilestone"];
}) {
  const [all, setAll] = useState(false);
  const liveIndex = stages.findIndex((s) => s.status === "IN_PROGRESS");
  const current =
    liveIndex < 0
      ? stages.findIndex((s) => s.status !== "COMPLETED")
      : liveIndex;
  const from = all
    ? 0
    : Math.max(
        0,
        Math.min(current < 0 ? stages.length : current - 1, stages.length - 3),
      );
  return (
    <section className={styles.section}>
      <div className={styles.split}>
        <h2>Milestones</h2>
        {stages.length > 3 && (
          <button aria-expanded={all} onClick={() => setAll(!all)}>
            {all ? "Show fewer" : `All stages (${stages.length})`}
          </button>
        )}
      </div>
      {stages.length ? (
        <ol className={styles.stages}>
          {stages.slice(from, all ? undefined : from + 3).map((stage) => {
            const done = stage.status === "COMPLETED",
              live = stage.status === "IN_PROGRESS",
              when = date(
                done
                  ? stage.actual_completion_date
                  : stage.planned_completion_date,
              );
            return (
              <li key={stage.id} data-state={stage.status}>
                <span>
                  {done ? (
                    <Check size={13} />
                  ) : (
                    <Circle size={9} fill="currentColor" />
                  )}
                </span>
                <div>
                  <strong>{stage.name}</strong>
                  <small>
                    {done ? "Completed" : live ? "In progress" : "Planned"}
                    {when && (done ? " · " : " · Target ") + when}
                  </small>
                </div>
              </li>
            );
          })}
        </ol>
      ) : (
        <p className={styles.hint}>
          {next?.name
            ? [next.name, date(next.targetDate)].filter(Boolean).join(" · ")
            : "Your project manager will share the first milestone here."}
        </p>
      )}
    </section>
  );
}

function PublishedNote({ item }: { item: Update }) {
  const [more, setMore] = useState(false);
  const long = item.body.length > 380;
  const documents = item.attachments?.filter((a) => !isPhoto(a.mimeType)) ?? [];
  return (
    <>
      <h3>{item.title}</h3>
      <p className={styles.note}>
        {!more && long ? item.body.slice(0, 380) + "…" : item.body}
      </p>
      {long && (
        <button aria-expanded={more} onClick={() => setMore(!more)}>
          {more ? "Show less" : "Read full update"}
        </button>
      )}
      {documents.map((f) => (
        <a key={f.fileId} className={styles.download} href={fileLink(f.fileId)}>
          <Download size={15} />
          {f.fileName}
        </a>
      ))}
    </>
  );
}
const isPhoto = (type: string) =>
  /^image\/(png|jpe?g|webp|avif|gif)$/i.test(type);

export function ClientOverview({ projectId }: { projectId: string }) {
  const { principal } = useSession();
  const project = useProject();
  const base = "/projects/" + encodeURIComponent(projectId);
  const {
    value: data,
    error,
    retry,
  } = useProjectRead<ClientOverviewData>("/api" + base + "/client-overview");
  if (error) return <ErrorState message={error} retry={retry} />;
  if (!data || !principal)
    return (
      <LoadingState label="Loading project progress…" variant="dashboard" />
    );
  if (data.project.id !== projectId)
    return (
      <ErrorState
        message="This project has changed. Refresh to continue."
        retry={retry}
      />
    );
  const updates = data.publishedUpdates ?? [],
    latest = updates[0],
    drawings = data.releasedDrawings ?? [];
  const seen = new Set<string>();
  const photos = updates
    .flatMap((u) =>
      (u.attachments ?? [])
        .filter((a) => isPhoto(a.mimeType))
        .map((a) => ({ ...a, title: u.title, date: u.publishedAt })),
    )
    .filter((a) => !seen.has(a.fileId) && seen.add(a.fileId));
  const canDecide =
    !project.is_archived &&
    project.status !== "ARCHIVED" &&
    data.project.status !== "ARCHIVED" &&
    project.main_client_user_id === principal.id &&
    canAcceptContractualDecisions(principal, projectId);
  const isCustomer =
    hasCapability(principal, "MAIN_CLIENT", projectId) ||
    hasCapability(principal, "CLIENT_REP", projectId);
  const pending = canDecide ? data.pendingDecisions : null;
  const choices = [
    ...(pending?.materialSelections || []).map((m) => ({
      href: "selections?item=" + encodeURIComponent(m.id),
      title: m.title,
      action: "Choose an option",
      text: [
        m.optionsCount === 1 ? "1 option" : m.optionsCount + " options",
        m.dueDate ? "By " + date(m.dueDate) : "",
      ]
        .filter(Boolean)
        .join(" · "),
      Icon: Palette,
    })),
    ...(pending?.changeRequests || []).map((m) => ({
      href: "changes?change=" + encodeURIComponent(m.id),
      title: m.title,
      action: "Review additional work",
      text: directDelivery ? "Review the requested scope" :
        `Revision ${m.versionNumber} · ${m.currency && m.currency !== "INR" ? m.currency + " " + (m.costMinor / 100).toFixed(2) : formatRupees(m.costMinor)}` +
        (m.timelineImpactDays ? ` · ${m.timelineImpactDays} days` : ""),
      Icon: Workflow,
    })),
    ...(!directDelivery && pending?.quotations || []).map((m) => ({
      href: "finance?quote=" + encodeURIComponent(m.id),
      title: m.title,
      action: "Review quotation",
      text: `Version ${m.versionNumber}`,
      Icon: FileText,
    })),
  ];
  const billing = !directDelivery && canViewFinancials(principal, projectId, "CLIENT_COMMERCIAL")
    ? data.billingSummary
    : null;
  const first = principal.name.trim().split(/\s+/)[0];
  const current =
    data.project.currentStageName ||
    stageLabel(data.project.stage) ||
    stageLabel(data.project.status);
  return (
    <div className={styles.project}>
      <header className={styles.front}>
        <p>
          {isCustomer && first ? `Welcome, ${first}` : "Project overview"}
          {project.code && " · " + project.code}
        </p>
        <h1>{data.project.name}</h1>
        {project.site_location && (
          <p>
            <MapPin size={14} />
            {project.site_location}
          </p>
        )}
        <div className={styles.byline}>
          {current && <strong>{current}</strong>}
          {project.manager_name && (
            <span>Project manager · {project.manager_name}</span>
          )}
        </div>
      </header>
      <div className={styles.columns}>
        <div>
          {canDecide && (
            <section className={styles.decisions} aria-label="For your review">
              {choices.length ? (
                <>
                  <h2>For your review</h2>
                  {choices.map(({ href, title, action, text, Icon }) => (
                    <Link
                      key={href}
                      href={base + "/" + href}
                      className={styles.row}
                    >
                      <Icon size={19} />
                      <span>
                        <small>{action}</small>
                        <strong>{title}</strong>
                        <small>{text}</small>
                      </span>
                      <ChevronRight size={18} />
                    </Link>
                  ))}
                </>
              ) : (
                <p>
                  <Check size={17} />
                  No decisions waiting for you
                </p>
              )}
            </section>
          )}
          <section className={styles.section}>
            <div className={styles.split}>
              <h2>Latest update</h2>
              {latest && <time>{date(latest.publishedAt)}</time>}
            </div>
            {latest ? (
              <PublishedNote item={latest} />
            ) : (
              <p className={styles.hint}>
                Your project team will share progress and photos here.
              </p>
            )}
            {updates.length > 1 && (
              <details>
                <summary>Earlier updates ({updates.length - 1})</summary>
                {updates.slice(1).map((u) => (
                  <article key={u.id}>
                    <time>{date(u.publishedAt)}</time>
                    <PublishedNote item={u} />
                  </article>
                ))}
              </details>
            )}
            {latest && (
              <Link className={styles.inline} href={base + "/updates"}>
                All project updates <ArrowRight size={14} />
              </Link>
            )}
          </section>
          <PhotoJournal photos={photos} />
          <section className={styles.section}>
            <div className={styles.split}>
              <h2>Released deliverables</h2>
              <Link href={base + "/drawings"}>
                Deliverable register <ArrowRight size={14} />
              </Link>
            </div>
            {drawings.slice(0, 4).map((d) => (
              <div className={styles.sheet} key={d.id}>
                <Link
                  className={styles.row}
                  href={
                    base +
                    "/drawings" +
                    (d.versionId
                      ? `?drawingId=${encodeURIComponent(d.id)}&versionId=${encodeURIComponent(d.versionId)}`
                      : "")
                  }
                >
                  <FileText size={19} />
                  <span>
                    <strong>{d.title}</strong>
                    <small>
                      {d.drawingNumber} · Revision {d.versionNumber}
                      {d.releasedAt && " · " + date(d.releasedAt)}
                    </small>
                  </span>
                </Link>
                {d.fileId && (
                  <a
                    href={fileLink(d.fileId)}
                    aria-label={"Download " + d.title}
                  >
                    <Download size={17} />
                  </a>
                )}
              </div>
            ))}
            {!drawings.length && (
              <p className={styles.hint}>
                Plans appear here once your project manager releases them.
              </p>
            )}
          </section>
        </div>
        <aside aria-label="Project information">
          <Milestones
            stages={project.stages ?? []}
            next={data.project.nextMilestone}
          />
          <section className={styles.section}>
            <h2>Project library</h2>
            {(
              [
                ["selections", "Selections & references", Palette],
                ["documents", "Shared documents", FileText],
                ["changes", "Additional work", Workflow],
                ["snags", "Issues", Wrench],
              ] as const
            ).map(([slug, label, Icon]) => (
              <Link key={slug} href={base + "/" + slug} className={styles.row}>
                <Icon size={17} />
                <span>{label}</span>
                <ChevronRight size={14} />
              </Link>
            ))}
          </section>
          <Permits base={base} />
          {billing && (
            <section className={styles.section}>
              <h2>Commercial history</h2>
              <details>
                <summary>View recorded amounts</summary>
                <dl>
                  {(
                    [
                      ["Invoiced", billing.totalInvoicedMinor],
                      ["Received", billing.totalPaidMinor],
                      ["Outstanding", billing.outstandingBalanceMinor],
                    ] as const
                  ).map(([label, value]) => (
                    <div key={label}>
                      <dt>{label}</dt>
                      <dd>{formatRupees(value)}</dd>
                    </div>
                  ))}
                </dl>
                {billing.nextDueInvoice && (
                  <p className={styles.hint}>
                    {billing.nextDueInvoice.invoiceNumber} ·{" "}
                    {formatRupees(billing.nextDueInvoice.balanceMinor)}{" "}
                    {billing.nextDueInvoice.dueDate &&
                      "due " + date(billing.nextDueInvoice.dueDate)}
                  </p>
                )}
                <p className={styles.hint}>
                  This summary shows INR records held here. Check current
                  balances with the studio.
                </p>
              </details>
              <Link className={styles.inline} href={base + "/finance"}>
                Quotations and payment history <ArrowRight size={14} />
              </Link>
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}
