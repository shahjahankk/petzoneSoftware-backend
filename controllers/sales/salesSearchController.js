'use strict';

const { pool } = require('../../config/database');

// @desc    Search products by name or SKU
// @route   GET /api/sales/products/search
// @access  Private (Admin, Cashier, Warehouse Keeper)
const searchProducts = async (req, res, next) => {
  try {
    const { q, limit = 10 } = req.query;
    
    if (!q || q.trim().length < 2) {
      return res.status(400).json({
        success: false,
        message: 'Search query must be at least 2 characters'
      });
    }
    
    // Build WHERE conditions for role-based access
    let whereConditions = ['(name LIKE ? OR sku LIKE ?)'];
    let params = [`%${q}%`, `%${q}%`];
    
    // Apply role-based filtering
    if (req.user.role === 'CASHIER') {
      // Cashiers can only see products from their branch
      const userBranchId = req.user.branch_id || req.user.branchId;
      if (userBranchId) {
        whereConditions.push('scope_type = ? AND scope_id = ?');
        params.push('BRANCH', userBranchId);
      } else {
        // If no branch ID, show no products
        whereConditions.push('1 = 0');
      }
    } else if (req.user.role === 'WAREHOUSE_KEEPER') {
      // Warehouse keepers can only see products from their warehouse
      const userWarehouseId = req.user.warehouse_id || req.user.warehouseId;
      if (userWarehouseId) {
        whereConditions.push('scope_type = ? AND scope_id = ?');
        params.push('WAREHOUSE', userWarehouseId);
      } else {
        // If no warehouse ID, show no products
        whereConditions.push('1 = 0');
      }
    }
    // Admin can see all products (no additional scope filtering)
    
    const whereClause = whereConditions.length > 0 ? `WHERE ${whereConditions.join(' AND ')}` : '';
    
    const [products] = await pool.execute(`
      SELECT 
        id,
        name,
        sku,
        selling_price,
        cost_price,
        current_stock,
        category,
        scope_type,
        scope_id
      FROM inventory_items 
      ${whereClause}
      ORDER BY 
        CASE 
          WHEN name = ? THEN 1
          WHEN sku = ? THEN 2
          WHEN name LIKE ? THEN 3
          WHEN sku LIKE ? THEN 4
          ELSE 5
        END,
        name ASC
      LIMIT ?
    `, [
      ...params,
      q, q, 
      `${q}%`, `${q}%`, 
      parseInt(limit)
    ]);
    
    res.json({
      success: true,
      data: products.map(product => ({
        id: product.id,
        name: product.name,
        sku: product.sku,
        sellingPrice: parseFloat(product.selling_price) || 0,
        costPrice: parseFloat(product.cost_price) || 0,
        currentStock: parseFloat(product.current_stock) || 0,
        category: product.category,
        scopeType: product.scope_type,
        scopeId: product.scope_id
      }))
    });
    
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Error searching products',
      error: error.message
    });
  }
};

