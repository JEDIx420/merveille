"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { BookOpen, Search, X, ChevronRight, CircleHelp, Check, Clock3, SlidersHorizontal } from "lucide-react";
import { useSession } from "@/components/session";
import { helpArticles, helpCategories, searchHelp, type HelpArticle, type HelpAudience, type HelpCategory } from "@/shared/help";
import { StudioSelect } from "@/components/workspace/view-controls";
import styles from "./page.module.css";

const audienceOptions: HelpAudience[] = ["Team", "Managers", "Clients", "Consultants", "Administrators", "Lead intake"];
export default function HelpCentre() {
  const { principal } = useSession();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<HelpCategory | undefined>();
  const [audience, setAudience] = useState<HelpAudience | undefined>();
  const [selected, setSelected] = useState("first-day");
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const results = useMemo(() => searchHelp(query, category, audience), [query, category, audience]);
  const article = helpArticles.find(a => a.id === selected) || helpArticles[0];
  const searching = !!query.trim() || !!category || !!audience;
  const roles = principal?.roles || [];
  const memberships = principal?.projectMemberships || [];
  const allowedAudience = new Set<HelpAudience>(["Everyone"]);
  if (roles.includes("ADMIN")) allowedAudience.add("Administrators");
  if (roles.some(r=>["ADMIN","OWNER"].includes(r)) || principal?.intakeAccess) allowedAudience.add("Lead intake");
  if (roles.some(r=>["ADMIN","OWNER"].includes(r)) || memberships.some(m=>(m.roles || [m.projectRole]).some(r=>["MANAGER","TEAM_MEMBER","STAFF"].includes(r || "")))) allowedAudience.add("Team");
  if (memberships.some(m=>(m.roles || [m.projectRole]).includes("MANAGER"))) allowedAudience.add("Managers");
  if (memberships.some(m=>(m.roles || [m.projectRole]).includes("CONSULTANT"))) allowedAudience.add("Consultants");
  if (memberships.some(m=>(m.roles || [m.projectRole]).some(r=>["MAIN_CLIENT","CLIENT_REP"].includes(r || "")))) allowedAudience.add("Clients");
  const canUseAction = article.audience.some(a=>allowedAudience.has(a));
  useEffect(() => {
    const sync = () => { const url=new URL(window.location.href); const id=url.hash.slice(1) || url.searchParams.get("article") || ""; if(helpArticles.some(a=>a.id===id))setSelected(id); };
    sync(); window.addEventListener("hashchange",sync); window.addEventListener("popstate",sync);
    return()=>{window.removeEventListener("hashchange",sync);window.removeEventListener("popstate",sync);};
  },[]);
  function openArticle(id: string) {
    setSelected(id); setCopied(false); setCopyError("");
    window.history.pushState(null,"",`/help#${id}`);
    requestAnimationFrame(()=>{ heading.current?.focus({preventScroll:true}); heading.current?.scrollIntoView({block:"start",behavior:"auto"}); });
  }
  function clear() { setQuery(""); setCategory(undefined); setAudience(undefined); }
  return <div className={styles.help}>
    <header className={styles.hero}>
      <div className={styles.titleRow}><span className={styles.book}><BookOpen size={23} aria-hidden="true" /></span><div><h1>Help & guides</h1><p>A clear next step for every part of your project.</p></div></div>
      <div className={styles.searchWrap}><Search size={20} aria-hidden="true" /><input type="search" aria-label="Search help articles" placeholder="Try “assign a task”, “drawing revision” or “restore”…" value={query} onChange={e=>setQuery(e.target.value)} />{query && <button type="button" aria-label="Clear help search" onClick={()=>setQuery("")}><X size={17} /></button>}</div>
      <div className={styles.popular}><span>Quick answers</span>{["tasks-create","assignment","trash"].map(id=>{const a=helpArticles.find(a=>a.id===id)!;return <button key={id} onClick={()=>openArticle(id)}>{id==="tasks-create"?"Create a task":id==="assignment"?"Why awaiting confirmation?":"Restore a task"}</button>;})}</div>
    </header>
    <section className={styles.start} aria-label="Getting started guides">
      <div><h2>New to the workspace?</h2><p>Choose a short guide and learn as you work.</p></div>
      <div className={styles.startLinks}>{["first-day",...(allowedAudience.has("Managers")?["manager-start"]:allowedAudience.has("Team")?["team-start"]:allowedAudience.has("Consultants")?["consultant-start"]:["client-start"])].map(id=>{const a=helpArticles.find(a=>a.id===id)!;return <button key={id} onClick={()=>openArticle(id)}><BookOpen size={17} aria-hidden="true" /><span>{a.title}</span><ChevronRight size={16} aria-hidden="true" /></button>;})}</div>
    </section>
    <div className={styles.filters}>
      <div className={styles.categories} aria-label="Help categories"><button aria-pressed={!category} onClick={()=>setCategory(undefined)}>All guides</button>{helpCategories.map(c=><button key={c} aria-pressed={category===c} onClick={()=>setCategory(c)}>{c}</button>)}</div>
      <label className={styles.audience}><SlidersHorizontal size={15} aria-hidden="true" /><span>Guides for</span><StudioSelect aria-label="Help guide audience" value={audience||""} onChange={e=>setAudience((e.target.value||undefined) as HelpAudience|undefined)}><option value="">Everyone</option>{audienceOptions.map(a=><option key={a}>{a}</option>)}</StudioSelect></label>
    </div>
    <div className={styles.library}>
      <aside className={styles.index} aria-label="Help article index">
        <div className={styles.indexHeading}><h2>{searching?"Matching guides":"Browse the field guide"}</h2><span role="status">{results.length} {results.length===1?"guide":"guides"}</span></div>
        <div className={styles.articleList}>{results.map(a=><button key={a.id} aria-current={a.id===selected?"page":undefined} onClick={()=>openArticle(a.id)}><span className={styles.articleCategory}>{a.category}</span><strong>{a.title}</strong><span>{a.summary}</span><ChevronRight size={15} aria-hidden="true" /></button>)}</div>
        {results.length===0 && <div className={styles.empty}><CircleHelp size={24} aria-hidden="true"/><h3>No matching guide yet</h3><p>Try a shorter phrase such as “assign”, “delete” or “drawing”. You can also clear the filters and browse.</p><button onClick={clear}>Clear search and filters</button></div>}
        <p className={styles.indexNote}>These guides explain the workspace. They never change your identity or permissions.</p>
      </aside>
      <article className={styles.article} aria-label="Selected help article">
        <header className={styles.articleHeader}><span className={styles.articleCategory}>{article.category}</span><h2 ref={heading} tabIndex={-1}>{article.title}</h2><p>{article.summary}</p><div className={styles.articleMeta}><span><Clock3 size={14} aria-hidden="true" />{Math.max(2, Math.ceil(article.sections.flatMap(s=>[s.text||"",s.tip||"",...(s.steps||[])]).join(" ").split(/\s+/).length/170))} min read</span><span>{article.audience.join(", ")}</span><button type="button" onClick={async()=>{setCopyError("");try{await navigator.clipboard.writeText(`${window.location.origin}/help#${article.id}`);setCopied(true);}catch{setCopyError("Select and copy the address in your browser to share this guide.");}}}>{copied?<><Check size={13} aria-hidden="true"/>Link copied</>:"Copy guide link"}</button></div>{copyError&&<p role="status" className={styles.copyError}>{copyError}</p>}</header>
        <div className={styles.articleBody}>{article.sections.map((s)=><section key={s.title}><h3>{s.title}</h3>{s.text&&<p>{s.text}</p>}{s.steps&&<ol>{s.steps.map(step=><li key={step}>{step}</li>)}</ol>}{s.tip&&<div className={styles.tip}><CircleHelp size={17} aria-hidden="true"/><p>{s.tip}</p></div>}</section>)}</div>
        {article.action && canUseAction && <div className={styles.action}><Link href={article.action.href}>{article.action.label}<ChevronRight size={16} aria-hidden="true"/></Link><span>Your existing permissions apply.</span></div>}
        <footer className={styles.related}><h3>Keep going</h3>{article.related.map(id=>helpArticles.find(a=>a.id===id)).filter((a):a is HelpArticle=>!!a).map(a=><button key={a.id} onClick={()=>openArticle(a.id)}><span>{a.title}</span><ChevronRight size={15} aria-hidden="true"/></button>)}<div className={styles.support}><CircleHelp size={18} aria-hidden="true"/><p>Still blocked? Ask your project manager about the item or an administrator about access. Include the screen, item name and visible error. Keep sign-in codes and private files out of public messages.</p></div></footer>
      </article>
    </div>
  </div>;
}
