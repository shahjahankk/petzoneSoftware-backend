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
  assert.match(queries[1].sql, /DATE\(COALESCE\(s\.sale_date, s\.created_at\)\) >= \?/);
  assert.deepEqual(queries[1].params, ['2026-12-03', '2026-12-03', 12]);
});

test('cash report supports sessions when financial vouchers lack the session column', async () => {
  const queries = [];
  const originalPoolExecute = database.pool.execute;
  database.pool.execute = async () => [[]];
  executeQueryImpl = async (sql) => {
    queries.push(sql);
    if (sql.includes('ORDER BY ss.actual_start_time')) {
      return [{
        id: 9,
        shift_id: 4,
        user_id: 12,
        status: 'OPEN',
        actual_start_time: '2026-12-03 08:00:00',
        actual_end_time: null,
        initial_cash: 100,
        final_cash: null,
      }];
    }
    if (sql.includes('AS bill_count')) {
      return [{
        session_id: 9,
        bill_count: 1,
        total_sales: 50,
        cash_sales: 50,
        cash_settlements: 0,
        partial_cash: 0,
        partial_credit: 0,
        discount: 0,
        cash_refunds: 0,
        card_sales: 0,
        mobile_sales: 0,
        credit_sales: 0,
      }];
    }
    if (sql.includes('AS unassigned_cash_sales')) {
      return [{
        unassigned_cash_sales: 20,
        unassigned_partial_cash: 5,
        unassigned_cash_settlements: 2,
        unassigned_cash_refunds: -3,
      }];
    }
    if (sql.includes("SHOW COLUMNS FROM financial_vouchers")) return [];
    if (sql.includes('AS cash_expenses')) return [{ session_id: 9, cash_expenses: 0 }];
    if (sql.includes('AS cash_in_movements')) {
      return [{ session_id: 9, cash_in_movements: 0, cash_out_movements: 0 }];
    }
    if (sql.includes('AS cash_supplier_payments')) {
      return [{ session_id: 9, cash_supplier_payments: 0 }];
    }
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

  try {
    await getShiftSessionsReport({
      query: { dateFrom: '2026-12-03', dateTo: '2026-12-03' },
      user: { id: 1, role: 'ADMIN' },
    }, response, (error) => {
      throw error;
    });
  } finally {
    database.pool.execute = originalPoolExecute;
  }

  assert.equal(response.statusCode, 200);
  assert.equal(response.body.totals.cash_sales, 50);
  assert.equal(response.body.totals.final_cash, null);
  assert.equal(response.body.totals.cash_difference, null);
  assert.equal(response.body.totals.unassigned_cash_sales, 20);
  assert.equal(response.body.totals.unassigned_partial_cash, 5);
  assert.equal(response.body.totals.unassigned_cash_settlements, 2);
  assert.equal(response.body.totals.unassigned_cash_refunds, -3);
  const salesSql = queries.find((sql) => sql.includes('AS bill_count'));
  assert.match(salesSql, /s\.created_at >= CONVERT_TZ\(ss\.actual_start_time/);
  assert.doesNotMatch(salesSql, /CONVERT_TZ\(s\.created_at/);
  const unassignedSql = queries.find((sql) => sql.includes('AS unassigned_cash_sales'));
  assert.match(unassignedSql, /NOT EXISTS/);
  assert.match(unassignedSql, /s\.created_at >= CONVERT_TZ\(unassigned_ss\.actual_start_time/);
  assert.match(queries.find((sql) => sql.includes('AS cash_expenses')), /fv\.user_id = ss\.user_id/);
  assert.doesNotMatch(queries.find((sql) => sql.includes('AS cash_expenses')), /fv\.shift_session_id/);
  assert.match(queries.find((sql) => sql.includes('AS cash_supplier_payments')), /COLLATE utf8mb4_general_ci/);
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
