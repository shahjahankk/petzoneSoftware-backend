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
    cashExpenses: 8240,
  });

  assert.equal(expected, 464520);
});

test('cash refund SQL limits returns to cash tenders and treats refunds as outflow', () => {
  const sql = cashRefundAmountSql('s');

  assert.match(sql, /payment_method[\s\S]*'CASH', 'CASH_REFUND', 'REFUND'/);
  assert.match(sql, /THEN -ABS/);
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
