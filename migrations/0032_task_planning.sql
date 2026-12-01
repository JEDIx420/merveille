-- Additive manager-controlled task planning. Existing tasks remain ordinary work.
ALTER TABLE tasks ADD COLUMN planned_start_date TEXT;
ALTER TABLE tasks ADD COLUMN is_milestone INTEGER NOT NULL DEFAULT 0 CHECK(is_milestone IN (0,1));
CREATE TABLE task_dependencies (
 id TEXT PRIMARY KEY,
 org_id TEXT NOT NULL REFERENCES organizations(id),
 project_id TEXT NOT NULL REFERENCES projects(id),
 task_id TEXT NOT NULL REFERENCES tasks(id),
 depends_on_task_id TEXT NOT NULL REFERENCES tasks(id),
 created_by_user_id TEXT NOT NULL REFERENCES users(id),
 created_at INTEGER NOT NULL,
 UNIQUE(task_id,depends_on_task_id),
 CHECK(task_id<>depends_on_task_id)
);
CREATE INDEX task_dependencies_project ON task_dependencies(org_id,project_id,task_id);
CREATE INDEX task_dependencies_predecessor ON task_dependencies(org_id,project_id,depends_on_task_id);
CREATE TRIGGER task_dependencies_integrity BEFORE INSERT ON task_dependencies BEGIN
 SELECT CASE WHEN NOT EXISTS(
  SELECT 1 FROM tasks t JOIN tasks p ON p.id=NEW.depends_on_task_id
  WHERE t.id=NEW.task_id AND t.org_id=NEW.org_id AND p.org_id=NEW.org_id
   AND t.project_id=NEW.project_id AND p.project_id=NEW.project_id
   AND t.trashed_at IS NULL AND p.trashed_at IS NULL
 ) THEN RAISE(ABORT,'Dependency tasks must be current work in the same project') END;
 SELECT CASE WHEN EXISTS(
  WITH RECURSIVE wait_edges(task_id,predecessor_id) AS (
   SELECT task_id,depends_on_task_id FROM task_dependencies WHERE org_id=NEW.org_id AND project_id=NEW.project_id
   UNION SELECT parent_task_id,id FROM tasks WHERE org_id=NEW.org_id AND project_id=NEW.project_id AND parent_task_id IS NOT NULL AND trashed_at IS NULL
  ), chain(id) AS (
   SELECT predecessor_id FROM wait_edges WHERE task_id=NEW.depends_on_task_id
   UNION SELECT e.predecessor_id FROM wait_edges e JOIN chain c ON e.task_id=c.id
  ) SELECT 1 FROM chain WHERE id=NEW.task_id
 ) THEN RAISE(ABORT,'Dependency would create a cycle') END;
 SELECT CASE WHEN EXISTS(
  WITH RECURSIVE ancestors(id) AS (
   SELECT parent_task_id FROM tasks WHERE id=NEW.task_id AND org_id=NEW.org_id
   UNION SELECT t.parent_task_id FROM tasks t JOIN ancestors a ON t.id=a.id WHERE t.org_id=NEW.org_id
  ) SELECT 1 FROM ancestors WHERE id=NEW.depends_on_task_id
 ) OR EXISTS(
  WITH RECURSIVE ancestors(id) AS (
   SELECT parent_task_id FROM tasks WHERE id=NEW.depends_on_task_id AND org_id=NEW.org_id
   UNION SELECT t.parent_task_id FROM tasks t JOIN ancestors a ON t.id=a.id WHERE t.org_id=NEW.org_id
  ) SELECT 1 FROM ancestors WHERE id=NEW.task_id
 ) THEN RAISE(ABORT,'Parent and child work already has a completion order') END;
 SELECT CASE WHEN (SELECT COUNT(*) FROM task_dependencies WHERE task_id=NEW.task_id AND org_id=NEW.org_id AND project_id=NEW.project_id)>=10
  OR (SELECT COUNT(*) FROM task_dependencies WHERE org_id=NEW.org_id AND project_id=NEW.project_id)>=200
  THEN RAISE(ABORT,'Planning dependency limit reached') END;
END;
-- Edges are immutable; authorized updates remove then create a new audited link.
CREATE TRIGGER task_dependencies_no_update BEFORE UPDATE ON task_dependencies BEGIN
 SELECT RAISE(ABORT,'Dependency links are immutable');
END;
-- Enforce finish-to-start even when an older application build shares this database.
CREATE TRIGGER tasks_require_completed_dependencies BEFORE UPDATE OF status ON tasks
WHEN NEW.status IN ('IN_PROGRESS','COMPLETED') AND NEW.status<>OLD.status BEGIN
 SELECT CASE WHEN EXISTS(
  SELECT 1 FROM task_dependencies d JOIN tasks p ON p.id=d.depends_on_task_id AND p.org_id=d.org_id AND p.project_id=d.project_id
  WHERE d.task_id=NEW.id AND d.org_id=NEW.org_id AND d.project_id=NEW.project_id
   AND (p.status<>'COMPLETED' OR p.trashed_at IS NOT NULL)
 ) THEN RAISE(ABORT,'Finish prerequisite tasks before starting or completing this task') END;
END;
