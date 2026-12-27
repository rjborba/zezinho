import assert from "node:assert/strict";

export function inventoryDatabase(itemRows, entryRows = [], onSelect = () => {}) {
  const stockRows = itemRows.flatMap(item =>
    (item.stock_entries ?? []).map(entry => ({ ...entry, item_id: item.id })),
  );
  const historyRows = itemRows.flatMap(item =>
    (item.medication_schedule_history ?? []).map(version => ({ ...version, item_id: item.id })),
  );
  const checkpointRows = itemRows.flatMap(item =>
    (item.medication_projection_checkpoints ?? []).map(checkpoint => ({ ...checkpoint, item_id: item.id })),
  );
  const recentRows = entryRows.map(({ items: item, ...entry }) => ({ ...entry, item }));

  return {
    async transaction(read, options) {
      assert.deepEqual(options, { isolationLevel: "repeatable read", accessMode: "read only" });
      let query = 0;
      return read({
        select(fields) {
          const result = [itemRows, stockRows, historyRows, checkpointRows, recentRows][query++];
          assert.ok(result, "unexpected inventory query");
          return {
            from(table) { onSelect(table, fields); return this; },
            leftJoin() { return this; },
            orderBy() { return this; },
            limit(count) { assert.equal(count, 20); return this; },
            then(resolve, reject) { return Promise.resolve(result).then(resolve, reject); },
          };
        },
      });
    },
  };
}
