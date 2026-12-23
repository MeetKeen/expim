import type { Db } from "./db";
import { computeFifo, type FifoEvent } from "./fifo";

// Rebuilds FIFO lots and consumptions of one product from the full history.
// Returns the sales that could not be fully covered by stock.
export function recalcProduct(db: Db, productId: number): Map<number, number> {
  const events = [
    ...db
      .prepare("SELECT 'purchase' AS type, id, date, quantity, unit_cost_kopecks AS unitCost FROM purchases WHERE product_id = ?")
      .all(productId),
    ...db.prepare("SELECT 'sale' AS type, id, date, quantity FROM sales WHERE product_id = ?").all(productId),
    ...db
      .prepare(
        `SELECT 'return' AS type, r.id, r.date, r.quantity, r.sale_id AS saleId, s.date AS saleDate
         FROM returns r JOIN sales s ON s.id = r.sale_id WHERE s.product_id = ?`,
      )
      .all(productId),
  ] as FifoEvent[];
  const { lots, consumptions, shortages } = computeFifo(events);

  db.prepare("DELETE FROM fifo_consumptions WHERE lot_id IN (SELECT id FROM stock_lots WHERE product_id = ?)").run(productId);
  db.prepare("DELETE FROM stock_lots WHERE product_id = ?").run(productId);

  const insertLot = db.prepare(
    `INSERT INTO stock_lots (product_id, purchase_id, return_id, date, quantity, remaining, unit_cost_kopecks)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  );
  const lotIds = lots.map((l) =>
    Number(insertLot.run(productId, l.purchaseId, l.returnId, l.date, l.quantity, l.remaining, l.unitCost).lastInsertRowid),
  );
  const insertConsumption = db.prepare(
    "INSERT INTO fifo_consumptions (sale_id, lot_id, quantity, unit_cost_kopecks) VALUES (?, ?, ?, ?)",
  );
  for (const c of consumptions) insertConsumption.run(c.saleId, lotIds[c.lotIndex], c.quantity, c.unitCost);
  return shortages;
}
