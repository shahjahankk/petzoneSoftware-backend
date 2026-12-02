const { pool, executeQuery } = require('../config/database');

class FinancialVoucherCategory {
  static async findAll({ type, status, includeInactive = false } = {}) {
    let query = 'SELECT * FROM financial_voucher_categories WHERE deleted_at IS NULL';
    const params = [];
    if (type) { query += ' AND type = ?'; params.push(type); }
    if (status) { query += ' AND status = ?'; params.push(status); }
    else if (!includeInactive) { query += " AND status = 'ACTIVE'"; }
    query += ' ORDER BY sort_order ASC, name ASC, id ASC';
    const rows = await executeQuery(query, params);
    return rows.map((r) => new FinancialVoucherCategory(r));
  }

  static async findById(id) {
    const rows = await executeQuery('SELECT * FROM financial_voucher_categories WHERE id = ? AND deleted_at IS NULL', [id]);
    return rows[0] ? new FinancialVoucherCategory(rows[0]) : null;
  }

  static async create({ name, type, status = 'ACTIVE', sortOrder = 0, createdBy = null }) {
    const [dup] = await pool.execute(
      'SELECT id FROM financial_voucher_categories WHERE name = ? AND type = ? AND deleted_at IS NULL LIMIT 1',
      [name, type]
    );
    if (dup.length) {
      const err = new Error('Category already exists for this voucher type');
      err.statusCode = 409;
      throw err;
    }
    const [result] = await pool.execute(
      `INSERT INTO financial_voucher_categories (name, type, status, sort_order, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, NOW(), NOW())`,
      [name, type, status, Number(sortOrder) || 0, createdBy]
    );
    return FinancialVoucherCategory.findById(result.insertId);
  }

  static async updateById(id, data) {
    const existing = await FinancialVoucherCategory.findById(id);
    if (!existing) return { modifiedCount: 0 };
    const name = data.name ?? existing.name;
    const type = data.type ?? existing.type;
    const [dup] = await pool.execute(
      'SELECT id FROM financial_voucher_categories WHERE name = ? AND type = ? AND deleted_at IS NULL AND id <> ? LIMIT 1',
      [name, type, id]
    );
    if (dup.length) {
      const err = new Error('Category already exists for this voucher type');
      err.statusCode = 409;
      throw err;
    }
    const fields = [];
    const values = [];
    const map = { name: 'name', type: 'type', status: 'status', sortOrder: 'sort_order' };
    for (const [k, col] of Object.entries(map)) {
      if (data[k] !== undefined) { fields.push(`${col} = ?`); values.push(k === 'sortOrder' ? Number(data[k]) || 0 : data[k]); }
    }
    if (!fields.length) return { modifiedCount: 0 };
    values.push(id);
    const [result] = await pool.execute(
      `UPDATE financial_voucher_categories SET ${fields.join(', ')}, updated_at = NOW() WHERE id = ? AND deleted_at IS NULL`,
      values
    );
    return { modifiedCount: result.affectedRows };
  }

  static async deleteById(id) {
    const [result] = await pool.execute(
      'UPDATE financial_voucher_categories SET deleted_at = NOW(), updated_at = NOW() WHERE id = ? AND deleted_at IS NULL',
      [id]
    );
    return { deletedCount: result.affectedRows };
  }

  constructor(row) {
    this.id = row.id;
    this.name = row.name;
    this.type = row.type;
    this.status = row.status;
    this.sortOrder = row.sort_order;
    this.createdBy = row.created_by;
    this.createdAt = row.created_at;
    this.updatedAt = row.updated_at;
  }
}

module.exports = FinancialVoucherCategory;
