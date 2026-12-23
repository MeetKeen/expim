import { readFileSync } from "node:fs";
import path from "node:path";
import { parseOzon, type OzonResponse } from "./adapters/ozon";
import type { MarketplaceBatch } from "./adapters/types";
import { parseWb, type WbResponse } from "./adapters/wb";
import type { Db } from "./db";
import { recalcProduct } from "./recalc";
import { EXPENSE_TYPES, type Marketplace } from "./types";
import { check, isAmount, isDate, isQuantity, isSignedAmount, ValidationError } from "./validate";

function saveRaw(db: Db, { marketplace, sales, returns, charges }: MarketplaceBatch): void {
  const insert = db.prepare(
    `INSERT INTO raw_events (marketplace, external_id, kind, payload) VALUES (?, ?, ?, ?)
     ON CONFLICT (marketplace, kind, external_id)
     DO UPDATE SET payload = excluded.payload, received_at = datetime('now')`,
  );
  for (const [kind, records] of [["sale", sales], ["return", returns], ["charge", charges]] as const) {
    for (const r of records) insert.run(marketplace, r.externalId, kind, JSON.stringify(r.raw));
  }
}

function findProduct(db: Db, marketplace: Marketplace, externalSku: string): number {
  const listing = db
    .prepare("SELECT product_id AS productId FROM marketplace_listings WHERE marketplace = ? AND external_sku = ?")
    .get(marketplace, externalSku) as { productId: number } | undefined;
  check(listing, `Артикул ${externalSku} (${marketplace}) не сопоставлен с товаром`);
  return listing.productId;
}

function findSale(db: Db, marketplace: Marketplace, externalId: string) {
  return db
    .prepare("SELECT id, product_id AS productId FROM sales WHERE marketplace = ? AND external_id = ?")
    .get(marketplace, externalId) as { id: number; productId: number } | undefined;
}

const insertCharge = (db: Db) =>
  db.prepare(
    `INSERT INTO financial_operations (sale_id, product_id, marketplace, date, type, amount_kopecks, external_id)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (marketplace, external_id) DO UPDATE SET
       product_id = excluded.product_id, date = excluded.date,
       type = excluded.type, amount_kopecks = excluded.amount_kopecks`,
  );

function applyBatch(db: Db, batch: MarketplaceBatch, affected: Set<number>): void {
  const { marketplace } = batch;

  for (const s of batch.sales) {
    const where = `Продажа ${s.externalId}`;
    check(isDate(s.date), `${where}: некорректная дата`);
    check(isQuantity(s.quantity), `${where}: некорректное количество`);
    check(isAmount(s.unitPrice), `${where}: некорректная цена`);
    const productId = findProduct(db, marketplace, s.externalSku);
    const previous = findSale(db, marketplace, s.externalId);
    if (previous) affected.add(previous.productId);
    affected.add(productId);

    db.prepare(
      `INSERT INTO sales (product_id, marketplace, date, quantity, unit_price_kopecks, external_id)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (marketplace, external_id) DO UPDATE SET
         product_id = excluded.product_id, date = excluded.date,
         quantity = excluded.quantity, unit_price_kopecks = excluded.unit_price_kopecks`,
    ).run(productId, marketplace, s.date, s.quantity, s.unitPrice, s.externalId);
    const sale = findSale(db, marketplace, s.externalId)!;

    db.prepare("DELETE FROM financial_operations WHERE sale_id = ?").run(sale.id);
    for (const type of EXPENSE_TYPES) {
      const amount = s.expenses[type] ?? 0;
      check(isSignedAmount(amount), `${where}: некорректная сумма расхода`);
      if (amount !== 0) insertCharge(db).run(sale.id, productId, marketplace, s.date, type, amount, `${s.externalId}:${type}`);
    }
  }

  for (const r of batch.returns) {
    const where = `Возврат ${r.externalId}`;
    check(isDate(r.date), `${where}: некорректная дата`);
    check(isQuantity(r.quantity), `${where}: некорректное количество`);
    const sale = findSale(db, marketplace, r.saleExternalId);
    check(sale, `${where}: продажа ${r.saleExternalId} не найдена`);
    affected.add(sale.productId);

    const known = db
      .prepare(
        `SELECT s.product_id AS productId FROM returns r JOIN sales s ON s.id = r.sale_id
         WHERE r.marketplace = ? AND r.external_id = ?`,
      )
      .get(marketplace, r.externalId) as { productId: number } | undefined;
    if (known) {
      // The return may move to a sale of another product.
      affected.add(known.productId);
    } else {
      // A return entered by hand earlier is the same event, not a second one.
      db.prepare(
        `UPDATE returns SET external_id = ? WHERE id = (
           SELECT id FROM returns WHERE sale_id = ? AND external_id IS NULL AND quantity = ?
           ORDER BY ABS(julianday(date) - julianday(?)) LIMIT 1)`,
      ).run(r.externalId, sale.id, r.quantity, r.date);
    }
    db.prepare(
      `INSERT INTO returns (sale_id, marketplace, date, quantity, external_id) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (marketplace, external_id) DO UPDATE SET
         sale_id = excluded.sale_id, date = excluded.date, quantity = excluded.quantity`,
    ).run(sale.id, marketplace, r.date, r.quantity, r.externalId);
  }

  for (const c of batch.charges) {
    const where = `Расход ${c.externalId}`;
    check(isDate(c.date), `${where}: некорректная дата`);
    check(EXPENSE_TYPES.includes(c.type), `${where}: неизвестная статья`);
    check(isSignedAmount(c.amount), `${where}: некорректная сумма`);
    const productId = findProduct(db, marketplace, c.externalSku);
    insertCharge(db).run(null, productId, marketplace, c.date, c.type, c.amount, `charge:${c.externalId}`);
  }
}

// Returns must stay consistent with their sales after any update.
function checkReturns(db: Db, productId: number): void {
  const broken = db
    .prepare(
      `SELECT s.id FROM sales s JOIN returns r ON r.sale_id = s.id WHERE s.product_id = ?
       GROUP BY s.id HAVING SUM(r.quantity) > s.quantity OR MIN(r.date) < s.date`,
    )
    .get(productId) as { id: number } | undefined;
  check(!broken, `Продажа №${broken?.id}: возвратов больше, чем продано, или возврат раньше продажи`);
}

// Idempotent import: records are upserted by their marketplace id, so repeated
// and backdated updates overwrite earlier data instead of duplicating it.
// Raw responses are committed first and survive a rejected import; the data
// itself is applied as a whole or not at all.
export function importBatches(db: Db, batches: MarketplaceBatch[]): void {
  db.transaction(() => batches.forEach((b) => saveRaw(db, b)))();
  db.transaction(() => {
    const affected = new Set<number>();
    for (const batch of batches) applyBatch(db, batch, affected);
    for (const productId of affected) {
      checkReturns(db, productId);
      recalcProduct(db, productId);
    }
  })();
}

function load<T>(name: string, parse: (response: T) => MarketplaceBatch): MarketplaceBatch {
  try {
    return parse(JSON.parse(readFileSync(path.join(process.cwd(), "fixtures", name), "utf8")) as T);
  } catch (e) {
    throw new ValidationError(`Не удалось прочитать ${name}: ${e instanceof Error ? e.message : String(e)}`);
  }
}

// Stands in for calls to the real marketplace APIs.
export function syncMarketplaces(db: Db): void {
  importBatches(db, [load<OzonResponse>("ozon.json", parseOzon), load<WbResponse>("wb.json", parseWb)]);
}
