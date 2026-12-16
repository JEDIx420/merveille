"""Run with python3 tests/verify-company-copy.py. Uses temporary fictional data only."""
import json
import runpy
import sqlite3
import tempfile
from pathlib import Path

root = Path(__file__).resolve().parents[1]
verify = runpy.run_path(str(root / "scripts/verify-company-copy.py"))["verify"]
with tempfile.TemporaryDirectory() as tmp:
    folder = Path(tmp)
    db = sqlite3.connect(":memory:")
    for file in sorted((root / "migrations").glob("*.sql")):
        db.executescript(file.read_text())
    db.execute("INSERT INTO bootstrap_state VALUES(1, 'fixture', 1)")
    db.execute("INSERT INTO users(id,email,display_name,status,created_at) VALUES ('sample','test@example.invalid','Test','ACTIVE',1)")
    db.execute("""INSERT INTO files(id,org_id,uploaded_by_user_id,file_class,file_name,mime_type,
               size_bytes,storage_key,status,created_at) VALUES ('sample','org_merveille_main','sample',
               'PDF','Example.pdf','application/pdf',8,'key','READY',1)""")
    sql = "\n".join(db.iterdump())
    db.close()
    (folder / "source.sql").write_text(sql)
    (folder / "destination.sql").write_text(sql)
    (folder / "files.json").write_text(json.dumps([{"Path": "key", "Size": 8}]))
    assert verify(folder)[2] == 1
    for statement, items in [(sql.replace("Example.pdf", "Changed.pdf"), [{"Path": "key", "Size": 8}]),
                             (sql, []), (sql, [{"Path": "key", "Size": 9}]),
                             ("ATTACH ':memory:' AS other; " + sql, [])]:
        (folder / "destination.sql").write_text(statement)
        (folder / "files.json").write_text(json.dumps(items))
        try:
            verify(folder)
        except (ValueError, sqlite3.Error):
            continue
        raise AssertionError("Unexpectedly accepted a broken transfer")
print("Fictional database copy and four rejection cases passed.")
