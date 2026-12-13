require('dotenv').config({ path: require('path').join(__dirname, '../.env') });
const { pool } = require('../config/database');
const { removeSaleFromLedgers } = require('../services/saleLedgerSyncService');

(async () => {
  // Soft-deleted sales that still carry ledger postings
  // (customer_ledger_entries / invoice_snapshots / GL entries).
  // These are leftovers from the settlement-delete bug, where deleting a
  // settlement only soft-deleted the sales row but kept its ledger postings.
  const [orphans] = await pool.execute(`
    SELECT s.id, s.scope_type, s.scope_id
    FROM sales s
    WHERE s.deleted_at IS NOT NULL
      AND (
        EXISTS (SELECT 1 FROM customer_ledger_entries e WHERE e.ref_id = s.id)
        OR EXISTS (SELECT 1 FROM invoice_snapshots i WHERE i.sale_id = s.id)
        OR EXISTS (SELECT 1 FROM ledger_entries l WHERE l.reference_id = s.id)
      )
    ORDER BY s.id
  `);
  console.log('Soft-deleted sales with leftover postings:', orphans.length);
  if (!orphans.length) {
    await pool.end();
    return;
  }
  const connection = await pool.getConnection();
  try {
    for (const row of orphans) {
      // removeSaleFromLedgers fetches the sale row by id when not passed.
      await removeSaleFromLedgers(connection, row.id);
      console.log(`Removed postings for sale ${row.id} (${row.scope_type}:${row.scope_id})`);
    }
  } finally {
    connection.release();
  }
  await pool.end();
  console.log('Done.');
})().catch(async (e) => {
  console.error(e);
  try { await pool.end(); } catch (_) {}
  process.exit(1);
});
