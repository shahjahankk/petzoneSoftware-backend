const assert = require('node:assert/strict');
const test = require('node:test');
const { saleBusinessDateExpression } = require('../utils/saleDateUtils');

test('sales business date uses the stored Pakistan-local date when sale_date is absent', () => {
  assert.equal(
    saleBusinessDateExpression(),
    'COALESCE(s.sale_date, DATE(s.created_at))'
  );
});
