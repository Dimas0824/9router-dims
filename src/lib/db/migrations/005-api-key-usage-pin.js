function hasColumn(db, table, column) {
  return db.all(`PRAGMA table_info(${table})`).some((row) => row.name === column);
}

export default {
  version: 5,
  name: "api-key-usage-pin",
  up(db) {
    if (!hasColumn(db, "apiKeys", "usagePinHash")) {
      db.exec("ALTER TABLE apiKeys ADD COLUMN usagePinHash TEXT");
    }
    if (!hasColumn(db, "apiKeys", "usagePinUpdatedAt")) {
      db.exec("ALTER TABLE apiKeys ADD COLUMN usagePinUpdatedAt TEXT");
    }
    db.exec("CREATE INDEX IF NOT EXISTS idx_ak_name_nocase ON apiKeys(name COLLATE NOCASE)");
  },
};
