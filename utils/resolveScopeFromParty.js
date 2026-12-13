/**
 * Resolve the scope (BRANCH/WAREHOUSE + numeric id) from a party:
 * customer id, retailer id, or customer name/phone lookup.
 * Used when a settlement is created for a specific customer/retailer
 * and the acting user did not already determine a scope.
 */
async function resolveScopeFromParty(connection, { customerId = null, customerName = null, customerPhone = null, retailerId = null } = {}) {
  if (customerId != null && customerId !== '') {
    const [rows] = await connection.execute('SELECT branch_id, warehouse_id FROM customers WHERE id = ? LIMIT 1', [customerId]);
    if (rows.length) {
      if (rows[0].branch_id) return { scopeType: 'BRANCH', scopeId: rows[0].branch_id };
      if (rows[0].warehouse_id) return { scopeType: 'WAREHOUSE', scopeId: rows[0].warehouse_id };
    }
    return null;
  }
  if (retailerId != null && retailerId !== '') {
    const [rows] = await connection.execute('SELECT warehouse_id FROM retailers WHERE id = ? LIMIT 1', [retailerId]);
    if (rows.length && rows[0].warehouse_id) return { scopeType: 'WAREHOUSE', scopeId: rows[0].warehouse_id };
    return null;
  }
  if (customerName && customerPhone) {
    const [rows] = await connection.execute(
      'SELECT branch_id, warehouse_id FROM customers WHERE phone = ? LIMIT 1',
      [customerPhone]
    );
    if (rows.length) {
      if (rows[0].branch_id) return { scopeType: 'BRANCH', scopeId: rows[0].branch_id };
      if (rows[0].warehouse_id) return { scopeType: 'WAREHOUSE', scopeId: rows[0].warehouse_id };
    }
  }
  return null;
}

module.exports = { resolveScopeFromParty };
