const express = require('express');
const router = express.Router();
const { rbac } = require('../middleware/rbac');
const { body } = require('express-validator');
const { handleValidation } = require('../middleware/validation');
const controller = require('../controllers/financialVoucherCategoryController');

const validation = [
  body('name').optional().isString().trim().isLength({ min: 1, max: 100 }),
  body('type').optional().isIn(['INCOME', 'EXPENSE', 'TRANSFER']),
  body('status').optional().isIn(['ACTIVE', 'INACTIVE']),
  body('sortOrder').optional().isInt({ min: 0, max: 9999 }).toInt(),
];

router.get('/', rbac('ADMIN', 'CASHIER', 'WAREHOUSE_KEEPER'), controller.list);
router.post('/', rbac('ADMIN'), [body('name').isString().trim().isLength({ min: 1, max: 100 }), body('type').isIn(['INCOME', 'EXPENSE', 'TRANSFER']), ...validation], handleValidation, controller.create);
router.put('/:id', rbac('ADMIN'), validation, handleValidation, controller.update);
router.delete('/:id', rbac('ADMIN'), controller.remove);

module.exports = router;
