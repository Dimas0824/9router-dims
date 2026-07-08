export default {
  version: 2,
  name: "usage-analytics-indexes",
  up(db) {
    const indexes = [
      "CREATE INDEX IF NOT EXISTS idx_uh_status ON usageHistory(status)",
      "CREATE INDEX IF NOT EXISTS idx_uh_endpoint ON usageHistory(endpoint)",
      "CREATE INDEX IF NOT EXISTS idx_uh_api_key ON usageHistory(apiKey)",
      "CREATE INDEX IF NOT EXISTS idx_uh_ts_provider ON usageHistory(timestamp DESC, provider)",
      "CREATE INDEX IF NOT EXISTS idx_uh_ts_model ON usageHistory(timestamp DESC, model)",
      "CREATE INDEX IF NOT EXISTS idx_uh_ts_conn ON usageHistory(timestamp DESC, connectionId)",
      "CREATE INDEX IF NOT EXISTS idx_uh_ts_status ON usageHistory(timestamp DESC, status)",
      "CREATE INDEX IF NOT EXISTS idx_rd_status ON requestDetails(status)",
      "CREATE INDEX IF NOT EXISTS idx_rd_ts_provider ON requestDetails(timestamp DESC, provider)",
      "CREATE INDEX IF NOT EXISTS idx_rd_ts_model ON requestDetails(timestamp DESC, model)",
      "CREATE INDEX IF NOT EXISTS idx_rd_ts_conn ON requestDetails(timestamp DESC, connectionId)",
      "CREATE INDEX IF NOT EXISTS idx_rd_ts_status ON requestDetails(timestamp DESC, status)",
    ];

    for (const sql of indexes) db.exec(sql);
  },
};
