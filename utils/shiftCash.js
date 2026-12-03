const roundMoney = (value) => Math.round((Number(value) || 0) * 100) / 100;

const cashRefundAmountSql = (alias = 's') => `
  CASE
    WHEN UPPER(COALESCE(${alias}.payment_method, '')) IN ('CASH', 'CASH_REFUND', 'REFUND')
      AND (
        UPPER(COALESCE(${alias}.payment_type, '')) IN ('REFUND', 'CASH_REFUND', 'CREDIT_REFUND_SETTLEMENT')
        OR ${alias}.invoice_no LIKE 'RET-%'
        OR UPPER(COALESCE(${alias}.payment_method, '')) = 'REFUND'
      )
    THEN -ABS(CASE
      WHEN COALESCE(${alias}.payment_amount, 0) = 0 THEN COALESCE(${alias}.total, 0)
      ELSE ${alias}.payment_amount
    END)
    ELSE 0
  END
`;

const calculateExpectedCash = ({
  initialCash,
  cashSales,
  cashSettlements,
  cashRefunds,
  cashInMovements,
  cashOutMovements,
  cashExpenses,
}) => roundMoney(
  (Number(initialCash) || 0) +
  (Number(cashSales) || 0) +
  (Number(cashSettlements) || 0) +
  (Number(cashRefunds) || 0) +
  (Number(cashInMovements) || 0) -
  (Number(cashOutMovements) || 0) -
  (Number(cashExpenses) || 0)
);

module.exports = {
  roundMoney,
  cashRefundAmountSql,
  calculateExpectedCash,
};