// @desc    Search sales by invoice number or sale ID
// @route   GET /api/sales/search
// @access  Private (Admin, Cashier, Warehouse Keeper)
const searchSales = async (req, res, next) => {
  try {
    
    // Test database connection
    try {
      await pool.execute('SELECT 1');
    } catch (dbError) {
      throw new Error('Database connection failed');
    }
    
    const { invoiceNumber, saleId, excludeReturnId: rawExcludeReturnId } = req.query;
    const parsedExcludeReturnId = parseInt(rawExcludeReturnId, 10);
    const excludeReturnId = Number.isInteger(parsedExcludeReturnId) && parsedExcludeReturnId > 0
      ? parsedExcludeReturnId
      : null
    
    if (!invoiceNumber && !saleId) {
      return res.status(400).json({
        success: false,
        message: 'Invoice number or sale ID is required'
      });
    }

    let whereConditions = [
      's.deleted_at IS NULL',
      "(s.payment_type IS NULL OR s.payment_type NOT IN ('REFUND'))",
      "(s.payment_method IS NULL OR s.payment_method NOT IN ('REFUND'))",
      "s.invoice_no NOT LIKE 'RET-%'"
    ];
    let params = [];

    // Search by invoice number or sale ID
    if (invoiceNumber) {
      whereConditions.push('(s.invoice_no LIKE ? OR s.id = ?)');
      params.push(`%${invoiceNumber}%`, invoiceNumber);
    } else if (saleId) {
      whereConditions.push('s.id = ?');
      params.push(saleId);
    }

    // Apply role-based filtering
    if (req.user.role === 'CASHIER') {
      // Sales may store their branch scope as either a branch name or ID.
      let userBranchName = req.user.branchName;
      let userBranchId = req.user.branch_id || req.user.branchId;
      if ((!userBranchName || !userBranchId) && userBranchId) {
        const [branches] = await pool.execute('SELECT id, name FROM branches WHERE id = ?', [userBranchId]);
        userBranchName = userBranchName || branches[0]?.name || null;
        userBranchId = branches[0]?.id || userBranchId;
      }
      
      if (userBranchName && userBranchId) {
        whereConditions.push(`(
          s.scope_type = 'BRANCH' AND (
            CAST(s.scope_id AS CHAR) COLLATE utf8mb4_bin = CAST(? AS CHAR) COLLATE utf8mb4_bin OR
            CAST(s.scope_id AS UNSIGNED) = ? OR
            CAST(s.scope_id AS CHAR) COLLATE utf8mb4_bin = CAST(? AS CHAR) COLLATE utf8mb4_bin
          )
        )`);
        params.push(userBranchName, userBranchId, String(userBranchId));
      } else if (userBranchName) {
        whereConditions.push(`(
          s.scope_type = 'BRANCH' AND
          CAST(s.scope_id AS CHAR) COLLATE utf8mb4_bin = CAST(? AS CHAR) COLLATE utf8mb4_bin
        )`);
        params.push(userBranchName);
      } else if (userBranchId) {
        whereConditions.push(`(
          s.scope_type = 'BRANCH' AND (
            CAST(s.scope_id AS UNSIGNED) = ? OR
            CAST(s.scope_id AS CHAR) COLLATE utf8mb4_bin = CAST(? AS CHAR) COLLATE utf8mb4_bin
          )
        )`);
        params.push(userBranchId, String(userBranchId));
      } else {
        whereConditions.push('1 = 0');
      }
    } else if (req.user.role === 'WAREHOUSE_KEEPER') {
      // Get warehouse name if not already available
      let userWarehouseName = req.user.warehouseName;
      let userWarehouseId = req.user.warehouseId;
      
      if (!userWarehouseName && userWarehouseId) {
        const [warehouses] = await pool.execute('SELECT name FROM warehouses WHERE id = ?', [userWarehouseId]);
        if (warehouses.length > 0) {
          userWarehouseName = warehouses[0].name;
        }
      }
      
      if (userWarehouseName) {
        // Filter by warehouse name and ID (handle both string and number comparisons)
        whereConditions.push(`(
          s.scope_type = 'WAREHOUSE' AND (
            CAST(s.scope_id AS CHAR) COLLATE utf8mb4_bin = CAST(? AS CHAR) COLLATE utf8mb4_bin
            OR s.scope_id = ?
            OR s.scope_id = ?
          )
        )`);
        params.push(userWarehouseName, String(userWarehouseId || ''), userWarehouseId);
      } else if (userWarehouseId) {
        // Fallback: only warehouse ID available
        whereConditions.push(`(
          s.scope_type = 'WAREHOUSE' AND (
            s.scope_id = ?
            OR s.scope_id = ?
          )
        )`);
        params.push(String(userWarehouseId), userWarehouseId);
      } else {
        // No warehouse info available, only filter by type
        whereConditions.push('s.scope_type = ?');
        params.push('WAREHOUSE');
      }
    }

    const whereClause = whereConditions.length > 0 ? `WHERE ${whereConditions.join(' AND ')}` : '';
    
    // Check if sales table exists
    try {
      const [tables] = await pool.execute("SHOW TABLES LIKE 'sales'");
      if (tables.length === 0) {
        throw new Error('Sales table does not exist');
      }
      
    } catch (tableError) {
      throw new Error('Database table check failed');
    }
    

    // Get sales with items (simplified query without branches/warehouses joins)
    const [sales] = await pool.execute(`
      SELECT 
        s.*,
        u.username as user_name,
        u.role as user_role,
        s.scope_id as scope_name
      FROM sales s
      LEFT JOIN users u ON s.user_id = u.id
      ${whereClause}
      ORDER BY CASE WHEN s.invoice_no = ? OR s.id = ? THEN 0 ELSE 1 END, s.created_at DESC
      LIMIT 10
    `, [...params, invoiceNumber || String(saleId || ''), invoiceNumber || String(saleId || '')]);
    

    // Get sales items for each sale
    const salesWithItems = await Promise.all(sales.map(async (sale) => {
      const [items] = await pool.execute(`
        SELECT 
          si.*,
          COALESCE(NULLIF(TRIM(si.name), ''), ii.name) AS item_name,
          COALESCE(NULLIF(TRIM(si.sku), ''), ii.sku) AS sku,
          ii.selling_price as catalog_price,
          ii.cost_price,
          ii.category
        FROM sale_items si
        LEFT JOIN inventory_items ii ON si.inventory_item_id = ii.id
        WHERE si.sale_id = ?
        ORDER BY si.id
      `, [sale.id]);

      const returnParams = [sale.id];
      const excludeCurrentReturn = excludeReturnId == null ? '' : 'AND sr.id <> ?';
      if (excludeReturnId != null) returnParams.push(excludeReturnId);
      const [returnedRows] = await pool.execute(
        `SELECT sri.inventory_item_id,
                LOWER(TRIM(COALESCE(sri.item_name, ''))) AS item_name_key,
                SUM(sri.quantity) AS returned_quantity
         FROM sales_return_items sri
         INNER JOIN sales_returns sr ON sr.id = sri.return_id
         WHERE sr.original_sale_id = ?
           AND sr.status NOT IN ('CANCELLED', 'REJECTED')
           ${excludeCurrentReturn}
         GROUP BY sri.inventory_item_id, LOWER(TRIM(COALESCE(sri.item_name, '')))` ,
        returnParams
      );
      const returnedByInventoryId = new Map();
      const returnedByName = new Map();
      for (const row of returnedRows) {
        const quantity = Number(row.returned_quantity) || 0;
        if (row.inventory_item_id != null) {
          const itemId = Number(row.inventory_item_id);
          returnedByInventoryId.set(itemId, (returnedByInventoryId.get(itemId) || 0) + quantity);
        } else {
          returnedByName.set(row.item_name_key, quantity);
        }
      }

      // Parse customer_info and enrich with salesperson name if missing.
      // Malformed JSON in a single row must not 500 the whole search.
      let customerInfo = null;
      if (sale.customer_info) {
        try {
          customerInfo = JSON.parse(sale.customer_info);
        } catch (parseError) {
          customerInfo = null;
        }
      }
      
      // If customerInfo has salesperson with ID but no name, fetch the name from database
      if (customerInfo && customerInfo.salesperson && customerInfo.salesperson.id && !customerInfo.salesperson.name) {
        try {
          const [salespersonRows] = await pool.execute(
            'SELECT name, phone FROM salespeople WHERE id = ?',
            [customerInfo.salesperson.id]
          );
          if (salespersonRows.length > 0) {
            customerInfo.salesperson.name = salespersonRows[0].name || null;
            customerInfo.salesperson.phone = customerInfo.salesperson.phone || salespersonRows[0].phone || null;
          }
        } catch (error) {
        }
      }
      
      const saleData = {
        ...sale,
        customerInfo: customerInfo,
        items: items.map(item => {
          const itemName = item.item_name || item.name || ''
          const soldQuantity = Number(item.quantity) || 0
          const returnedQuantity = item.inventory_item_id != null
            ? (returnedByInventoryId.get(Number(item.inventory_item_id)) || 0)
            : (returnedByName.get(String(itemName).trim().toLowerCase()) || 0)
          return {
            id: item.id,
            inventoryItemId: item.inventory_item_id,
            itemName,
            name: itemName,
            sku: item.sku,
            quantity: soldQuantity,
            alreadyReturnedQuantity: returnedQuantity,
            remainingReturnableQuantity: Math.max(0, soldQuantity - returnedQuantity),
            unitPrice: parseFloat(item.unit_price) || 0,
            originalPrice: parseFloat(item.original_price) || 0,
            discount: parseFloat(item.discount) || 0,
            discountType: item.discount_type || 'amount',
            total: parseFloat(item.total) || 0,
            category: item.category
          }
        })
      };
      
      return saleData;
    }));

    
    res.json({
      success: true,
      count: salesWithItems.length,
      data: salesWithItems,
      debug: {
        version: 'V2.0',
        timestamp: new Date().toISOString(),
        fixedColumn: 'u.username instead of u.name'
      }
    });

  } catch (error) {
    
    res.status(500).json({
      success: false,
      message: 'Error searching sales',
      error: error.message,
      details: process.env.NODE_ENV === 'development' ? {
        stack: error.stack,
        code: error.code,
        sqlMessage: error.sqlMessage
      } : undefined
    });
  }
};

module.exports = {
  searchProducts,
  searchSales,
};
