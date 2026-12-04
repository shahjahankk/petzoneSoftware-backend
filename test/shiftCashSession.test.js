const assert = require('node:assert/strict');
const test = require('node:test');
const database = require('../config/database');

let executeQueryImpl = async () => [];
database.executeQuery = (...args) => executeQueryImpl(...args);

const { getShiftSessionsReport } = require('../controllers/shiftController');
const { requireShiftAccessForSales } = require('../middleware/shiftAccess');

test('cash report includes OLTP sales when there are no shift sessions', async () => {
  const queries = [];
  executeQueryImpl = async (sql, params) => {
    queries.push({ sql, params });
    if (sql.includes('AS sales_count')) {
      return [{
        cash_sales: '1200',
        cash_settlements: '300',
        partial_cash: '100',
        cash_refunds: '-50',
        total_sales: '2000',
        sales_count: 4,
      }];
    }
    if (sql.includes('FROM shift_sessions ss')) return [];
    throw new Error('Unexpected query');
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

  await getShiftSessionsReport({
    query: { dateFrom: '2026-12-03', dateTo: '2026-12-03' },
    user: { id: 12, role: 'CASHIER' },
  }, response, (error) => {
    throw error;
  });

  assert.equal(response.body.totals.sessions, 0);
  assert.equal(response.body.totals.cash_sales, 1200);
  assert.equal(response.body.totals.cash_settlements, 300);
  assert.equal(response.body.totals.partial_cash, 100);
  assert.equal(response.body.totals.cash_refunds, -50);
  assert.equal(response.body.totals.initial_cash, null);
  assert.equal(response.body.totals.expected_cash, null);
  assert.match(queries[1].sql, /COALESCE\(s\.sale_date, DATE\(s\.created_at\)\) >= \?/);
  assert.deepEqual(queries[1].params, ['2026-12-03', '2026-12-03', 12]);
});

test('cashier sales require an active shift session', async () => {
  executeQueryImpl = async () => [];
  let nextCalled = false;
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

  await requireShiftAccessForSales({
    user: { id: 12, role: 'CASHIER' },
    body: {},
  }, response, () => {
    nextCalled = true;
  });

  assert.equal(response.statusCode, 403);
  assert.equal(response.body.message, 'Open a shift before recording a sale.');
  assert.equal(nextCalled, false);

  executeQueryImpl = async () => [{ shift_id: 8 }];
  const activeResponse = { status: () => activeResponse, json: () => activeResponse };
  const request = { user: { id: 12, role: 'CASHIER' }, body: {} };
  let activeNextCalled = false;

  await requireShiftAccessForSales(request, activeResponse, () => {
    activeNextCalled = true;
  });

  assert.equal(request.body.shiftId, 8);
  assert.equal(activeNextCalled, true);
});
