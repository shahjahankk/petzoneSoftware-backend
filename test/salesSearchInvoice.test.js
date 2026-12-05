const assert = require('node:assert/strict');
const test = require('node:test');
const database = require('../config/database');

const { searchSales } = require('../controllers/sales/salesSearchController');

test('invoice search matches cashier sales scoped by branch name or numeric ID', async () => {
  const originalExecute = database.pool.execute;
  const queries = [];

  database.pool.execute = async (sql, params = []) => {
    queries.push({ sql, params });
    if (sql === 'SELECT 1') return [[{ 1: 1 }]];
    if (sql === 'SELECT id, name FROM branches WHERE id = ?') {
      return [[{ id: 7, name: 'Branch Seven' }]];
    }
    if (sql === "SHOW TABLES LIKE 'sales'") return [[{ 'Tables_in_test (sales)': 'sales' }]];
    if (sql.includes('FROM sales s') && sql.includes('ORDER BY CASE')) return [[]];
    throw new Error(`Unexpected query: ${sql}`);
  };

  const response = {
    statusCode: 200,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };

  try {
    await searchSales({
      query: { invoiceNumber: 'INV-123' },
      user: { id: 12, role: 'CASHIER', branchId: 7 },
    }, response);
  } finally {
    database.pool.execute = originalExecute;
  }

  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.body.data, []);
  const searchQuery = queries.find(({ sql }) => sql.includes('FROM sales s') && sql.includes('ORDER BY CASE'));
  assert.match(searchQuery.sql, /CAST\(s\.scope_id AS UNSIGNED\) = \?/);
  assert.match(searchQuery.sql, /s\.invoice_no = \? OR s\.id = \?/);
  assert.deepEqual(searchQuery.params.slice(-2), ['INV-123', 'INV-123']);
});
