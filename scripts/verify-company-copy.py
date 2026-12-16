"""Offline check of private Wrangler SQL re-exports and an rclone destination inventory."""
import hashlib
import json
import sqlite3
import sys
from pathlib import Path


def authorize(action, arg, sub, *_):
    if action in (sqlite3.SQLITE_ATTACH, sqlite3.SQLITE_DETACH,
                  sqlite3.SQLITE_CREATE_VTABLE, sqlite3.SQLITE_DROP_VTABLE):
        return sqlite3.SQLITE_DENY
    if action == sqlite3.SQLITE_FUNCTION and (sub or "").lower() in (
            "load_extension", "writefile", "readfile"):
        return sqlite3.SQLITE_DENY
    if action == sqlite3.SQLITE_PRAGMA and arg.lower() not in (
            "defer_foreign_keys", "foreign_keys", "integrity_check", "foreign_key_check"):
        return sqlite3.SQLITE_DENY
    return sqlite3.SQLITE_OK


def snapshot(path, inventory):
    # Only use dumps from the trusted operator. Disallow attaching local files.
    db = sqlite3.connect(":memory:")
    try:
        db.execute("PRAGMA trusted_schema=OFF")
        db.set_authorizer(authorize)
        db.executescript(path.read_text(encoding="utf8"))
        if db.execute("PRAGMA integrity_check").fetchone() != ("ok",) or \
                db.execute("PRAGMA foreign_key_check").fetchone():
            raise ValueError("A snapshot failed database integrity checks.")
        schema = list(db.execute("""SELECT type,name,sql FROM sqlite_schema
            WHERE name NOT GLOB 'sqlite_*' AND name NOT GLOB '_cf_*'
            ORDER BY type,name"""))
        tables = {name for kind, name, _ in schema if kind == "table"}
        if not {"users", "identities", "projects", "audit_events", "files",
                "invitations", "bootstrap_state", "organization_memberships"} <= tables:
            raise ValueError("Expected a complete Merveille database.")
        if not db.execute("SELECT 1 FROM bootstrap_state WHERE id=1").fetchone():
            raise ValueError("Missing bootstrap history. Hold for an operator review.")
        if db.execute("SELECT 1 FROM upload_sessions WHERE status='ACTIVE' LIMIT 1").fetchone():
            raise ValueError("Resolve active uploads at the source before taking a snapshot.")
        digest = hashlib.sha256(repr(schema).encode())
        count = 0
        for name in sorted(tables):
            table = '"' + name.replace('"', '""') + '"'
            hashes = [hashlib.sha256(repr(row).encode()).digest()
                      for row in db.execute("SELECT * FROM " + table)]
            digest.update(repr((name, len(hashes))).encode())
            for value in sorted(hashes):
                digest.update(value)
            count += len(hashes)
        files = 0
        for key, size in db.execute("SELECT storage_key,size_bytes FROM files WHERE status='READY'"):
            if inventory.get(key) != size:
                raise ValueError("A committed file is missing or the wrong length.")
            files += 1
        return (len(tables), count, files, digest.hexdigest())
    finally:
        db.close()


def verify(folder):
    files = [folder / name for name in ("source.sql", "destination.sql", "files.json")]
    if any(p.is_symlink() or not p.is_file() for p in files) or files[0].samefile(files[1]):
        raise ValueError("Use two independent SQL exports and the destination R2 inventory.")
    items = json.loads(files[2].read_text(encoding="utf8"))
    inventory = {obj["Path"]: obj["Size"] for obj in items}
    if len(items) != len(inventory):
        raise ValueError("Duplicate file keys in the inventory.")
    original = snapshot(files[0], inventory)
    if original != snapshot(files[1], inventory):
        raise ValueError("The schema or rows differ. Stop before running migrations or enabling access.")
    return original[:3]


if __name__ == "__main__":
    try:
        numbers = verify(Path(__file__).resolve().parents[1] / ".private/company/transfer")
        print("Matching source and destination. %d tables, %d rows, %d committed file sizes." % numbers)
        print("Also run rclone check --download on both buckets to verify file contents.")
    except (OSError, sqlite3.Error, ValueError, KeyError, TypeError) as error:
        print(str(error) if type(error) is ValueError else
              "Could not verify both private SQL exports and files.json. Check the operator inputs privately.",
              file=sys.stderr)
        sys.exit(1)
