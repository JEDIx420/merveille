import { directDelivery } from "@/shared/studio-delivery";
import { helpArticles, type HelpArticle } from "./help";

type Answer = { article: HelpArticle; text: string };
const articles = new Map(helpArticles.map((article) => [article.id, article]));
const ignored = new Set(
  "a an the for at how what when to i it is do does we did of in my our me can are from and you by there why get show want please with where about on would could may should need help which this that who just tell your their anyone".split(
    " ",
  ),
);

function normalize(input: string) {
  return input
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f'’]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\bsub tasks?\b/g, "subtask")
    .replace(/\bcheck lists?\b/g, "checklist")
    .replace(/\bcustomers?\b/g, "client")
    .replace(/\bwhats app\b/g, "whatsapp")
    .replace(/\b(?:announcments?|anouncements?)\b/g, "announcement");
}

function tokens(input: string) {
  return new Set(
    normalize(input)
      .split(" ")
      .filter((word) => word.length > 1 && !ignored.has(word))
      .map((word) => word.replace(/ies$/, "y").replace(/([^s])s$/, "$1")),
  );
}

// The chat reads only the same static guides as Help. Index once per module,
// keeping each answer with the section that actually matched the question.
const index = helpArticles.map((article) => ({
  article,
  heading: tokens(article.title),
  keywords: tokens(article.keywords.join(" ")),
  sections: article.sections.map((section) => {
    const text = section.text || section.steps?.join(" ") || article.summary;
    return { text, title: tokens(section.title), body: tokens(text) };
  }),
}));

function guideMatch(query: string): Answer | null {
  const words = [...tokens(query)];
  if (
    !words.length ||
    words.every((w) =>
      /^(task|project|file|new|add|change|remove|make|send|delete|cancel|undo|restore|recover|owner|approve|approval|review|confirm|draft|create|use|start|open|find|lost|email|see|name|system|work|status|access|share|update|request|mode|permission|member|team|save|account|setting|high|low|number)$/.test(
        w,
      ),
    )
  )
    return null;
  const scores: (Answer & { score: number })[] = [];
  for (const entry of index) {
    let top = 0,
      response = "";
    for (const section of entry.sections) {
      let score = 0,
        hits = 0,
        anchor = false;
      for (const word of words) {
        const weight = section.title.has(word)
          ? 6
          : entry.heading.has(word)
            ? 5
            : entry.keywords.has(word)
              ? 4
              : section.body.has(word)
                ? 1
                : 0;
        if (weight) hits++;
        if (weight >= 4) anchor = true;
        score += weight + (section.body.has(word) ? 1 : 0);
      }
      if (anchor && hits >= Math.ceil(words.length * 0.75) && score > top) {
        top = score;
        response = section.text;
      }
    }
    if (top)
      scores.push({ article: entry.article, text: response, score: top });
  }
  scores.sort((a, b) => b.score - a.score);
  const [first, second] = scores;
  if (!first || (second && first.score - second.score < 2)) return null;
  // Avoid cutting off a step or a permission warning halfway through.
  return {
    article: first.article,
    text: first.text.length > 365 ? first.article.summary : first.text,
  };
}

