import { readFileSync } from "node:fs";
import path from "node:path";
import type { Db } from "./db";
import { recalcProduct } from "./recalc";
import { syncMarketplaces } from "./sync";

interface Catalog {
  products: { sku: string; name: string; listings: { marketplace: string; externalSku: string }[] }[];
  purchases: { externalId: string; sku: string; date: string; quantity: number; unitCost: number }[];
}

export function seed(db: Db): void {
  const catalog: Catalog = JSON.parse(readFileSync(path.join(process.cwd(), "fixtures/catalog.json"), "utf8"));
  db.transaction(() => {
    for (const p of catalog.products) {
      db.prepare("INSERT INTO products (sku, name) VALUES (?, ?) ON CONFLICT (sku) DO UPDATE SET name = excluded.name")
        .run(p.sku, p.name);
      for (const l of p.listings) {
        db.prepare(
          `INSERT INTO marketplace_listings (product_id, marketplace, external_sku)
           SELECT id, ?, ? FROM products WHERE sku = ?
           ON CONFLICT (marketplace, external_sku) DO UPDATE SET product_id = excluded.product_id`,
        ).run(l.marketplace, l.externalSku, p.sku);
      }
    }
    for (const p of catalog.purchases) {
      db.prepare(
        `INSERT INTO purchases (product_id, date, quantity, unit_cost_kopecks, external_id)
         SELECT id, ?, ?, ?, ? FROM products WHERE sku = ?
         ON CONFLICT (external_id) DO UPDATE SET
           date = excluded.date, quantity = excluded.quantity, unit_cost_kopecks = excluded.unit_cost_kopecks`,
      ).run(p.date, p.quantity, p.unitCost * 100, p.externalId, p.sku);
    }
    for (const { id } of db.prepare("SELECT id FROM products").all() as { id: number }[]) recalcProduct(db, id);
  })();
  syncMarketplaces(db);
}
