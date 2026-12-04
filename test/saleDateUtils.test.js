const assert = require('node:assert/strict');
const test = require('node:test');
const { saleBusinessDateExpression } = require('../utils/saleDateUtils');

test('sales business date compares DATETIME fields at calendar-day precision', () => {
  assert.equal(
    saleBusinessDateExpression(),
    'DATE(COALESCE(s.sale_date, s.created_at))'
  );
});
