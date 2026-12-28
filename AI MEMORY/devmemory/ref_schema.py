"""Add provenance to local Git links without reclassifying historical hints."""
def ensure_ref_schema(c):
    if c.execute("SELECT 1 FROM app_kv WHERE key='git_ref_checks_v8'").fetchone():return
    # Multiple GUI/CLI workers may open the same older index concurrently.
    with c:
        c.execute("INSERT OR IGNORE INTO app_kv VALUES('git_refs_v3','true')")
        columns={r[1] for r in c.execute("PRAGMA table_info(refs)")}
        for name,definition in (("evidence_kind","TEXT NOT NULL DEFAULT 'legacy_reference'"),("reference_kind","TEXT NOT NULL DEFAULT 'legacy'"),("checked_at","REAL")):
            if name not in columns:c.execute("ALTER TABLE refs ADD COLUMN "+name+" "+definition)
        # No historical times can be inferred from an old refs row. On its
        # *next* revalidation archive only the prior explicitly checked value.
        c.execute("""CREATE TABLE IF NOT EXISTS ref_checks_v8(
            record_id INTEGER NOT NULL,sha TEXT NOT NULL,file TEXT NOT NULL,at REAL,
            evidence_kind TEXT NOT NULL,reference_kind TEXT NOT NULL,checked_at REAL NOT NULL,
            PRIMARY KEY(record_id,sha,file,checked_at),
            FOREIGN KEY(record_id,sha,file) REFERENCES refs(record_id,sha,file) ON DELETE CASCADE)""")
        c.execute("CREATE INDEX IF NOT EXISTS ref_checks_v8_record_time ON ref_checks_v8(record_id,checked_at)")
        c.execute("""CREATE VIEW IF NOT EXISTS ref_observations_v8 AS
            SELECT record_id,sha,file,at,evidence_kind,reference_kind,checked_at FROM refs
            UNION ALL SELECT record_id,sha,file,at,evidence_kind,reference_kind,checked_at FROM ref_checks_v8""")
        c.execute("INSERT OR IGNORE INTO app_kv VALUES('git_ref_checks_v8','true')")


def save_ref_checks(c, observations):
    """Called within the caller's transaction, after repository verification."""
    c.executemany("""INSERT OR IGNORE INTO ref_checks_v8
        SELECT record_id,sha,file,at,evidence_kind,reference_kind,checked_at FROM refs
        WHERE record_id=? AND sha=? AND file=? AND checked_at>0
        AND evidence_kind IN ('git_change','commit_reference_only')
        AND reference_kind IN ('explicit','mentioned')""", (row[:3] for row in observations))
    # UPDATE (not REPLACE) preserves the FK-owned observation history.
    c.executemany("""INSERT INTO refs(record_id,sha,file,at,evidence_kind,reference_kind,checked_at)
        VALUES(?,?,?,?,?,?,?) ON CONFLICT(record_id,sha,file) DO UPDATE SET
        at=excluded.at,evidence_kind=excluded.evidence_kind,
        reference_kind=excluded.reference_kind,checked_at=excluded.checked_at""", observations)