// The same verb can mean different things across sections. Resolve the object
// first (for example, restore a view vs restore a task) and keep role limits
// in the answer. No person, membership or record is inferred from the question.
export function answerQuestion(question: string): Answer | null {
  const q = normalize(question.slice(0, 800));
  if (!q) return null;
  function reply(id: string, text: string): Answer | null {
    const article = articles.get(id);
    return article ? { article, text } : null;
  }
  const task = /\b(tasks?|subtasks?|to do|work item|todo)\b/.test(q);
  const client = /\b(clients?|representatives?|homeowners?)\b/.test(q);
  const consultant = /\b(consultants?|reviewers?)\b/.test(q);
  const drawing =
    /\b(deliverables?|drawings?|blueprints?|floor plans?|released plans?|drawing revisions?)\b/.test(
      q,
    );
  const missing =
    /\b(cant|cannot|unable|missing|not seeing|not showing|not visible|dont see|not appear|disappeared|not find|no access|access denied|forbidden|locked out)\b/.test(
      q,
    );
  if (
    /\b(tours?|tutorials?|walkthrough|chatbot|ask help|show me around)\b/.test(
      q,
    )
  )
    return reply(
      "tours",
      "Choose Tour at the top of this page, or pick another section in Help & guides → Guided tours. Use Next and Back to explore the controls. Escape exits at any time.",
    );
  if (
    /\b(announc\w*|post without (?:a |any )?project|broadcasts?|bulletins?|notices?|company news|team only|message (?:the )?(?:whole |entire )?team)\b/.test(
      q,
    )
  ) {
    if (
      client ||
      consultant ||
      /\b(audience|who can see|selected projects)\b/.test(q)
    )
      return reply(
        "announcements",
        "Team only keeps an announcement internal. Selected projects includes clients and consultants on those projects. Check the intended audience before saving or publishing.",
      );
    if (
      /\b(publish|publisher|publishers)\b/.test(q) &&
      !/\b(without|no project)\b/.test(q)
    )
      return reply(
        "announcements",
        "Company administrators and company publishers can save a draft. Only a company publisher can open Inbox → Announcements, choose Publish announcement, review the audience and confirm. Managing a project alone does not grant publishing access.",
      );
    return reply(
      "announcements",
      "Choose Create → Team announcement, or New team announcement on Home. Keep Team only selected, add a title and message, then Save draft. No project is needed. Company administrators and publishers can draft. Only a company publisher can publish it from Inbox → Announcements.",
    );
  }
  if (/\b(bookmarks?|saved (updates?|notifications?|reminders?))\b/.test(q))
    return reply("inbox", "Open an update and choose Save. Use Inbox → Saved to find it again in this browser. Saving leaves the read status unchanged.");
  if (!client && !consultant && /\b(planner|collisions?|overlaps?|workload|try a date|double booked)\b/.test(q))
    return reply("work-insights", "Open Work insights → Week planner. Group by person or project and pick a day. Try a date compares deadlines in your open work without rescheduling anything.");
  if (/\b(whatsapp|copy update)\b/.test(q))
    return reply(
      "sharing",
      "Choose Copy update or Open WhatsApp Web where offered. Review the text, choose the recipient yourself and press Send in WhatsApp. The portal cannot verify delivery. Replies do not count as formal approvals.",
    );
  if (/\b(celebrat\w*|animations?|motion|confetti)\b/.test(q))
    return reply(
      "appearance",
      "Open Appearance and use Preview task completion. Choose Off to stop celebrations, Reduced for a quieter confirmation or Full for the complete effect. Your device’s reduced motion setting takes priority.",
    );
  if (/\b(themes?|dark mode|light mode|appearance)\b/.test(q))
    return reply(
      "appearance",
      "Open Appearance or Profile & preferences. Pick Dark or Light, or choose System to follow your device.",
    );
  if (
    /\b(sign in|log in|login|google|otp|one time code|email code|sign out|session expired|verification code)\b/.test(
      q,
    )
  )
    return reply(
      "access",
      "Choose Continue securely. Use your exact invited email address with Google if offered, or request an email code. If the address is rejected, ask an administrator to check the invitation. Keep the code private. Sign out from the sidebar on shared devices.",
    );
  if (client && !consultant && !drawing && !/\b(updates?|files?|documents?|approvals?|tasks?)\b/.test(q)
    && /\b(share|sharing|invite|inviting|project link|give .{0,35}access)\b/.test(q))
    return reply(
      "people",
      "Choose Share with client on the project card or in the project header. Copy project link works for existing clients after sign-in. An administrator can invite a new representative by exact email. Use People & access for existing accounts or main client access.",
    );
  if (/\b(categor(?:y|ies)|recolou?r|project colou?rs?)\b/.test(q) && !/\b(files?|documents?|leads?)\b/.test(q))
    return reply(
      "projects",
      "On a project card, choose Add category or select the current label. Enter a name, pick a color and choose Save category. Only you see it on Projects and Home. Filters → Category finds other projects with that name.",
    );
  if (!client && !consultant && /\bstages?\b/.test(q) && !/\b(approv\w*|invoic\w*|pay\w*|clearance)\b/.test(q))
    return reply(
      "projects",
      task || /\btimeline\b/.test(q)
        ? "Open Timeline → By stage. The assigned manager can choose Add task in a stage or use Move to stage on an existing task. Use Schedule to check dates."
        : "Projects start without stages. Choose Add stages and name each stage. Later, the assigned project manager can open Overview → Add stages or Edit stages. Clear stages removes unused stages when saved",
    );
  if (!client && !consultant && !drawing && !/\b(changes?|materials?|approvals?|access|leave|payments?)\b/.test(q)
    && (/\b(open request|withdraw (?:my |a |the )?request|request now|follow up on (?:my |a |the )?request)\b/.test(q)
      || (/\b(pending|assignment|request|insights?)\b/.test(q) && /\b(follow up|remind|withdraw|complete|close|finish|next step)\b/.test(q))))
    return reply(
      "assignment",
      "Only the project manager can confirm the owner and date through Review assignment. For your own pending request, choose Follow up → Send reminder or Withdraw request with a reason when available. After assignment, use Complete task when the work is finished.",
    );
  if (
    /\b(invite|inviting|invitation\w*|people (?:and )?access|grant access|give .{0,40}access|add (?:a |new )?(?:user|member|teammate|client|consultant|team member))\b/.test(
      q,
    )
  )
    return reply(
      "people",
      "Administrators can open People & access in the main sidebar. On a phone, open the navigation menu first. Use the person’s exact email and check their project access. Share the invitation link privately. Copying the link does not send an email.",
    );
  if (
    /\b(lead import|imports?|imported|importing|spreadsheet|xlsx?|csv|excel)\b/.test(
      q,
    ) &&
    !drawing &&
    !task
  )
    return reply(
      "lead-import",
      /\b(undo|revert|restore)\b/.test(q)
        ? "Choose Undo Import Batch in the import result. Review the counts. Records edited after import can be preserved."
        : "Open Leads & deals → Import Spreadsheet. Map your CSV or XLSX columns and choose Preview Import. Review duplicates and invalid rows before you choose Confirm Import.",
    );
  if (/\b(deals?|sales pipeline)\b/.test(q))
    return reply(
      "leads",
      "In the main sidebar or phone menu, open Leads & deals → Deals. Discussion and Proposal count as open. Won includes leads linked to projects. An administrator can open a Won deal and choose Link existing project.",
    );
  if (/\b(leads?|enquir\w*|prospects?|intake)\b/.test(q))
    return reply(
      "leads",
      "Open Leads & deals in the main sidebar or phone menu, then choose Quick Lead. Record the name, requirement and next action. Administrators, owners and people with intake access can use Leads & deals. Joining a project alone does not grant access.",
    );
  if (/\b(archive\w*|closed project|read only project)\b/.test(q))
    return reply(
      "archive",
      "Open Archive in navigation or Workspace tools. Archived work is read-only. Clients and consultants keep the views and downloads their membership and the publication history allow.",
    );
  if (
    /\b(project rules?|test rule|test a rule|test my rule|testing a rule|rule draft|simulate a rule)\b/.test(
      q,
    )
  )
    return reply(
      "automations",
      "In Automations, open a project under Project rules. Choose Create rule and a template. Select a teammate for task actions. Test rule shows matching work and proposed effects. Save draft keeps it for team review. Project rules do not run automatically.",
    );
  if (
    /\b(automation\w*|automate|routines?|recurr\w*|repeat(?:ing)? tasks?|run now|preview vs run|studio examples)\b/.test(
      q,
    )
  ) {
    if (/\b(paused?|resume|restart)\b/.test(q))
      return reply(
        "automations",
        "Open Automations → My routines. Pause stops new manual runs and keeps existing tasks. To resume, choose Edit & resume, review the tasks, then Save & resume manual use.",
      );
    return reply(
      "automations",
      "In Automations, choose a template or open My routines → New routine. Review up to three private tasks and choose Save routine. Preview tasks shows dates. Run now → Create private tasks adds them once. Project rules and reminders stay as drafts.",
    );
  }
  if (
    /\b(insights?|pending work|upcoming deadlines?|deadline outlook|busiest day)\b/.test(
      q,
    )
  )
    return reply(
      "work-insights",
      "Inbox shows updates. Work insights helps plan open work. Select a day to see confirmed deadlines, or inspect blocked tasks and assignment requests. Open the task name for the next step. Requested dates stay outside the confirmed schedule.",
    );
  if (/\b(mark (?:as )?read|inbox|notifications?|unread)\b/.test(q))
    return reply(
      "inbox",
      "Search Inbox by task or project. Open the item to see the current details and take action. Mark read clears the unread indicator only. Completing work or making a decision happens on the original item.",
    );
  if (
    /\b(activat\w*|commercial clearance|quotations?|scope acceptance|setup pending|external clearance)\b/.test(
      q,
    )
  )
    return reply(
      "project-setup",
      directDelivery ? "The assigned project manager opens Overview and chooses Activate project. Stages are optional. For additional work, review the scope in Changes." : "The main client accepts the exact quotation or scope. An administrator confirms external clearance for that version. The project manager then reviews activation or additional work. Revisions need their own checks.",
    );
  if (
    /\b(income|payments?|expenses?|accounting|financ\w*|receipts?|commercial history|invoices?)\b/.test(
      q,
    )
  )
    return reply(
      directDelivery ? "project-setup" : "commercial-history",
      directDelivery ? "This workspace tracks project work. Ask your team about records held outside the workspace." : "Use the firm’s external accounting system for new income and expenses. Where access allows, find historical records under the project’s More → Commercial history. Issued invoices and confirmed receipts track different amounts.",
    );
  if (
    /\b(files?|pdfs?|documents?|attachments?|download\w*)\b/.test(q) &&
    !/\b(approv\w*|compare|review)\b/.test(q)
  )
    return reply(
      "files",
      "Open the project’s Documents or the item’s attachment. Check the revision and use Download if the preview is unavailable. If access fails, ask the manager to check the file’s audience and your membership. Private links still require authorization.",
    );
  if (
    drawing ||
    /\b(revisions?|compar\w* .{0,35}versions?|released version)\b/.test(q)
  ) {
    if (/\b(compar\w*|side by side|differences?)\b/.test(q))
      return reply(
        "drawings",
        "Open the project’s Deliverables, select a revision and choose Compare. Pick a second revision, then use Zoom in or Fit to view. Select End comparison and check the revision label before recording a decision.",
      );
    if (
      consultant &&
      !client &&
      /\b(my review|as a consultant|reviewing|how do i review)\b/.test(q)
    )
      return reply(
        "consultant-start",
        "Open Reviews or the project’s Deliverables. Match the deliverable number, revision label and file before recording your decision. Approval applies to that version alone. The assigned manager handles release.",
      );
    return reply(
      "drawings",
      "Open the project’s Deliverables and check the revision label. Designated consultants approve that exact version, then the assigned manager releases it. Clients see permitted releases and cannot approve deliverables. A new draft leaves the current release in place.",
    );
  }
  if (
    /\b(client updates?|internal notes?|published updates?|project updates?|publish (?:an? |the )?update|client feed)\b/.test(
      q,
    )
  )
    return reply(
      "updates",
      "Prepare the update in the project’s Updates tab. The assigned manager reviews the version and publishes it or returns it for changes. Clients see only published updates for their audience. Internal notes and discussions stay private.",
    );
  if (/\b(snags?|issues?|site issues?|repairs?|permits?|k ?smart)\b/.test(q))
    return reply(
      "materials",
      "Open the project’s More menu for Issues or Approvals where available. The manager verifies reported repairs and can reopen issues. Approval records track evidence manually. They never grant permission.",
    );
  if (
    /\b(selections?|materials?|change request\w*|acknowledg\w*|formal decision\w*)\b/.test(
      q,
    )
  )
    return reply(
      "changes",
      "Open the selection or change record and check the version and named decision-maker. Use the available formal action if authorised. A comment, acknowledgement or message does not grant approval.",
    );
  if (
    /\b(permissions?|access denied|forbidden|grants?|roles?|switch roles?|admin(?:istrator)? (?:a )?manager|admin(?:istrator)? (?:also |the )?(?:project )?manager)\b/.test(
      q,
    ) ||
    (missing && /\b(project|access|workspace)\b/.test(q) && !task)
  )
    return reply(
      "access",
      "Check the exact invited email and ask an administrator to verify your project membership and grants. Company administrator, owner and project manager are separate permissions. Confirming assignments or releasing deliverables requires the project manager role.",
    );
  if (
    /\b((?:update|edit|change) (?:my )?(?:profile|display name|name)|profile settings)\b/.test(
      q,
    )
  )
    return reply(
      "profile",
      "Open Profile & preferences from the sidebar. Edit Display name, choose Save profile and wait for confirmation. Ask an administrator about changes to your invited address.",
    );
  if (
    !task &&
    /\b(?:create|add|start|make) (?:an? )?(?:new )?project\b/.test(q)
  )
    return reply(
      "projects",
      "Open Projects → Add project. Enter the project name and select the project manager, then choose Create project. If Add project is missing, ask your administrator to check your access.",
    );
  if (
    client &&
    !task &&
    /\b(projects?|portal|dashboard|see|start|view|find|access|progress|review|client home)\b/.test(
      q,
    )
  )
    return reply(
      "client-start",
      "Open My Projects and choose your project. Overview and Updates show published progress. Use Released deliverables for current versions and For your review for pending decisions. Ask the manager about missing releases or updates.",
    );
  if (
    consultant &&
    !task &&
    /\b(projects?|portal|dashboard|see|start|view|find|access|approv\w*|review\w*)\b/.test(
      q,
    )
  )
    return reply(
      "consultant-start",
      "Open Reviews or the project’s Deliverables. Check the deliverable number, revision and file, then record the decision for that version. The assigned manager releases it after required reviews.",
    );
  if (
    /\b(dependenc\w*|prerequisites?|milestones?|timeline|blocks? (?:a |my |the )?task|blocked tasks?|tasks? (?:is |are )?blocked|blocking work)\b/.test(
      q,
    )
  )
    return reply(
      "dependencies",
      "Open the project Timeline → Dependencies to see connected work. Finish the blocking tasks first. A project manager can change prerequisites in the task’s Dependencies & milestone section.",
    );
  if (
    /\b(saved views?|save (?:a |the |my )?(?:view|filters?)|restore (?:a |my )?view)\b/.test(
      q,
    )
  )
    return reply(
      "saved-views",
      "Set your filters, search, grouping and sort order. Open Saved views and give this setup a name. Select it again in Saved views to restore it. This changes only how you see the work.",
    );
  // Removing a field or comment should never suggest deleting the whole task.
  if (
    task &&
    /\b(delete|remove|cancel|restore|recover)\b/.test(q) &&
    /\b(comments?|notes?|descriptions?|due dates?|deadlines?|labels?|filters?|assignees?|owners?|people|person|members?|priority|tags?|attachments?)\b/.test(
      q,
    )
  )
    return null;
  if (task && /\b(multiple|several|many|bulk|batch|at once|together)\b/.test(q))
    return reply(
      "bulk",
      "Choose Select tasks and select up to 20 visible tasks. Use Complete or Trash if available. Check each result, since some tasks may need a separate permission or a completed subtask first.",
    );
  if (task && /\bcancel\w*\b/.test(q))
    return reply(
      "trash",
      "The project manager opens the project task, chooses Cancel task, enters a reason and confirms. The manager can also cancel a pending assignment. Find the record under Cancelled.",
    );
  if (
    /\btrash\b/.test(q) ||
    (task && /\b(restore|recover|deleted|removed|undo deletion)\b/.test(q))
  ) {
    if (
      /\b(move|delete|remove)\b/.test(q) &&
      !/\b(restore|recover|undo)\b/.test(q)
    )
      return reply(
        "trash",
        "Open the task → Task actions → Move to Trash. Review any subtasks before confirming. This is a recoverable removal.",
      );
    return reply(
      "trash",
      "Open Profile & preferences → Open your Trash. Choose Restore beside the removed task, then check its original project or My Tasks. Cancelled tasks appear under Cancelled.",
    );
  }
  if (task && /\b(delete|remove)\b/.test(q))
    return reply(
      "trash",
      "Open the task and expand Task actions. Choose Move to Trash and review any subtasks before confirming. You can restore removed tasks from your profile.",
    );
  if (/\b(checklists?|subtasks?|child tasks?)\b/.test(q))
    return reply(
      "subtasks",
      "Open the parent task. Use Checklist → New checklist item → Add for a small check. Use Subtasks → Add subtask for work needing its own assignee and date. Finish open subtasks before completing the parent.",
    );
  if (
    task &&
    /\b(complete|close|finish|done|reopen|undo completion|tick)\b/.test(q)
  )
    return reply(
      "tasks-complete",
      "Use the circle beside an eligible task to complete it, or reopen a completed task where permitted. If unavailable, check for a pending assignment, open subtasks or unfinished prerequisites. Archived work is read-only.",
    );
  if (task && /\b(private|personal|only me|promote)\b/.test(q))
    return reply(
      "private-tasks",
      "Choose Add task → Private · Only me to keep work personal. To share it later, open the task and choose Move to a project where available. Review personal details before confirming.",
    );
  if (
    /\b(unassigned|assignees?|assignments?|assigned to me|reassign\w*|awaiting confirmation|requested (?:person|date)|needs a person|no person|suggested (?:date|owner))\b/.test(
      q,
    ) ||
    (task &&
      /\b(assign\w*|confirm\w*|owners?|owns?|requested|deadlines?|due dates?)\b/.test(
        q,
      ))
  )
    return reply(
      "assignment",
      "Open the task to check the requested person and date. The project manager confirms both through Review assignment. No person selected means nobody was proposed. My work includes requests. Assigned to me shows confirmed assignments.",
    );
  if (task && (missing || /\b(find|lost|empty|search)\b/.test(q)))
    return reply(
      "my-work",
      "In My Tasks, select My work → All. Clear search and Filters. Check the project’s Tasks tab, then Trash. Assigned to me shows confirmed assignments only.",
    );
  if (task && /\b(add|new|create|make)\b/.test(q))
    return reply(
      "tasks-create",
      "In My Tasks, choose Add task and enter a name. Keep it private or choose a project. Pick a person and date for shared work. Choose Create task or Request assignment as offered.",
    );
  return guideMatch(q);
}
