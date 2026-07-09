const COLUMNS = [
  ["updatedAt", "TEXT"],
  ["quotaLimitTokens", "INTEGER"],
  ["quotaPeriod", "TEXT DEFAULT 'none'"],
  ["quotaUsedTokens", "INTEGER DEFAULT 0"],
  ["quotaPeriodStartedAt", "TEXT"],
  ["quotaPeriodEndsAt", "TEXT"],
  ["expiresAt", "TEXT"],
];

function hasColumn(db, table, column) {
  return db.all(`PRAGMA table_info(${table})`).some((row) => row.name === column);
}

export default {
  version: 3,
  name: "api-key-quotas",
  up(db) {
    for (const [name, type] of COLUMNS) {
      if (!hasColumn(db, "apiKeys", name)) {
        db.exec(`ALTER TABLE apiKeys ADD COLUMN ${name} ${type}`);
      }
    }

    db.exec(`UPDATE apiKeys SET quotaPeriod = 'none' WHERE quotaPeriod IS NULL OR quotaPeriod = ''`);
    db.exec(`UPDATE apiKeys SET quotaUsedTokens = 0 WHERE quotaUsedTokens IS NULL`);

    const indexes = [
      "CREATE INDEX IF NOT EXISTS idx_ak_active ON apiKeys(isActive)",
      "CREATE INDEX IF NOT EXISTS idx_ak_expiry ON apiKeys(expiresAt)",
      "CREATE INDEX IF NOT EXISTS idx_ak_quota_window ON apiKeys(quotaPeriodEndsAt)",
    ];

    for (const sql of indexes) db.exec(sql);
  },
};
