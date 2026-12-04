const assert = require('node:assert/strict');
const test = require('node:test');
const database = require('../config/database');
const FinancialVoucher = require('../models/FinancialVoucher');

test('voucher creation works with and without the optional shift session column', async () => {
  const originalExecute = database.pool.execute;
  const voucherData = {
    voucherNo: 'EXP-TEST-1',
    type: 'EXPENSE',
    category: 'Food',
    expenseCategory: 'OTHER',
    paymentMethod: 'CASH',
    amount: 2000,
    description: '',
    reference: '',
    scopeType: 'BRANCH',
    scopeId: '3',
    userId: 7,
    userName: 'Cashier',
    userRole: 'CASHIER',
    status: 'APPROVED',
    approvedBy: 7,
    approvalNotes: 'Auto-approved on create',
    priority: 'MEDIUM',
    shiftSessionId: 41,
  };

  try {
    for (const hasShiftSessionColumn of [false, true]) {
      const queries = [];
      database.pool.execute = async (sql, params) => {
        queries.push({ sql, params });
        if (sql.startsWith('SHOW COLUMNS')) {
          return [hasShiftSessionColumn ? [{ Field: 'shift_session_id' }] : []];
        }
        if (sql.startsWith('INSERT INTO financial_vouchers')) return [{ insertId: 9 }];
        if (sql === 'SELECT * FROM financial_vouchers WHERE id = ? AND deleted_at IS NULL') {
          return [[{ id: 9, voucher_no: voucherData.voucherNo }]];
        }
        throw new Error(`Unexpected query: ${sql}`);
      };

      const voucher = await FinancialVoucher.create(voucherData);
      const insert = queries.find(({ sql }) => sql.startsWith('INSERT INTO financial_vouchers'));

      assert.equal(voucher.id, 9);
      assert.equal(insert.sql.includes('shift_session_id'), hasShiftSessionColumn);
      assert.equal(insert.params.includes(41), hasShiftSessionColumn);
    }
  } finally {
    database.pool.execute = originalExecute;
  }
});

test('voucher lookups exclude rows already moved to trash', async () => {
  const originalExecute = database.pool.execute;
  const queries = [];

  try {
    database.pool.execute = async (sql) => {
      queries.push(sql);
      if (sql.includes('COUNT(*)')) return [[{ total: 0 }]];
      return [[]];
    };

    await FinancialVoucher.findById(188);
    await FinancialVoucher.find();

    assert.match(queries[0], /WHERE id = \? AND deleted_at IS NULL/);
    assert.match(queries[1], /WHERE deleted_at IS NULL/);
  } finally {
    database.pool.execute = originalExecute;
  }
});
