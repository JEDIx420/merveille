-- Keep signed-in lookups scoped to the current user as the workspace grows.
CREATE INDEX IF NOT EXISTS workspace_active_org
  ON organization_memberships(user_id) WHERE is_active=1;
CREATE INDEX IF NOT EXISTS workspace_active_roles
  ON role_assignments(user_id, org_id, scope) WHERE revoked_at IS NULL;
CREATE INDEX IF NOT EXISTS workspace_active_projects
  ON project_memberships(user_id, org_id) WHERE is_active=1;

-- The first page can stop at the 100 newest portal events without sorting.
CREATE INDEX IF NOT EXISTS workspace_inbox
  ON notifications(user_id, org_id, created_at DESC, id DESC)
  WHERE channel='PORTAL' AND status!='SUPPRESSED';
