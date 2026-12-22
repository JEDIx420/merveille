import React from "react";
import { BRAND_CONFIG } from "@/shared/config";
import styles from "./skeleton.module.css";

export type SkeletonVariant = "list" | "cards" | "chart" | "form" | "detail" | "dashboard" | "inbox" | "project";
const Line = ({ width = "full", large = false }: { width?: "full" | "long" | "medium" | "short"; large?: boolean }) =>
  <span className={`${styles.line} ${styles[width]} ${large ? styles.large : ""}`} />;
function List({ rows = 4 }: { rows?: number }) {
  return <div className={styles.list}>{Array.from({ length: rows }, (_, index) => <div className={styles.row} key={index}>
    <span className={styles.circle} /><div className={styles.rowText}><Line width={index % 2 ? "long" : "medium"} /><Line width="short" /></div><span className={styles.pill} /><Line width="short" />
  </div>)}</div>;
}
function Chart() {
  return <div className={styles.chart}><div className={styles.chartHeading}><Line width="medium" large /><Line width="short" /></div>
    <div className={styles.stats}>{[0, 1, 2, 3].map(index => <div key={index}><Line width="medium" /><span className={styles.number} /></div>)}</div>
    <div className={styles.plot}>{[35, 62, 45, 78, 55, 86, 64, 74].map((height, index) => <span key={index} style={{ height: `${height}%` }} />)}</div>
  </div>;
}
function Cards() {
  return <div className={styles.cards}>{[0, 1, 2].map(index => <div className={styles.card} key={index}><span className={styles.square} /><Line width="long" large /><Line /><Line width="medium" /><span className={styles.track} /></div>)}</div>;
}
function Form() {
  return <div className={styles.form}>{[0, 1, 2, 3].map(index => <div key={index}><Line width="short" /><span className={styles.input} /></div>)}<span className={styles.formAction} /></div>;
}
/** Decorative placeholders reserve the actual shape of a view without inventing records. */
export function Skeleton({ variant = "list", label = "Loading your workspace…" }: { variant?: SkeletonVariant; label?: string }) {
  return <div className={styles.skeleton} role="status" aria-label={label} aria-live="polite" aria-busy="true" data-skeleton={variant}>
    <span className={styles.srOnly}>{label}</span>
    <div aria-hidden="true" className={styles.shapes}>
      {variant === "chart" ? <Chart /> : variant === "cards" ? <Cards /> : variant === "form" ? <Form /> : variant === "detail" ? <>
        <Line width="long" large /><div className={styles.detailMeta}><span className={styles.pill} /><span className={styles.pill} /></div><Line /><Line width="long" /><div className={styles.detailBlock}><Line width="short" large /><List rows={3} /></div>
      </> : variant === "dashboard" ? <><div className={styles.dashboard}><div className={styles.brief}><Line width="medium" large /><Line width="long" /><List rows={2} /></div><List rows={3} /></div><List rows={5} /></> : variant === "project" ? <><div className={styles.projectHeader}><span className={styles.square} /><div><Line width="medium" large /><Line width="long" /></div></div><div className={styles.tabs}><span /><span /><span /><span /><span /></div><List /></> : variant === "inbox" ? <><div className={styles.brief}><Line width="medium" large /><Line width="long" /></div><List rows={3} /></> : <List />}
    </div>
  </div>;
}
/** Session startup never borrows a cached identity, role, project name or task. */
export function LaunchRecovery() {
  return (
    <section className={styles.recovery} role="alert">
      <h2>The workspace couldn’t start</h2>
      <p>Check your connection, then try opening this page again.</p>
      <a href="" className="btn-primary">Try again</a>
    </section>
  );
}

export function WorkspaceSkeleton({ variant = "dashboard" }: { variant?: SkeletonVariant }) {
  return (
    <div className={styles.workspace} aria-busy="true" data-workspace-skeleton="true">
    <aside className={styles.sidebar} aria-hidden="true"><div className={styles.brand}><img src={BRAND_CONFIG.logoPath} alt="" width="34" height="34" /><strong>{BRAND_CONFIG.companyName}</strong></div><div className={styles.nav}>{[0,1,2,3,4].map(index => <div key={index}><span className={styles.square} /><Line width="medium" /></div>)}</div></aside>
    <div className={styles.body}><header className={styles.topbar} aria-hidden="true"><span className={styles.mobileBrand}><img src={BRAND_CONFIG.logoPath} alt="" width="32" height="32" /><strong>{BRAND_CONFIG.companyName}</strong></span><Line width="short" /><div className={styles.tools}><span /><span /><span /></div></header><main className={styles.content}><div className={styles.pageHeading} aria-hidden="true"><Line width="medium" large /><Line width="short" /></div><Skeleton variant={variant} label="Opening your workspace…" /></main></div>
    </div>
  );
}
