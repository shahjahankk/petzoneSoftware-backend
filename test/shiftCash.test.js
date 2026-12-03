const assert = require('node:assert/strict');
const test = require('node:test');
const { calculateExpectedCash, cashRefundAmountSql } = require('../utils/shiftCash');
const {
  SOURCE_TIMEZONE,
  REPORT_TIMEZONE,
  dateTimeColumnInTz,
  currentDateTimeInTz,
} = require('../utils/reportDate');

test('expected cash includes every signed cash adjustment', () => {
  const expected = calculateExpectedCash({
    initialCash: 281860,
    cashSales: 159900,
    cashSettlements: 30000,
    cashRefunds: -2000,
    cashInMovements: 4000,
    cashOutMovements: 1000,
    cashSupplierPayments: 500,
    cashExpenses: 8240,
  });

  assert.equal(expected, 464020);
});

test('cash paid to suppliers reduces expected drawer cash', () => {
  const expected = calculateExpectedCash({
    initialCash: 10000,
    cashSupplierPayments: 2500,
  });

  assert.equal(expected, 7500);
});

test('partial cash payment increases expected drawer cash separately from cash sales', () => {
  const expected = calculateExpectedCash({
    initialCash: 18200,
    cashSales: 62250,
    partialCash: 3000,
  });

  assert.equal(expected, 83450);
});

test('cash refund SQL limits returns to cash tenders and treats refunds as outflow', () => {
  const sql = cashRefundAmountSql('s');

  assert.match(sql, /payment_method[\s\S]*'CASH', 'CASH_REFUND', 'REFUND'/);
  assert.match(sql, /THEN -ABS/);
  assert.match(sql, /NOT EXISTS[\s\S]*sales_returns[\s\S]*'CANCELLED', 'REJECTED'/);
});

test('report time expressions convert source timestamps to the configured business timezone', () => {
  assert.equal(
    dateTimeColumnInTz('s.created_at'),
    `CONVERT_TZ(s.created_at, '${SOURCE_TIMEZONE}', '${REPORT_TIMEZONE}')`
  );
  assert.equal(
    currentDateTimeInTz(),
    `CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '${REPORT_TIMEZONE}')`
  );
});
