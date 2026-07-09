function hasColumn(db, table, column) {
  return db.all(`PRAGMA table_info(${table})`).some((row) => row.name === column);
}

export default {
  version: 4,
  name: "api-key-model-access",
  up(db) {
    if (!hasColumn(db, "apiKeys", "allowedModels")) {
      db.exec("ALTER TABLE apiKeys ADD COLUMN allowedModels TEXT");
    }
  },
};
