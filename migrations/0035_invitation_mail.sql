-- Only new or deliberately reissued invitations can enqueue an email.
-- No existing accounts, grants, links or Access settings change.
CREATE TABLE invitation_mail (
  invitation_id TEXT PRIMARY KEY REFERENCES invitations(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL,
  envelope TEXT,
  status TEXT NOT NULL CHECK(status IN ('QUEUED','SENDING','SENT','FAILED','UNKNOWN')),
  attempts INTEGER NOT NULL DEFAULT 0,
  next_attempt_at INTEGER NOT NULL,
  CHECK ((status IN ('QUEUED','SENDING')) = (envelope IS NOT NULL))
);
CREATE INDEX invitation_mail_due ON invitation_mail(status, next_attempt_at);
CREATE INDEX invitation_mail_expiry ON invitation_mail(expires_at);
CREATE TRIGGER invitation_mail_cancel AFTER UPDATE OF token, status, email, expires_at ON invitations
WHEN NEW.status <> 'PENDING' OR OLD.token <> NEW.token OR OLD.email <> NEW.email OR OLD.expires_at <> NEW.expires_at
BEGIN
  DELETE FROM invitation_mail WHERE invitation_id=NEW.id;
END;
