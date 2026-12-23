import type { Db } from "./db";
import type { Period } from "./reports";

export interface Product { id: number; name: string }
export interface PurchaseRow { id: number; date: string; product: string; quantity: number; unitCost: number }
export interface SaleRow {
  id: number; date: string; marketplace: string; product: string; quantity: number; unitPrice: number;
  cogs: number; covered: number; returned: number; expenses: number; manual: number;
}
export interface ReturnRow { id: number; date: string; marketplace: string; product: string; quantity: number; saleId: number; manual: number }
export interface ChargeRow { id: number; date: string; marketplace: string; product: string; type: string; amount: number; manual: number }
export interface ListingRow { product: string; marketplace: string; externalSku: string }

export const getProducts = (db: Db) => db.prepare("SELECT id, name FROM products ORDER BY name").all() as Product[];

export const getPurchases = (db: Db, period: Period) =>
  db
    .prepare(
      `SELECT pu.id, pu.date, p.name AS product, pu.quantity, pu.unit_cost_kopecks AS unitCost
       FROM purchases pu JOIN products p ON p.id = pu.product_id
       WHERE pu.date BETWEEN @from AND @to ORDER BY pu.date, pu.id`,
    )
    .all(period) as PurchaseRow[];

// `returned` counts returns of all dates: it limits what can still be returned.
export const getSales = (db: Db, period: Period) =>
  db
    .prepare(
      `SELECT s.id, s.date, s.marketplace, p.name AS product, s.quantity, s.unit_price_kopecks AS unitPrice,
              s.external_id IS NULL AS manual,
              (SELECT COALESCE(SUM(quantity * unit_cost_kopecks), 0) FROM fifo_consumptions WHERE sale_id = s.id) AS cogs,
              (SELECT COALESCE(SUM(quantity), 0) FROM fifo_consumptions WHERE sale_id = s.id) AS covered,
              (SELECT COALESCE(SUM(quantity), 0) FROM returns WHERE sale_id = s.id) AS returned,
              (SELECT COALESCE(SUM(amount_kopecks), 0) FROM financial_operations WHERE sale_id = s.id) AS expenses
       FROM sales s JOIN products p ON p.id = s.product_id
       WHERE s.date BETWEEN @from AND @to ORDER BY s.date, s.id`,
    )
    .all(period) as SaleRow[];

export const getReturns = (db: Db, period: Period) =>
  db
    .prepare(
      `SELECT r.id, r.date, r.marketplace, p.name AS product, r.quantity, r.sale_id AS saleId, r.external_id IS NULL AS manual
       FROM returns r JOIN sales s ON s.id = r.sale_id JOIN products p ON p.id = s.product_id
       WHERE r.date BETWEEN @from AND @to ORDER BY r.date, r.id`,
    )
    .all(period) as ReturnRow[];

export const getCharges = (db: Db, period: Period) =>
  db
    .prepare(
      `SELECT f.id, f.date, f.marketplace, p.name AS product, f.type, f.amount_kopecks AS amount, f.external_id IS NULL AS manual
       FROM financial_operations f JOIN products p ON p.id = f.product_id
       WHERE f.sale_id IS NULL AND f.date BETWEEN @from AND @to ORDER BY f.date, f.id`,
    )
    .all(period) as ChargeRow[];

export const getListings = (db: Db) =>
  db
    .prepare(
      `SELECT p.name AS product, l.marketplace, l.external_sku AS externalSku
       FROM marketplace_listings l JOIN products p ON p.id = l.product_id ORDER BY p.name, l.marketplace`,
    )
    .all() as ListingRow[];
