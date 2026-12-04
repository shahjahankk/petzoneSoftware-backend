const assert = require('node:assert/strict');
const test = require('node:test');
const database = require('../config/database');

const { resolveVoucherShiftSession } = require('../controllers/financialVoucherController');

test('cash voucher links only to a unique active session in its scope', async () => {
  const originalExecute = database.pool.execute;
  const queries = [];

  try {
    database.pool.execute = async (sql, params) => {
      queries.push({ sql, params });
      if (queries.length === 1) return [[]];
      if (queries.length === 2) return [[{ id: 41 }]];
      if (queries.length === 3) return [[{ id: 42 }]];
      return [[{ id: 42 }, { id: 43 }]];
    };

    const cashierWithoutShift = await resolveVoucherShiftSession({
      user: { id: 7, role: 'CASHIER' },
      scopeType: 'BRANCH',
      scopeId: '3',
    });
    const cashierWithActiveShift = await resolveVoucherShiftSession({
      user: { id: 7, role: 'CASHIER' },
      scopeType: 'BRANCH',
      scopeId: '3',
    });
    const adminWithOneShift = await resolveVoucherShiftSession({
      user: { id: 1, role: 'ADMIN' },
      scopeType: 'BRANCH',
      scopeId: '3',
    });
    const adminWithMultipleShifts = await resolveVoucherShiftSession({
      user: { id: 1, role: 'ADMIN' },
      scopeType: 'BRANCH',
      scopeId: '3',
    });

    assert.deepEqual(cashierWithoutShift, { shiftSessionId: null });
    assert.deepEqual(cashierWithActiveShift, { shiftSessionId: 41 });
    assert.deepEqual(adminWithOneShift, { shiftSessionId: 42 });
    assert.deepEqual(adminWithMultipleShifts, { shiftSessionId: null });
    assert.match(queries[0].sql, /ss\.user_id = \?/);
    assert.deepEqual(queries[0].params, [7, 'BRANCH', '3', '3', '3']);
    assert.deepEqual(queries[1].params, [7, 'BRANCH', '3', '3', '3']);
    assert.deepEqual(queries[2].params, ['BRANCH', '3', '3', '3']);
  } finally {
    database.pool.execute = originalExecute;
  }
});
