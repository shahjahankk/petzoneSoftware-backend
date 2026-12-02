const FinancialVoucherCategory = require('../models/FinancialVoucherCategory');

const list = async (req, res) => {
  try {
    const { type, status, includeInactive } = req.query;
    const include = includeInactive === 'true' || includeInactive === '1' || req.user?.role === 'ADMIN';
    const data = await FinancialVoucherCategory.findAll({ type, status, includeInactive: include });
    res.json({ success: true, data });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to fetch voucher categories', error: error.message });
  }
};

const create = async (req, res) => {
  try {
    const { name, type, status, sortOrder } = req.body;
    if (!name || !type) return res.status(400).json({ success: false, message: 'name and type are required' });
    const data = await FinancialVoucherCategory.create({
      name: String(name).trim(),
      type,
      status: status || 'ACTIVE',
      sortOrder: sortOrder ?? 0,
      createdBy: req.user?.id || null,
    });
    res.status(201).json({ success: true, data });
  } catch (error) {
    res.status(error.statusCode || 500).json({ success: false, message: error.message || 'Failed to create voucher category' });
  }
};

const update = async (req, res) => {
  try {
    const data = await FinancialVoucherCategory.updateById(req.params.id, req.body || {});
    if (!data.modifiedCount) return res.status(404).json({ success: false, message: 'Voucher category not found or unchanged' });
    const updated = await FinancialVoucherCategory.findById(req.params.id);
    res.json({ success: true, data: updated });
  } catch (error) {
    res.status(error.statusCode || 500).json({ success: false, message: error.message || 'Failed to update voucher category' });
  }
};

const remove = async (req, res) => {
  try {
    const data = await FinancialVoucherCategory.deleteById(req.params.id);
    if (!data.deletedCount) return res.status(404).json({ success: false, message: 'Voucher category not found' });
    res.json({ success: true, message: 'Category deleted' });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to delete voucher category', error: error.message });
  }
};

module.exports = { list, create, update, remove };
