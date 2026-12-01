-- Recoverable task removal. Original task state and all historical records remain intact.
ALTER TABLE tasks ADD COLUMN trashed_at INTEGER;
ALTER TABLE tasks ADD COLUMN trashed_by TEXT REFERENCES users(id);
ALTER TABLE tasks ADD COLUMN trash_batch TEXT;
ALTER TABLE personal_tasks ADD COLUMN trashed_at INTEGER;
ALTER TABLE personal_tasks ADD COLUMN trashed_by TEXT REFERENCES users(id);
ALTER TABLE personal_tasks ADD COLUMN trash_batch TEXT;
CREATE INDEX tasks_trash ON tasks(org_id,trashed_at);
CREATE INDEX personal_tasks_trash ON personal_tasks(org_id,owner_user_id,trashed_at);
CREATE TABLE task_creation_requests (
 org_id TEXT NOT NULL, actor_id TEXT NOT NULL, request_key TEXT NOT NULL,
 fingerprint TEXT NOT NULL, task_id TEXT NOT NULL, task_scope TEXT NOT NULL,
 PRIMARY KEY(org_id,actor_id,request_key)
);
-- Private effects never enter the project event stream.
CREATE TABLE personal_celebration_events (
 id TEXT PRIMARY KEY, org_id TEXT NOT NULL, owner_user_id TEXT NOT NULL,
 task_id TEXT NOT NULL REFERENCES personal_tasks(id), revision INTEGER NOT NULL, created_at INTEGER NOT NULL,
 consumed_at INTEGER
);
CREATE INDEX personal_celebration_owner ON personal_celebration_events(org_id,owner_user_id,created_at);
CREATE TRIGGER celebrate_personal_task_completed AFTER UPDATE OF status ON personal_tasks
 WHEN NEW.status='COMPLETED' AND OLD.status!='COMPLETED' AND NEW.trashed_at IS NULL BEGIN
 INSERT INTO personal_celebration_events VALUES(lower(hex(randomblob(16))),NEW.org_id,NEW.owner_user_id,NEW.id,NEW.revision,unixepoch()*1000,NULL);
END;
-- Database guards also cover specialist commands, jobs and old mutation paths.
CREATE TRIGGER reject_trashed_task_update BEFORE UPDATE ON tasks
 WHEN OLD.trashed_at IS NOT NULL AND NEW.trashed_at IS NOT NULL BEGIN SELECT RAISE(ABORT,'Restore the task before changing it.'); END;
CREATE TRIGGER reject_trashed_personal_update BEFORE UPDATE ON personal_tasks
 WHEN OLD.trashed_at IS NOT NULL AND NEW.trashed_at IS NOT NULL BEGIN SELECT RAISE(ABORT,'Restore the task before changing it.'); END;
CREATE TABLE project_draft_requests (
 org_id TEXT NOT NULL, actor_id TEXT NOT NULL, request_key TEXT NOT NULL, fingerprint TEXT NOT NULL,
 project_id TEXT NOT NULL REFERENCES projects(id), PRIMARY KEY(org_id,actor_id,request_key)
);
CREATE TRIGGER task_child_parent_live BEFORE INSERT ON tasks WHEN NEW.parent_task_id IS NOT NULL BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM tasks p JOIN projects j ON j.id=p.project_id WHERE p.id=NEW.parent_task_id AND p.project_id=NEW.project_id AND p.org_id=NEW.org_id AND p.parent_task_id IS NULL AND p.trashed_at IS NULL AND p.status NOT IN ('COMPLETED','CANCELLED') AND j.is_archived=0) THEN RAISE(ABORT,'Parent task is no longer open.') END;
END;
CREATE TRIGGER personal_child_parent_live BEFORE INSERT ON personal_tasks WHEN NEW.parent_task_id IS NOT NULL BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM personal_tasks p WHERE p.id=NEW.parent_task_id AND p.org_id=NEW.org_id AND p.owner_user_id=NEW.owner_user_id AND p.parent_task_id IS NULL AND p.trashed_at IS NULL AND p.status NOT IN ('COMPLETED','CANCELLED','PROMOTED')) THEN RAISE(ABORT,'Parent task is no longer open.') END;
END;
CREATE TRIGGER task_complete_children BEFORE UPDATE OF status ON tasks WHEN NEW.status='COMPLETED' AND OLD.status!='COMPLETED' BEGIN
 SELECT CASE WHEN EXISTS(SELECT 1 FROM tasks c WHERE c.parent_task_id=NEW.id AND c.trashed_at IS NULL AND c.status NOT IN ('COMPLETED','CANCELLED')) THEN RAISE(ABORT,'Complete unfinished subtasks first.') END;
