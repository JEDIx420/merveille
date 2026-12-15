/** Current, authorized source context; never a stored snapshot of private work. */
export interface InboxContext {
  kind: string;
  title: string;
  summary: string;
  projectName?: string;
  projectCode?: string;
  assigneeName?: string;
  proposedAssigneeName?: string;
  proposedDueDate?: string;
  dueDate?: string;
  status?: string;
  actionLabel: string;
  targetUrl: string;
  urgency: "OVERDUE" | "TODAY" | "REVIEW" | "INFO";
}
export interface InboxNotification {
  id: string;
  title: string;
  body_text: string;
  target_url: string;
  created_at: number;
  is_read: number;
  source_entity_type: string;
  source_entity_id: string;
  occurrenceCount: number;
  notificationIds: string[];
  context: InboxContext;
}
