require('dotenv').config();
const { executeQuery, pool } = require('../config/database');

async function main() {
  const columns = await executeQuery(
    `SELECT COUNT(*) AS count
     FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = 'financial_vouchers'
       AND COLUMN_NAME = 'shift_session_id'`
  );

  if (Number(columns[0]?.count || 0) === 0) {
    await executeQuery(
      'ALTER TABLE financial_vouchers ADD COLUMN shift_session_id INT NULL'
    );
    console.log('Added financial_vouchers.shift_session_id');
  } else {
    console.log('financial_vouchers.shift_session_id already exists');
  }

  const indexes = await executeQuery(
    `SELECT COUNT(*) AS count
     FROM information_schema.STATISTICS
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = 'financial_vouchers'
       AND INDEX_NAME = 'idx_financial_vouchers_shift_session'`
  );
  if (Number(indexes[0]?.count || 0) === 0) {
    await executeQuery(
      'CREATE INDEX idx_financial_vouchers_shift_session ON financial_vouchers (shift_session_id)'
    );
    console.log('Added idx_financial_vouchers_shift_session');
  } else {
    console.log('idx_financial_vouchers_shift_session already exists');
  }
}

main()
  .then(async () => {
    await pool.end();
    process.exit(0);
  })
  .catch(async (error) => {
    console.error(error);
    try { await pool.end(); } catch (_) {}
    process.exit(1);
  });
