-- Operator-only destination relink after copying a database to a new Access team.
-- The operator command verifies a fresh signed assertion for the new issuer first.
CREATE TABLE company_identity_transfers (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  old_issuer TEXT NOT NULL,
  old_subject TEXT NOT NULL,
  new_issuer TEXT NOT NULL,
  new_subject TEXT NOT NULL,
  email TEXT NOT NULL,
  reason TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  CHECK (old_issuer <> new_issuer AND length(trim(new_subject)) > 0 AND length(trim(reason)) > 0)
);
CREATE TRIGGER transfer_verified_company_identity AFTER INSERT ON company_identity_transfers BEGIN
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1 FROM identities i JOIN users u ON u.id=i.user_id
    JOIN organization_memberships m ON m.user_id=u.id
    JOIN organizations o ON o.id=m.org_id
    WHERE i.provider='cloudflare_access' AND i.user_id=NEW.user_id
      AND i.issuer=NEW.old_issuer AND i.subject=NEW.old_subject
      AND lower(i.email)=NEW.email AND lower(u.email)=NEW.email
      AND u.status='ACTIVE' AND m.is_active=1 AND o.status='ACTIVE'
      AND (SELECT count(*) FROM identities WHERE user_id=u.id AND provider='cloudflare_access')=1
  ) THEN RAISE(ABORT,'Company binding changed or account unavailable') END;
  UPDATE identities SET issuer=NEW.new_issuer, subject=NEW.new_subject
    WHERE user_id=NEW.user_id AND provider='cloudflare_access'
      AND issuer=NEW.old_issuer AND subject=NEW.old_subject;
  INSERT INTO identity_recovery_events(id,user_id,reason,created_at)
    VALUES(NEW.id,NEW.user_id,NEW.reason,NEW.created_at);
  INSERT INTO audit_events(id,org_id,actor_id,entity_type,entity_id,action,reason,created_at)
    SELECT NEW.id,m.org_id,'INFRASTRUCTURE_OPERATOR','USER',NEW.user_id,'IDENTITY_TRANSFERRED',NEW.reason,NEW.created_at
    FROM organization_memberships m JOIN organizations o ON o.id=m.org_id
    WHERE m.user_id=NEW.user_id AND m.is_active=1 AND o.status='ACTIVE' LIMIT 1;
END;
