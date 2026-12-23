import type { Db } from "./db";
import { recalcProduct } from "./recalc";
import { EXPENSE_TYPES, MARKETPLACES, type Expenses, type ExpenseType, type Marketplace } from "./types";
import { check, isAmount, isDate, isQuantity } from "./validate";

export { ValidationError } from "./validate";

function checkProduct(db: Db, productId: number) {
  check(db.prepare("SELECT 1 FROM products WHERE id = ?").get(productId), "Неизвестный товар");
}

export interface PurchaseInput {
  productId: number;
  date: string;
  quantity: number;
  unitCost: number;
}

export function addPurchase(db: Db, p: PurchaseInput): void {
  checkProduct(db, p.productId);
  check(isDate(p.date), "Некорректная дата");
  check(isQuantity(p.quantity), "Количество должно быть целым числом больше нуля");
  check(isAmount(p.unitCost), "Некорректная цена закупки");
  db.transaction(() => {
    db.prepare("INSERT INTO purchases (product_id, date, quantity, unit_cost_kopecks) VALUES (?, ?, ?, ?)")
      .run(p.productId, p.date, p.quantity, p.unitCost);
    recalcProduct(db, p.productId);
  })();
}

export interface SaleInput {
  productId: number;
  marketplace: Marketplace;
  date: string;
  quantity: number;
  unitPrice: number;
  expenses: Expenses;
}

export function addSale(db: Db, s: SaleInput): void {
  checkProduct(db, s.productId);
  check(MARKETPLACES.includes(s.marketplace), "Неизвестная площадка");
  check(isDate(s.date), "Некорректная дата");
  check(isQuantity(s.quantity), "Количество должно быть целым числом больше нуля");
  check(isAmount(s.unitPrice), "Некорректная цена продажи");

  db.transaction(() => {
    const before = recalcProduct(db, s.productId);
    const saleId = Number(
      db.prepare("INSERT INTO sales (product_id, marketplace, date, quantity, unit_price_kopecks) VALUES (?, ?, ?, ?, ?)")
        .run(s.productId, s.marketplace, s.date, s.quantity, s.unitPrice).lastInsertRowid,
    );
    const insertExpense = db.prepare(
      `INSERT INTO financial_operations (sale_id, product_id, marketplace, date, type, amount_kopecks)
       VALUES (?, ?, ?, ?, ?, ?)`,
    );
    for (const type of EXPENSE_TYPES) {
      const amount = s.expenses[type] ?? 0;
      check(isAmount(amount), "Некорректная сумма расхода");
      if (amount > 0) insertExpense.run(saleId, s.productId, s.marketplace, s.date, type, amount);
    }
    // A backdated sale must not take stock away from later sales either.
    const after = recalcProduct(db, s.productId);
    const total = (m: Map<number, number>) => [...m.values()].reduce((a, b) => a + b, 0);
    check(total(after) <= total(before), "Недостаточно остатка на складе для этой продажи");
  })();
}

export function addReturn(db: Db, r: { saleId: number; date: string; quantity: number }): void {
  const sale = db
    .prepare(
      `SELECT product_id AS productId, marketplace, date, quantity,
              (SELECT COALESCE(SUM(quantity), 0) FROM returns WHERE sale_id = sales.id) AS returned
       FROM sales WHERE id = ?`,
    )
    .get(r.saleId) as { productId: number; marketplace: string; date: string; quantity: number; returned: number } | undefined;
  check(sale, "Продажа не найдена");
  check(isDate(r.date) && r.date >= sale.date, "Дата возврата не может быть раньше даты продажи");
  check(isQuantity(r.quantity) && r.quantity <= sale.quantity - sale.returned, "Нельзя вернуть больше, чем продано");
  db.transaction(() => {
    db.prepare("INSERT INTO returns (sale_id, marketplace, date, quantity) VALUES (?, ?, ?, ?)")
      .run(r.saleId, sale.marketplace, r.date, r.quantity);
    recalcProduct(db, sale.productId);
  })();
}

export interface ExpenseInput {
  productId: number;
  marketplace: Marketplace;
  date: string;
  type: ExpenseType;
  amount: number;
}

// A charge that does not belong to a particular sale (ad campaign, storage).
export function addExpense(db: Db, e: ExpenseInput): void {
  checkProduct(db, e.productId);
  check(MARKETPLACES.includes(e.marketplace), "Неизвестная площадка");
  check(EXPENSE_TYPES.includes(e.type), "Неизвестная статья расхода");
  check(isDate(e.date), "Некорректная дата");
  check(isAmount(e.amount) && e.amount > 0, "Некорректная сумма расхода");
  db.prepare("INSERT INTO financial_operations (product_id, marketplace, date, type, amount_kopecks) VALUES (?, ?, ?, ?, ?)")
    .run(e.productId, e.marketplace, e.date, e.type, e.amount);
}
