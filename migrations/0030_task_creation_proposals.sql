-- Preserve suggestions separately from manager-confirmed task assignments/deadlines.
ALTER TABLE tasks ADD COLUMN proposed_assignee_user_id TEXT REFERENCES users(id);
ALTER TABLE tasks ADD COLUMN proposed_due_date TEXT;
CREATE INDEX idx_tasks_creator_work ON tasks(org_id,creator_user_id,project_id,created_at);