END;
CREATE TRIGGER personal_complete_children BEFORE UPDATE OF status ON personal_tasks WHEN NEW.status='COMPLETED' AND OLD.status!='COMPLETED' BEGIN
 SELECT CASE WHEN EXISTS(SELECT 1 FROM personal_tasks c WHERE c.parent_task_id=NEW.id AND c.trashed_at IS NULL AND c.status NOT IN ('COMPLETED','CANCELLED','PROMOTED')) THEN RAISE(ABORT,'Complete unfinished subtasks first.') END;
END;
CREATE TRIGGER task_comment_live BEFORE INSERT ON task_comments BEGIN
 SELECT CASE WHEN EXISTS(SELECT 1 FROM tasks WHERE id=NEW.task_id AND trashed_at IS NOT NULL) THEN RAISE(ABORT,'Restore the task first.') END;
END;
CREATE TRIGGER task_checklist_live BEFORE INSERT ON task_checklist_items BEGIN
 SELECT CASE WHEN EXISTS(SELECT 1 FROM tasks WHERE id=NEW.task_id AND trashed_at IS NOT NULL) THEN RAISE(ABORT,'Restore the task first.') END;
END;
CREATE TRIGGER task_checklist_update_live BEFORE UPDATE ON task_checklist_items BEGIN
 SELECT CASE WHEN EXISTS(SELECT 1 FROM tasks WHERE id=NEW.task_id AND trashed_at IS NOT NULL) THEN RAISE(ABORT,'Restore the task first.') END;
END;
CREATE TRIGGER personal_comment_live BEFORE INSERT ON personal_task_comments BEGIN
 SELECT CASE WHEN EXISTS(SELECT 1 FROM personal_tasks WHERE id=NEW.personal_task_id AND trashed_at IS NOT NULL) THEN RAISE(ABORT,'Restore the task first.') END;
END;
CREATE TRIGGER personal_checklist_live BEFORE INSERT ON personal_task_checklist_items BEGIN
 SELECT CASE WHEN EXISTS(SELECT 1 FROM personal_tasks WHERE id=NEW.personal_task_id AND trashed_at IS NOT NULL) THEN RAISE(ABORT,'Restore the task first.') END;
END;
CREATE TRIGGER personal_checklist_update_live BEFORE UPDATE ON personal_task_checklist_items BEGIN
 SELECT CASE WHEN EXISTS(SELECT 1 FROM personal_tasks WHERE id=NEW.personal_task_id AND trashed_at IS NOT NULL) THEN RAISE(ABORT,'Restore the task first.') END;
END;
CREATE TRIGGER task_collaborator_live BEFORE INSERT ON task_collaborators BEGIN
 SELECT CASE WHEN EXISTS(SELECT 1 FROM tasks WHERE id=NEW.task_id AND trashed_at IS NOT NULL) THEN RAISE(ABORT,'Restore the task first.') END;
END;
CREATE TRIGGER studio_labels_live BEFORE INSERT ON studio_task_labels BEGIN
 SELECT CASE WHEN (NEW.task_scope='PROJECT' AND EXISTS(SELECT 1 FROM tasks WHERE id=NEW.task_id AND trashed_at IS NOT NULL)) OR (NEW.task_scope='PERSONAL' AND EXISTS(SELECT 1 FROM personal_tasks WHERE id=NEW.task_id AND trashed_at IS NOT NULL)) THEN RAISE(ABORT,'Restore the task first.') END;
END;
CREATE TRIGGER studio_labels_update_live BEFORE UPDATE ON studio_task_labels BEGIN
 SELECT CASE WHEN (NEW.task_scope='PROJECT' AND EXISTS(SELECT 1 FROM tasks WHERE id=NEW.task_id AND trashed_at IS NOT NULL)) OR (NEW.task_scope='PERSONAL' AND EXISTS(SELECT 1 FROM personal_tasks WHERE id=NEW.task_id AND trashed_at IS NOT NULL)) THEN RAISE(ABORT,'Restore the task first.') END;
END;
-- Keep the unchanged staging jobs version from delivering stale obligations for removed work.
-- Preserve delivered/read history; suppress only work still waiting for delivery.
CREATE TRIGGER suppress_trashed_task_notifications AFTER UPDATE OF trashed_at ON tasks
 WHEN NEW.trashed_at IS NOT NULL AND OLD.trashed_at IS NULL BEGIN
 UPDATE notifications SET status='SUPPRESSED' WHERE org_id=NEW.org_id AND source_entity_type='TASK' AND source_entity_id=NEW.id AND status IN ('QUEUED','PROCESSING','FAILED');
END;
CREATE TRIGGER ignore_trashed_task_reminder BEFORE INSERT ON notifications
 WHEN NEW.source_entity_type='TASK' AND EXISTS(SELECT 1 FROM tasks WHERE id=NEW.source_entity_id AND org_id=NEW.org_id AND trashed_at IS NOT NULL) BEGIN
 SELECT RAISE(IGNORE);
END;
