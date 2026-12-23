import { describe, expect, it } from "vitest";
import { answerQuestion } from "../../src/shared/guide-search";

describe("In-page help", () => {
  it.each<[string, string, RegExp]>([
    ["Why does my task say unassigned?", "assignment", /project manager/],
    ["How do I cancel a task?", "trash", /Cancel task/],
    ["How can I restore a task?", "trash", /Restore/],
    [
      "How do I post without a project?",
      "announcements",
      /New team announcement/,
    ],
    [
      "Who can publish an announcement?",
      "announcements",
      /Only a company publisher/,
    ],
    ["What does Mark read do?", "inbox", /unread indicator/],
    ["Why can't I close an open request in Work insights?", "assignment", /Withdraw request/],
    ["How do I share the project with my client?", "people", /Share with client/],
    ["Where is People and Access?", "people", /People & access in the main sidebar/],
    ["How do I invite a team member?", "people", /navigation menu/],
    ["How do I customize project stages?", "projects", /Edit stages/],
    ["How do I move a task to a stage?", "projects", /Timeline → By stage/],
    ["Can I change a category color?", "projects", /Save category/],
    ["What is Work insights?", "work-insights", /confirmed deadlines/],
    ["Why is my assignment pending?", "assignment", /Review assignment/],
    ["What blocks a task?", "dependencies", /prerequisites/],
    ["How do I run a routine?", "automations", /Create private tasks/],
    ["What does Test rule do?", "automations", /matching work/],
    ["How do I create private tasks?", "private-tasks", /Only me/],
    ["How do I record a lead?", "leads", /main sidebar/],
    ["Where can I see my deals?", "leads", /Discussion and Proposal/],
    ["How do I create a project?", "projects", /Add project/],
    ["Where are the released deliverables?", "drawings", /Deliverables/],
    ["Where are the released drawings?", "drawings", /Deliverables/],
    ["How do I plan dependencies?", "dependencies", /Timeline/],
    ["Where are my drawings?", "drawings", /revision/],
    ["How can I download files?", "files", /Download/],
    ["How do I change my profile?", "profile", /Save profile/],
    ["How do I post a team announcement?", "announcements", /Team only/],
    ["Why is my task awaiting confirmation?", "assignment", /manager/],
    ["How do I turn off celebrations?", "appearance", /Off/],
  ])("answers the suggested question %s", (question, id, pattern) => {
    const answer = answerQuestion(question);
    expect(answer?.article.id).toBe(id);
    expect(answer?.text).toMatch(pattern);
  });
  it.each<[string, string, RegExp]>([
    [
      "Can my customer approve a drawing?",
      "drawings",
      /cannot approve deliverables/,
    ],
    [
      "As a consultant how do I review my drawing?",
      "consultant-start",
      /Reviews/,
    ],
    ["Who can confirm a drawing revision?", "drawings", /consultants/],
    ["Can I compare the two versions?", "drawings", /Compare/],
    ["How do I give my customer access?", "people", /exact email/],
    ["I’m unable to access my project", "access", /project membership/],
    ["Can a consultant read an archived project?", "archive", /read-only/],
    ["Does a WhatsApp reply confirm approval?", "sharing", /formal approvals/],
    ["Who can publish client updates?", "updates", /manager/],
    ["Can clients see my announcement?", "announcements", /Selected projects/],
    ["Who confirms commercial clearance?", "project-setup", /administrator/],
    ["How to restore a saved view?", "saved-views", /Saved views/],
    ["Can I undo a lead import?", "lead-import", /Undo Import Batch/],
    ["How to add a sub-task?", "subtasks", /Add subtask/],
    ["Where can I add income?", "commercial-history", /external accounting/],
    ["How do I remove several tasks?", "bulk", /20/],
    ["I can't see my task", "my-work", /Filters/],
    ["How to set task priority?", "priorities", /priority/],
    ["How do I save filters?", "saved-views", /Saved views/],
    ["How do I take a tour?", "tours", /Next/],
  ])("keeps the correct context for %s", (question, id, pattern) => {
    const answer = answerQuestion(question);
    expect(answer?.article.id).toBe(id);
    expect(answer?.text).toMatch(pattern);
    expect(answer?.text.length).toBeLessThan(366);
  });
  it.each([
    "",
    "   ",
    "???",
    "help",
    "owner",
    "How do I confirm?",
    "Can I restore?",
    "cancel my flight",
    "Are the clients coming for lunch?",
    "How can I delete a comment from a task?",
    "How do I remove the due date from my task?",
    "What is important about a meeting?",
    "what is the weather today",
    "who is the office manager?",
    "task",
    "project",
    "why is the moon blue?",
    "Where do I add a bank card?",
    "How do I delete my account?",
  ])("asks for clarification for %s", (q) => {
    expect(answerQuestion(q)).toBeNull();
  });
});
